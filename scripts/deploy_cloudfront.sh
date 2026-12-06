#!/usr/bin/env bash
set -euo pipefail

unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_DEFAULT_PROFILE AWS_CREDENTIAL_EXPIRATION
export AWS_PROFILE="portfolio"
export AWS_REGION="${AWS_REGION:-us-west-2}"

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
BUCKET_NAME="clinical-auth-web-${ACCOUNT_ID}-${AWS_REGION}"
LAMBDA_NAME="clinical-auth-api-origin"
DIST_ID="E1DEJQS65YRI2U"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "=== Deploying Clinical Prior-Auth Agent to AWS ($ACCOUNT_ID / $AWS_REGION) ==="

# 1. Build Linux x86_64 Python 3.12 Lambda deployment package with real LangGraph + Tenacity
PKG_DIR="/tmp/clinical_prior_auth_lambda_pkg"
TMP_ZIP="/tmp/clinical_prior_auth_lambda.zip"
rm -rf "$PKG_DIR" "$TMP_ZIP"
mkdir -p "$PKG_DIR"

echo "Installing Linux x86_64 Python 3.12 runtime dependencies (langgraph, tenacity)..."
uv pip install \
  --python-platform x86_64-manylinux2014 \
  --python-version 3.12 \
  --target "$PKG_DIR" \
  langgraph tenacity >/dev/null

# Strip unnecessary metadata/tests to keep cold starts fast
find "$PKG_DIR" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
find "$PKG_DIR" -type d -name "tests" -exec rm -rf {} + 2>/dev/null || true

# Copy application code, real Titan V2 embeddings, synthetic fixtures, and live Bedrock eval artifacts
mkdir -p "$PKG_DIR/backend" "$PKG_DIR/data" "$PKG_DIR/benchmarks" "$PKG_DIR/sql"
cp -R "$REPO_ROOT/backend/app" "$PKG_DIR/backend/app"
cp "$REPO_ROOT/backend/lambda_handler.py" "$PKG_DIR/backend/lambda_handler.py"
cp "$REPO_ROOT/data/cms_policies.json" "$PKG_DIR/data/cms_policies.json"
cp "$REPO_ROOT/data/policy_embeddings.json" "$PKG_DIR/data/policy_embeddings.json"
cp "$REPO_ROOT/data/synthetic_cases.json" "$PKG_DIR/data/synthetic_cases.json"
cp "$REPO_ROOT/benchmarks/results.json" "$PKG_DIR/benchmarks/results.json"
cp "$REPO_ROOT/benchmarks/live_bedrock_50cases.jsonl" "$PKG_DIR/benchmarks/live_bedrock_50cases.jsonl"
cp "$REPO_ROOT/sql/schema.sql" "$PKG_DIR/sql/schema.sql"
find "$PKG_DIR/backend" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true

(cd "$PKG_DIR" && zip -qr "$TMP_ZIP" .)
ZIP_SIZE="$(du -sh "$TMP_ZIP" | awk '{print $1}')"
echo "Packaged Lambda zip: $TMP_ZIP ($ZIP_SIZE)"

# 2. Update Lambda code (preserves attached portfolio-bedrock-rate-limiter:2 layer & env vars)
aws lambda update-function-code \
  --function-name "$LAMBDA_NAME" \
  --zip-file "fileb://${TMP_ZIP}" >/dev/null
aws lambda wait function-updated --function-name "$LAMBDA_NAME"

# Ensure 512 MB memory for fast LangGraph cold starts while preserving layers
aws lambda update-function-configuration \
  --function-name "$LAMBDA_NAME" \
  --memory-size 512 \
  --timeout 30 >/dev/null
aws lambda wait function-updated --function-name "$LAMBDA_NAME"

# Verify rate-limiter layer is still attached
LAYERS="$(aws lambda get-function-configuration --function-name "$LAMBDA_NAME" --query "Layers[].Arn" --output text)"
echo "Lambda Layers Verified: $LAYERS"

# 3. Sync Clinical Emerald Journal web/index.html & docs/architecture.svg to private S3 origin
aws s3 cp "$REPO_ROOT/web/index.html" "s3://${BUCKET_NAME}/index.html" \
  --content-type "text/html; charset=utf-8" --cache-control "no-cache"
aws s3 cp "$REPO_ROOT/docs/architecture.svg" "s3://${BUCKET_NAME}/architecture.svg" \
  --content-type "image/svg+xml" --cache-control "public, max-age=3600"

# 4. Invalidate CloudFront distribution E1DEJQS65YRI2U
aws cloudfront create-invalidation \
  --distribution-id "$DIST_ID" \
  --paths "/" "/index.html" "/architecture.svg" "/api/*" >/dev/null

rm -rf "$PKG_DIR" "$TMP_ZIP"
echo "=========================================="
echo "LIVE URL:        https://d2pscy0rblz0b2.cloudfront.net/"
echo "DISTRIBUTION ID: ${DIST_ID}"
echo "S3 BUCKET:       ${BUCKET_NAME}"
echo "LAMBDA:          ${LAMBDA_NAME}"
echo "=========================================="
