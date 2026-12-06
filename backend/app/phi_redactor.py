"""Deterministic HIPAA Safe-Harbor PHI Redaction Middleware.

Scrubs synthetic patient names, DOBs, MRNs, SSNs, phone numbers, email addresses,
and street addresses BEFORE any AWS Bedrock LLM/embedding call or Langfuse /
OpenTelemetry trace serialization. Verifies zero raw identifier leaks.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

# Ordered deterministic redaction rules (HIPAA Safe Harbor identifier classes)
_PATTERNS: list[tuple[str, re.Pattern[str], str]] = [
    ("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[REDACTED_SSN]"),
    ("MRN", re.compile(r"\bMRN-\d{5,10}\b", re.IGNORECASE), "[REDACTED_MRN]"),
    (
        "EMAIL",
        re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b"),
        "[REDACTED_EMAIL]",
    ),
    (
        "DOB",
        re.compile(
            r"(DOB:\s*)(?:\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{2,4})",
            re.IGNORECASE,
        ),
        r"\1[REDACTED_DOB]",
    ),
    (
        "PHONE",
        re.compile(r"\(?\b\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b"),
        "[REDACTED_PHONE]",
    ),
    (
        "ADDRESS",
        re.compile(r"(Address:\s*)([^\n|]+)", re.IGNORECASE),
        r"\1[REDACTED_ADDRESS]",
    ),
    (
        "PATIENT_NAME",
        re.compile(r"(Patient:\s*)([A-Z][a-zA-Z'\-]+(?:\s+[A-Z][a-zA-Z'\-]+){1,2})"),
        r"\1[REDACTED_NAME]",
    ),
]


@dataclass
class RedactionResult:
    redacted_text: str
    counts_by_type: dict[str, int] = field(default_factory=dict)
    total_redactions: int = 0
    raw_leak_check_passed: bool = True
    leaked_tokens: list[str] = field(default_factory=list)
    diff_lines: list[dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "redacted_text": self.redacted_text,
            "counts_by_type": self.counts_by_type,
            "total_redactions": self.total_redactions,
            "raw_leak_check_passed": self.raw_leak_check_passed,
            "leaked_tokens": self.leaked_tokens,
            "diff_lines": self.diff_lines,
        }


def redact_phi(
    text: str,
    known_identifiers: dict[str, str] | None = None,
) -> RedactionResult:
    """Deterministically scrub PHI from clinical text and verify zero leaks."""
    counts: dict[str, int] = {}
    working = text

    # 1. Regex pass over structured + unstructured clinical text
    for entity_type, pattern, replacement in _PATTERNS:
        working, n = pattern.subn(replacement, working)
        if n > 0:
            counts[entity_type] = counts.get(entity_type, 0) + n

    # 2. Exact-match pass over any known structured patient demographics
    if known_identifiers:
        mapping = {
            "name": ("PATIENT_NAME", "[REDACTED_NAME]"),
            "dob": ("DOB", "[REDACTED_DOB]"),
            "mrn": ("MRN", "[REDACTED_MRN]"),
            "ssn": ("SSN", "[REDACTED_SSN]"),
            "phone": ("PHONE", "[REDACTED_PHONE]"),
            "email": ("EMAIL", "[REDACTED_EMAIL]"),
            "address": ("ADDRESS", "[REDACTED_ADDRESS]"),
        }
        for key, (entity_type, token) in mapping.items():
            raw_val = (known_identifiers.get(key) or "").strip()
            if raw_val and raw_val in working:
                occurrences = working.count(raw_val)
                working = working.replace(raw_val, token)
                counts[entity_type] = counts.get(entity_type, 0) + occurrences
            # Also scrub individual name parts if patient's surname/first name appears in prose
            if key == "name" and raw_val:
                for part in raw_val.split():
                    if len(part) >= 4:
                        part_re = re.compile(rf"\b{re.escape(part)}\b")
                        working, n_part = part_re.subn("[REDACTED_NAME]", working)
                        if n_part > 0:
                            counts["PATIENT_NAME"] = (
                                counts.get("PATIENT_NAME", 0) + n_part
                            )

    leaked = find_phi_leaks(working, known_identifiers)
    diff_lines = _build_safe_diff(text, working)

    return RedactionResult(
        redacted_text=working,
        counts_by_type=counts,
        total_redactions=sum(counts.values()),
        raw_leak_check_passed=len(leaked) == 0,
        leaked_tokens=leaked,
        diff_lines=diff_lines,
    )


def find_phi_leaks(
    payload_text: str,
    known_identifiers: dict[str, str] | None = None,
) -> list[str]:
    """Scan any outbound Bedrock prompt or serialized trace for raw synthetic PHI leaks."""
    leaks: list[str] = []

    if re.search(r"\b\d{3}-\d{2}-\d{4}\b", payload_text):
        leaks.append("PATTERN:SSN")
    if re.search(r"\bMRN-\d{5,10}\b", payload_text, re.IGNORECASE):
        leaks.append("PATTERN:MRN")
    if re.search(r"\(\d{3}\)\s*\d{3}-\d{4}", payload_text):
        leaks.append("PATTERN:PHONE")
    if re.search(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b", payload_text):
        leaks.append("PATTERN:EMAIL")

    if known_identifiers:
        for key in ("name", "dob", "mrn", "ssn", "phone", "email", "address"):
            val = (known_identifiers.get(key) or "").strip()
            if val and val in payload_text:
                leaks.append(f"IDENTIFIER:{key}")
    return leaks


def _build_safe_diff(original: str, redacted: str) -> list[dict[str, str]]:
    """Build line-by-line synthetic preview diff for the Redaction Diff UI."""
    orig_lines = original.splitlines()
    red_lines = redacted.splitlines()
    max_len = max(len(orig_lines), len(red_lines))
    diff: list[dict[str, str]] = []
    for i in range(max_len):
        before = orig_lines[i] if i < len(orig_lines) else ""
        after = red_lines[i] if i < len(red_lines) else ""
        diff.append(
            {
                "line": str(i + 1),
                "status": "redacted" if before != after else "unchanged",
                "before": before,
                "after": after,
            }
        )
    return diff
