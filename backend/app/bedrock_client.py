"""AWS Bedrock Runtime client for Amazon Titan Embed V2 and Claude Haiku 4.5.

Provides tenacity-backed retry/backoff for throttling, structured JSON parsing,
exact Bedrock token usage tracking, and USD cost accounting.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from dataclasses import dataclass
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from tenacity import (
    retry,
    retry_if_exception,
    stop_after_attempt,
    wait_exponential_jitter,
)

_PACE_LOCK = threading.Lock()
_LAST_LLM_CALL_TS = 0.0
_MIN_LLM_INTERVAL_S = float(os.environ.get("BEDROCK_MIN_INTERVAL_S", "1.5"))

DEFAULT_MODEL_ID = os.environ.get(
    "BEDROCK_MODEL_ID", "us.anthropic.claude-haiku-4-5-20251001-v1:0"
)
DEFAULT_EMBED_MODEL_ID = os.environ.get(
    "BEDROCK_EMBED_MODEL_ID", "amazon.titan-embed-text-v2:0"
)
DEFAULT_AWS_REGION = os.environ.get("AWS_REGION", "us-west-2")

# Official AWS Bedrock on-demand pricing (USD per 1M tokens, us-west-2)
HAIKU_45_INPUT_PRICE_PER_M = 1.00
HAIKU_45_OUTPUT_PRICE_PER_M = 5.00
TITAN_EMBED_V2_INPUT_PRICE_PER_M = 0.02


def _is_retryable_bedrock_error(exc: BaseException) -> bool:
    if isinstance(exc, ClientError):
        code = exc.response.get("Error", {}).get("Code", "")
        return code in {
            "ThrottlingException",
            "TooManyRequestsException",
            "ServiceUnavailableException",
            "ModelTimeoutException",
            "InternalServerException",
        }
    return isinstance(exc, (TimeoutError, ConnectionError, json.JSONDecodeError, ValueError))


def extract_json_object(raw_text: str) -> dict[str, Any]:
    """Robustly parse a JSON object from an LLM completion."""
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        parsed = json.loads(cleaned[start : end + 1])
        if isinstance(parsed, dict):
            return parsed
    raise ValueError(f"Model response did not contain a valid JSON object: {raw_text[:240]}")


@dataclass
class BedrockCompletion:
    model_id: str
    raw_text: str
    parsed: dict[str, Any]
    input_tokens: int
    output_tokens: int
    latency_ms: float
    cost_usd: float


@dataclass
class BedrockEmbedding:
    model_id: str
    vector: list[float]
    input_tokens: int
    latency_ms: float
    cost_usd: float


def _log_retry(retry_state: Any) -> None:
    exc = retry_state.outcome.exception() if retry_state.outcome else None
    wait_s = retry_state.next_action.sleep if retry_state.next_action else 0.0
    print(
        f"  [Bedrock retry #{retry_state.attempt_number}] {type(exc).__name__}: "
        f"{str(exc)[:140]} (sleeping {wait_s:.1f}s)",
        flush=True,
    )


class BedrockClient:
    """Production AWS Bedrock Runtime wrapper with exponential backoff."""

    def __init__(
        self,
        region_name: str | None = None,
        model_id: str | None = None,
        embed_model_id: str | None = None,
        runtime_client: Any = None,
    ) -> None:
        self.region_name = region_name or os.environ.get("AWS_REGION", DEFAULT_AWS_REGION)
        self.model_id = model_id or DEFAULT_MODEL_ID
        self.embed_model_id = embed_model_id or DEFAULT_EMBED_MODEL_ID
        self._explicit_client = runtime_client
        self._thread_local = threading.local()

    @property
    def client(self) -> Any:
        if self._explicit_client is not None:
            return self._explicit_client
        cli = getattr(self._thread_local, "client", None)
        if cli is None:
            cli = boto3.client(
                "bedrock-runtime",
                region_name=self.region_name,
                config=Config(
                    connect_timeout=10,
                    read_timeout=60,
                    retries={"max_attempts": 1, "mode": "standard"},
                ),
            )
            self._thread_local.client = cli
        return cli

    @retry(
        retry=retry_if_exception(_is_retryable_bedrock_error),
        wait=wait_exponential_jitter(initial=2.0, max=30.0, jitter=2.0),
        stop=stop_after_attempt(12),
        reraise=True,
    )
    def embed_text(self, text: str, dimensions: int = 256) -> BedrockEmbedding:
        """Generate an L2-normalized dense embedding via Amazon Titan Embed Text V2."""
        t0 = time.perf_counter()
        payload = {
            "inputText": text[:8000],
            "dimensions": dimensions,
            "normalize": True,
        }
        resp = self.client.invoke_model(
            modelId=self.embed_model_id,
            contentType="application/json",
            accept="application/json",
            body=json.dumps(payload),
        )
        body = json.loads(resp["body"].read())
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        in_tok = int(body.get("inputTextTokenCount", max(1, len(text) // 4)))
        cost = (in_tok / 1_000_000.0) * TITAN_EMBED_V2_INPUT_PRICE_PER_M
        return BedrockEmbedding(
            model_id=self.embed_model_id,
            vector=[float(x) for x in body["embedding"]],
            input_tokens=in_tok,
            latency_ms=latency_ms,
            cost_usd=cost,
        )

    @retry(
        retry=retry_if_exception(_is_retryable_bedrock_error),
        wait=wait_exponential_jitter(initial=4.0, max=45.0, jitter=4.0),
        stop=stop_after_attempt(18),
        before_sleep=_log_retry,
        reraise=True,
    )
    def invoke_json(
        self,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int = 1400,
        temperature: float = 0.0,
    ) -> BedrockCompletion:
        """Invoke Claude Haiku 4.5 on AWS Bedrock and parse a structured JSON object."""
        global _LAST_LLM_CALL_TS
        if _MIN_LLM_INTERVAL_S > 0:
            with _PACE_LOCK:
                now = time.monotonic()
                wait_s = _MIN_LLM_INTERVAL_S - (now - _LAST_LLM_CALL_TS)
                if wait_s > 0:
                    time.sleep(wait_s)
                _LAST_LLM_CALL_TS = time.monotonic()

        t0 = time.perf_counter()
        payload = {
            "anthropic_version": "bedrock-2023-05-31",
            "max_tokens": max_tokens,
            "temperature": temperature,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        resp = self.client.invoke_model(
            modelId=self.model_id,
            contentType="application/json",
            accept="application/json",
            body=json.dumps(payload),
        )
        body = json.loads(resp["body"].read())
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        text_blocks = [
            blk.get("text", "")
            for blk in body.get("content", [])
            if blk.get("type") == "text"
        ]
        raw_text = "\n".join(text_blocks).strip()
        usage = body.get("usage", {})
        in_tok = int(usage.get("input_tokens", 0))
        out_tok = int(usage.get("output_tokens", 0))
        cost = (
            (in_tok / 1_000_000.0) * HAIKU_45_INPUT_PRICE_PER_M
            + (out_tok / 1_000_000.0) * HAIKU_45_OUTPUT_PRICE_PER_M
        )
        parsed = extract_json_object(raw_text)
        return BedrockCompletion(
            model_id=self.model_id,
            raw_text=raw_text,
            parsed=parsed,
            input_tokens=in_tok,
            output_tokens=out_tok,
            latency_ms=latency_ms,
            cost_usd=cost,
        )
