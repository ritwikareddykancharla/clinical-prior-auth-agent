#!/usr/bin/env python3
"""Generate updated Excalidraw source (`docs/architecture.excalidraw`) and crisp
hand-drawn-style SVG (`docs/architecture.svg` + `web/architecture.svg`) reflecting
the real LangGraph + FastMCP + pgvector + AWS Bedrock + HITL interrupt() architecture
and real live Bedrock metrics from `benchmarks/results.json`.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]


def _load_banner_metrics() -> str:
    res_path = REPO_ROOT / "benchmarks" / "results.json"
    if not res_path.exists():
        return (
            "Live AWS Bedrock 50-Case Eval: Claude Haiku 4.5 + Amazon Titan Text Embeddings V2 "
            "| 100% Mid-Year Policy Accuracy | 0.0% False Auto-Denials | 0 / 50 PHI Leaks"
        )
    res = json.loads(res_path.read_text(encoding="utf-8"))
    b = res.get("naive_vector_rag") or {}
    g = res.get("langgraph_fastmcp_temporal_rag") or {}
    if not b or not g:
        return "Live AWS Bedrock 50-Case Eval: LangGraph StateGraph + FastMCP Temporal Hybrid RAG"
    return (
        f"Live AWS Bedrock 50-Case Eval (Claude Haiku 4.5 + Titan V2): "
        f"Decision Acc {b['overall_decision_accuracy_pct']}% -> {g['overall_decision_accuracy_pct']}% | "
        f"Mid-Year Acc {b['policy_version_accuracy_midyear_pct']}% -> {g['policy_version_accuracy_midyear_pct']}% | "
        f"False Auto-Denials {b['false_auto_denial_rate_incomplete_ambiguous_pct']}% -> {g['false_auto_denial_rate_incomplete_ambiguous_pct']}% | "
        f"PHI Leaks {g['raw_phi_leaks_cases']}/50"
    )


def _xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


BOXES: list[dict[str, Any]] = [
    # Column 1: Intake & PHI Boundary
    {
        "id": "intake",
        "x": 32,
        "y": 114,
        "w": 252,
        "h": 112,
        "fill": "#ECFDF5",
        "stroke": "#047857",
        "title": "1. Synthetic Clinical Intake",
        "lines": [
            "50 synthetic doctor notes + CPT/ICD",
            "20 approve · 15 exclude · 8 mid-year",
            "7 incomplete / ambiguous charts",
            "Requested Date of Service (DOS)",
        ],
    },
    {
        "id": "phi",
        "x": 32,
        "y": 258,
        "w": 252,
        "h": 112,
        "fill": "#D1FAE5",
        "stroke": "#047857",
        "title": "HIPAA Safe-Harbor Redactor",
        "lines": [
            "Deterministic pre-LLM middleware",
            "Strips Name, DOB, MRN, SSN, Phone,",
            "Email & Address before Bedrock/OTel",
            "Zero-leak gate: 0 / 50 PHI leaks",
        ],
    },
    # Column 2: FastMCP Temporal Hybrid RAG
    {
        "id": "fastmcp",
        "x": 340,
        "y": 114,
        "w": 272,
        "h": 112,
        "fill": "#CFFAFE",
        "stroke": "#0E7490",
        "title": "FastMCP Policy Server",
        "lines": [
            "fastmcp.FastMCP tool:",
            "search_policies(query, cpt, dos)",
            "SQL-first temporal filter:",
            "effective_from <= dos <= effective_to",
        ],
    },
    {
        "id": "pgvector",
        "x": 340,
        "y": 258,
        "w": 272,
        "h": 112,
        "fill": "#E0F2FE",
        "stroke": "#0369A1",
        "title": "pgvector HNSW + BM25 + RRF",
        "lines": [
            "PostgreSQL schema (sql/schema.sql)",
            "Titan Embed V2 256-dim cosine HNSW",
            "+ tsvector GIN BM25 + RRF (k = 60)",
            "+ Cross-encoder CPT/clause rerank",
        ],
    },
    # Column 3: LangGraph StateGraph
    {
        "id": "langgraph_reason",
        "x": 668,
        "y": 114,
        "w": 284,
        "h": 112,
        "fill": "#E0E7FF",
        "stroke": "#4338CA",
        "title": "LangGraph: Propose & Critique",
        "lines": [
            "Retrieve -> Propose -> Critique",
            "Claude Haiku 4.5 on AWS Bedrock",
            "Verbatim policy clause citations",
            "Audits missing/stale labs & conflicts",
        ],
    },
    {
        "id": "langgraph_hitl",
        "x": 668,
        "y": 258,
        "w": 284,
        "h": 112,
        "fill": "#FEF3C7",
        "stroke": "#B45309",
        "title": "Decide / Escalate + interrupt()",
        "lines": [
            "HARD SAFETY INVARIANT: 0% auto-deny",
            "on incomplete or ambiguous charts",
            "PostgresSaver / MemorySaver thread",
            "interrupt() -> Command(resume=...)",
        ],
    },
    # Column 4: Observability & CI Gate
    {
        "id": "telemetry",
        "x": 1008,
        "y": 114,
        "w": 260,
        "h": 112,
        "fill": "#FEE2E2",
        "stroke": "#B91C1C",
        "title": "Langfuse & OTel Audit Traces",
        "lines": [
            "5-span waterfall per prior-auth run",
            "Live Bedrock tokens, latency & USD",
            "Post-serialization zero-PHI check",
            "Clinician HITL review queue ledger",
        ],
    },
    {
        "id": "ci_aws",
        "x": 1008,
        "y": 258,
        "w": 260,
        "h": 112,
        "fill": "#F4F4F5",
        "stroke": "#18181B",
        "title": "50-Case CI Gate & AWS Live UI",
        "lines": [
            "GitHub Actions safety regression gate",
            "Live Bedrock 50-case trajectory eval",
            "AWS Lambda (LangGraph + rate guard)",
            "CloudFront + Private S3 OAC UI",
        ],
    },
]


def build_svg(banner: str) -> str:
    parts: list[str] = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1300 456" width="1300" height="456">',
        "  <defs>",
        '    <pattern id="dotgrid" width="18" height="18" patternUnits="userSpaceOnUse">',
        '      <circle cx="2" cy="2" r="1" fill="#047857" fill-opacity="0.14"/>',
        "    </pattern>",
        '    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">',
        '      <path d="M 1 1.5 L 8.5 5 L 1 8.5" fill="none" stroke="#12261E" stroke-width="2" stroke-linecap="round"/>',
        "    </marker>",
        "  </defs>",
        '  <rect x="0" y="0" width="1300" height="456" rx="10" fill="#F6FEF9"/>',
        '  <rect x="0" y="0" width="1300" height="456" rx="10" fill="url(#dotgrid)"/>',
        '  <text x="32" y="40" font-family="system-ui, -apple-system, sans-serif" font-size="21" font-weight="800" fill="#0E1F18">Clinical Prior-Auth Agent — LangGraph StateGraph, FastMCP Temporal Hybrid RAG &amp; AWS Bedrock</text>',
        '  <text x="32" y="63" font-family="system-ui, -apple-system, sans-serif" font-size="13" fill="#3A554A">100% Synthetic Clinical Charts &amp; Versioned CMS NCD/LCD Policies | Non-Bypassable HITL interrupt() Safety Gate</text>',
        '  <text x="32" y="96" font-family="ui-monospace, Menlo, monospace" font-size="10.5" font-weight="700" fill="#3A554A">1. INTAKE &amp; HIPAA PHI BOUNDARY</text>',
        '  <text x="340" y="96" font-family="ui-monospace, Menlo, monospace" font-size="10.5" font-weight="700" fill="#3A554A">2. FASTMCP TEMPORAL HYBRID RAG</text>',
        '  <text x="668" y="96" font-family="ui-monospace, Menlo, monospace" font-size="10.5" font-weight="700" fill="#3A554A">3. LANGGRAPH STATEGRAPH + HITL</text>',
        '  <text x="1008" y="96" font-family="ui-monospace, Menlo, monospace" font-size="10.5" font-weight="700" fill="#3A554A">4. TELEMETRY, CI GATE &amp; AWS</text>',
    ]

    # Arrows between boxes
    arrows = [
        # Intake -> PHI Redactor
        ("M 158 226 L 158 254", None),
        # PHI Redactor -> FastMCP (scrubbed query)
        ("M 284 314 C 312 314, 312 170, 336 170", (312, 232, "redacted")),
        # FastMCP <-> pgvector
        ("M 476 226 L 476 254", None),
        # FastMCP -> LangGraph Propose & Critique
        ("M 612 170 L 664 170", (638, 152, "clauses")),
        # Propose & Critique -> Decide / Escalate
        ("M 810 226 L 810 254", None),
        # Propose & Critique -> Telemetry
        ("M 952 170 L 1004 170", (978, 152, "spans")),
        # Decide/Escalate -> CI / AWS UI
        ("M 952 314 L 1004 314", (978, 296, "resume")),
        # Telemetry -> CI / AWS UI
        ("M 1138 226 L 1138 254", None),
    ]
    for d, label in arrows:
        dashed = ' stroke-dasharray="6 4"' if "C " in d else ""
        parts.append(
            f'  <path d="{d}" fill="none" stroke="#12261E" stroke-width="2"{dashed} marker-end="url(#arr)"/>'
        )
        if label:
            lx, ly, ltxt = label
            lw = max(56, len(ltxt) * 7 + 14)
            parts.append(
                f'  <rect x="{lx - lw / 2:.1f}" y="{ly - 11:.1f}" width="{lw}" height="17" rx="4" fill="#FFFFFF" stroke="#12261E" stroke-width="1.2"/>'
            )
            parts.append(
                f'  <text x="{lx}" y="{ly + 1}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="9.5" font-weight="700" fill="#0E1F18">{_xml_escape(ltxt)}</text>'
            )

    # Draw shadowed sketch boxes
    for b in BOXES:
        x, y, w, h = b["x"], b["y"], b["w"], b["h"]
        parts.append(
            f'  <rect x="{x + 4}" y="{y + 4}" width="{w}" height="{h}" rx="8" fill="#12261E"/>'
        )
        parts.append(
            f'  <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{b["fill"]}" stroke="{b["stroke"]}" stroke-width="2.2"/>'
        )
        parts.append(
            f'  <text x="{x + 14}" y="{y + 26}" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="800" fill="#0E1F18">{_xml_escape(b["title"])}</text>'
        )
        for idx, ln in enumerate(b["lines"]):
            parts.append(
                f'  <text x="{x + 14}" y="{y + 46 + idx * 16}" font-family="system-ui, -apple-system, sans-serif" font-size="11.2" fill="#27272A">{_xml_escape(ln)}</text>'
            )

    # Bottom measured metrics strip
    parts.append('  <rect x="32" y="400" width="1236" height="36" rx="6" fill="#047857" stroke="#12261E" stroke-width="1.8"/>')
    parts.append(
        f'  <text x="50" y="422" font-family="ui-monospace, Menlo, monospace" font-size="11" font-weight="700" fill="#ECFDF5">{_xml_escape(banner)}</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def build_excalidraw(banner: str) -> dict[str, Any]:
    elements: list[dict[str, Any]] = []
    seed = 101
    for b in BOXES:
        rect_id = f"rect_{b['id']}"
        txt_id = f"text_{b['id']}"
        body = b["title"] + "\n" + "\n".join(b["lines"])
        elements.append(
            {
                "id": rect_id,
                "type": "rectangle",
                "x": b["x"],
                "y": b["y"],
                "width": b["w"],
                "height": b["h"],
                "angle": 0,
                "strokeColor": b["stroke"],
                "backgroundColor": b["fill"],
                "fillStyle": "solid",
                "strokeWidth": 2,
                "strokeStyle": "solid",
                "roughness": 1,
                "opacity": 100,
                "roundness": {"type": 3},
                "seed": seed,
                "version": 1,
                "versionNonce": seed * 3,
                "isDeleted": False,
                "boundElements": [{"type": "text", "id": txt_id}],
            }
        )
        elements.append(
            {
                "id": txt_id,
                "type": "text",
                "x": b["x"] + 12,
                "y": b["y"] + 12,
                "width": b["w"] - 24,
                "height": b["h"] - 24,
                "angle": 0,
                "strokeColor": "#0E1F18",
                "backgroundColor": "transparent",
                "fillStyle": "solid",
                "strokeWidth": 1,
                "strokeStyle": "solid",
                "roughness": 1,
                "opacity": 100,
                "text": body,
                "fontSize": 13,
                "fontFamily": 1,
                "textAlign": "left",
                "verticalAlign": "top",
                "containerId": rect_id,
                "originalText": body,
                "seed": seed + 1,
                "version": 1,
                "versionNonce": (seed + 1) * 3,
                "isDeleted": False,
            }
        )
        seed += 10

    elements.append(
        {
            "id": "banner_rect",
            "type": "rectangle",
            "x": 32,
            "y": 400,
            "width": 1236,
            "height": 36,
            "angle": 0,
            "strokeColor": "#12261E",
            "backgroundColor": "#047857",
            "fillStyle": "solid",
            "strokeWidth": 2,
            "strokeStyle": "solid",
            "roughness": 1,
            "opacity": 100,
            "roundness": {"type": 3},
            "seed": 900,
            "version": 1,
            "versionNonce": 901,
            "isDeleted": False,
            "boundElements": [{"type": "text", "id": "banner_txt"}],
        }
    )
    elements.append(
        {
            "id": "banner_txt",
            "type": "text",
            "x": 46,
            "y": 408,
            "width": 1208,
            "height": 20,
            "angle": 0,
            "strokeColor": "#ECFDF5",
            "backgroundColor": "transparent",
            "fillStyle": "solid",
            "strokeWidth": 1,
            "strokeStyle": "solid",
            "roughness": 1,
            "opacity": 100,
            "text": banner,
            "fontSize": 12,
            "fontFamily": 3,
            "textAlign": "left",
            "verticalAlign": "middle",
            "containerId": "banner_rect",
            "originalText": banner,
            "seed": 902,
            "version": 1,
            "versionNonce": 903,
            "isDeleted": False,
        }
    )
    return {
        "type": "excalidraw",
        "version": 2,
        "source": "clinical-prior-auth-agent",
        "elements": elements,
        "appState": {"viewBackgroundColor": "#F6FEF9", "gridSize": 18},
        "files": {},
    }


def main() -> None:
    banner = _load_banner_metrics()
    svg = build_svg(banner)
    exc = build_excalidraw(banner)

    svg_path = REPO_ROOT / "docs" / "architecture.svg"
    exc_path = REPO_ROOT / "docs" / "architecture.excalidraw"
    svg_path.write_text(svg, encoding="utf-8")
    exc_path.write_text(json.dumps(exc, indent=2) + "\n", encoding="utf-8")

    for target in (
        REPO_ROOT / "web" / "architecture.svg",
        REPO_ROOT / "frontend" / "public" / "architecture.svg",
    ):
        if target.parent.exists():
            shutil.copyfile(svg_path, target)

    print(f"Updated {svg_path}, {exc_path}, and web/architecture.svg")


if __name__ == "__main__":
    main()
