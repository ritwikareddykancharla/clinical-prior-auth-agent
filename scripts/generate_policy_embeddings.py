#!/usr/bin/env python3
"""Generate REAL Amazon Titan Embed Text V2 (256-dim normalized) embeddings for every
CMS NCD/LCD policy version and every clause in data/cms_policies.json.

Saves outputs to data/policy_embeddings.json and optionally upserts into PostgreSQL
`policy_clauses` when DATABASE_URL is configured.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from backend.app.bedrock_client import BedrockClient, DEFAULT_EMBED_MODEL_ID


def build_policy_text(pol: dict[str, Any]) -> str:
    clauses = " ".join(f"{c['clause_id']} {c['title']}: {c['text']}" for c in pol["clauses"])
    return (
        f"Policy {pol['policy_id']} ({pol['version_id']}) | {pol['title']} | "
        f"Specialty: {pol['specialty']} | CPT: {', '.join(pol['procedure_codes'])} | "
        f"ICD-10: {', '.join(pol['icd10_examples'])} | "
        f"Effective {pol['effective_from']} to {pol['effective_to']}. "
        f"{pol['amendment_summary']} {clauses}"
    )


def build_clause_text(pol: dict[str, Any], clause: dict[str, Any]) -> str:
    return (
        f"{pol['policy_id']} {pol['version_id']} {pol['title']} "
        f"CPT {' '.join(pol['procedure_codes'])} "
        f"Clause {clause['clause_id']} {clause['title']}: {clause['text']} "
        f"Required evidence: {clause['required_evidence']}"
    )


def load_into_postgres(policies: list[dict[str, Any]], clause_embeddings: dict[str, list[float]]) -> None:
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        return
    import psycopg

    schema_sql = (REPO_ROOT / "sql" / "schema.sql").read_text(encoding="utf-8")
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute(schema_sql)
            for pol in policies:
                primary_cpt = pol["procedure_codes"][0]
                for clause in pol["clauses"]:
                    vec = clause_embeddings[clause["clause_id"]]
                    vec_literal = "[" + ",".join(f"{v:.8f}" for v in vec) + "]"
                    cur.execute(
                        """
                        INSERT INTO policy_clauses (
                            policy_id, version_id, clause_id, title, specialty,
                            cpt_code, procedure_codes, icd10_examples,
                            effective_from, effective_to, amendment_summary,
                            clause_title, clause_text, verbatim_span,
                            required_evidence, embedding
                        ) VALUES (
                            %s, %s, %s, %s, %s,
                            %s, %s, %s,
                            %s::date, %s::date, %s,
                            %s, %s, %s,
                            %s, %s::vector
                        )
                        ON CONFLICT (clause_id) DO UPDATE SET
                            clause_text = EXCLUDED.clause_text,
                            verbatim_span = EXCLUDED.verbatim_span,
                            embedding = EXCLUDED.embedding
                        """,
                        (
                            pol["policy_id"],
                            pol["version_id"],
                            clause["clause_id"],
                            pol["title"],
                            pol["specialty"],
                            primary_cpt,
                            pol["procedure_codes"],
                            pol["icd10_examples"],
                            pol["effective_from"],
                            pol["effective_to"],
                            pol["amendment_summary"],
                            clause["title"],
                            clause["text"],
                            clause["span"],
                            clause["required_evidence"],
                            vec_literal,
                        ),
                    )
        conn.commit()
    print("Loaded all policy clauses and Titan V2 embeddings into PostgreSQL pgvector.")


def main() -> None:
    policies_path = REPO_ROOT / "data" / "cms_policies.json"
    policies = json.loads(policies_path.read_text(encoding="utf-8"))["policies"]

    client = BedrockClient(embed_model_id=DEFAULT_EMBED_MODEL_ID)
    policy_embeddings: dict[str, list[float]] = {}
    clause_embeddings: dict[str, list[float]] = {}
    total_tokens = 0
    total_cost = 0.0

    for pol in policies:
        p_res = client.embed_text(build_policy_text(pol), dimensions=256)
        policy_embeddings[pol["version_id"]] = [round(v, 7) for v in p_res.vector]
        total_tokens += p_res.input_tokens
        total_cost += p_res.cost_usd

        for clause in pol["clauses"]:
            c_res = client.embed_text(build_clause_text(pol, clause), dimensions=256)
            clause_embeddings[clause["clause_id"]] = [round(v, 7) for v in c_res.vector]
            total_tokens += c_res.input_tokens
            total_cost += c_res.cost_usd

    out = {
        "metadata": {
            "model_id": DEFAULT_EMBED_MODEL_ID,
            "dimensions": 256,
            "normalized": True,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "policy_versions_embedded": len(policy_embeddings),
            "clauses_embedded": len(clause_embeddings),
            "total_input_tokens": total_tokens,
            "total_cost_usd": round(total_cost, 6),
        },
        "policy_embeddings": policy_embeddings,
        "clause_embeddings": clause_embeddings,
    }
    out_path = REPO_ROOT / "data" / "policy_embeddings.json"
    out_path.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(
        f"Embedded {len(policy_embeddings)} policy versions + {len(clause_embeddings)} clauses "
        f"via {DEFAULT_EMBED_MODEL_ID} ({total_tokens} tokens, ${total_cost:.6f}) -> {out_path}"
    )
    load_into_postgres(policies, clause_embeddings)


if __name__ == "__main__":
    main()
