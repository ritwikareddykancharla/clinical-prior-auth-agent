#!/usr/bin/env bash
set -euo pipefail

unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_DEFAULT_PROFILE
export AWS_PROFILE="${AWS_PROFILE:-portfolio}"
export AWS_REGION="${AWS_REGION:-us-west-2}"

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
BUCKET_NAME="clinical-auth-web-${ACCOUNT_ID}-${AWS_REGION}"
LAMBDA_NAME="clinical-auth-api-origin"
ROLE_NAME="clinical-auth-lambda-role"
OAC_NAME="clinical-auth-oac"
DIST_COMMENT="Clinical Prior-Auth Agent"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "=== Deploying Clinical Prior-Auth Agent to AWS ($ACCOUNT_ID / $AWS_REGION) ==="

# 0. Ensure fresh benchmark results & production frontend dist
(cd "$REPO_ROOT" && python3 benchmarks/run_eval.py)
if [ ! -d "$REPO_ROOT/frontend/dist" ]; then
  echo "Building frontend/dist..."
  (cd "$REPO_ROOT/frontend" && npm run build)
fi

# 1. IAM Role for Lambda
if ! aws iam get-role --role-name "$ROLE_NAME" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE_NAME" --assume-role-policy-document '{
    "Version":"2012-10-17",
    "Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]
  }' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE_NAME" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  echo "Waiting 10s for IAM propagation..."
  sleep 10
fi
ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/${ROLE_NAME}"

# 2. Package lightweight stdlib Lambda zip (backend/ + data/ + benchmarks/results.json)
TMP_ZIP="/tmp/clinical_prior_auth_lambda.zip"
rm -f "$TMP_ZIP"
(
  cd "$REPO_ROOT"
  zip -qr "$TMP_ZIP" \
    backend/app \
    backend/lambda_handler.py \
    data/cms_policies.json \
    data/synthetic_cases.json \
    benchmarks/results.json \
    -x "*/__pycache__/*" "*.pyc"
)

if aws lambda get-function --function-name "$LAMBDA_NAME" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$LAMBDA_NAME" --zip-file "fileb://${TMP_ZIP}" >/dev/null
  aws lambda wait function-updated --function-name "$LAMBDA_NAME"
else
  aws lambda create-function \
    --function-name "$LAMBDA_NAME" \
    --runtime python3.12 \
    --handler backend.lambda_handler.lambda_handler \
    --role "$ROLE_ARN" \
    --timeout 30 \
    --memory-size 256 \
    --zip-file "fileb://${TMP_ZIP}" >/dev/null
  aws lambda wait function-active-v2 --function-name "$LAMBDA_NAME"
fi

# 3. Lambda Function URL + Dual Public Permissions (post-Oct 2025 AWS requirement)
FUNC_URL="$(aws lambda get-function-url-config --function-name "$LAMBDA_NAME" --query FunctionUrl --output text 2>/dev/null || true)"
if [ -z "$FUNC_URL" ]; then
  FUNC_URL="$(aws lambda create-function-url-config --function-name "$LAMBDA_NAME" --auth-type NONE --query FunctionUrl --output text)"
fi
aws lambda add-permission --function-name "$LAMBDA_NAME" --statement-id PublicUrlInvoke \
  --action lambda:InvokeFunctionUrl --principal "*" --function-url-auth-type NONE >/dev/null 2>&1 || true
aws lambda add-permission --function-name "$LAMBDA_NAME" --statement-id PublicFnInvokeViaUrl \
  --action lambda:InvokeFunction --principal "*" --invoked-via-function-url >/dev/null 2>&1 || true
LAMBDA_DOMAIN="$(echo "$FUNC_URL" | sed -E 's#https://([^/]+)/?#\1#')"
echo "Lambda URL: $FUNC_URL"

# 4. Private S3 bucket for Create UI Pro frontend/dist/
if ! aws s3api head-bucket --bucket "$BUCKET_NAME" >/dev/null 2>&1; then
  aws s3api create-bucket --bucket "$BUCKET_NAME" --region "$AWS_REGION" \
    --create-bucket-configuration "LocationConstraint=${AWS_REGION}" >/dev/null
  aws s3api put-public-access-block --bucket "$BUCKET_NAME" \
    --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
fi

aws s3 sync "$REPO_ROOT/frontend/dist/" "s3://${BUCKET_NAME}/" --delete
aws s3 cp "$REPO_ROOT/frontend/dist/index.html" "s3://${BUCKET_NAME}/index.html" \
  --content-type "text/html; charset=utf-8" --cache-control "no-cache"

# 5. CloudFront OAC + Distribution
OAC_ID="$(aws cloudfront list-origin-access-controls --query "OriginAccessControlList.Items[?Name=='${OAC_NAME}'].Id | [0]" --output text)"
if [ -z "$OAC_ID" ] || [ "$OAC_ID" = "None" ]; then
  OAC_ID="$(aws cloudfront create-origin-access-control --origin-access-control-config "{
    \"Name\":\"${OAC_NAME}\",
    \"Description\":\"OAC for Clinical Prior-Auth Agent S3 origin\",
    \"SigningProtocol\":\"sigv4\",
    \"SigningBehavior\":\"always\",
    \"OriginAccessControlOriginType\":\"s3\"
  }" --query OriginAccessControl.Id --output text)"
fi

DIST_ID="$(aws cloudfront list-distributions --query "DistributionList.Items[?Comment=='${DIST_COMMENT}'].Id | [0]" --output text)"
if [ -z "$DIST_ID" ] || [ "$DIST_ID" = "None" ]; then
  CALLER_REF="clinical-auth-$(date +%s)"
  DIST_CFG=$(cat <<EOF
{
  "CallerReference": "${CALLER_REF}",
  "Comment": "${DIST_COMMENT}",
  "Enabled": true,
  "DefaultRootObject": "index.html",
  "PriceClass": "PriceClass_100",
  "Origins": {
    "Quantity": 2,
    "Items": [
      {
        "Id": "S3WebOrigin",
        "DomainName": "${BUCKET_NAME}.s3.${AWS_REGION}.amazonaws.com",
        "OriginAccessControlId": "${OAC_ID}",
        "S3OriginConfig": { "OriginAccessIdentity": "" }
      },
      {
        "Id": "LambdaApiOrigin",
        "DomainName": "${LAMBDA_DOMAIN}",
        "CustomOriginConfig": {
          "HTTPPort": 80,
          "HTTPSPort": 443,
          "OriginProtocolPolicy": "https-only",
          "OriginSslProtocols": { "Quantity": 1, "Items": ["TLSv1.2"] }
        }
      }
    ]
  },
  "DefaultCacheBehavior": {
    "TargetOriginId": "S3WebOrigin",
    "ViewerProtocolPolicy": "redirect-to-https",
    "AllowedMethods": { "Quantity": 2, "Items": ["GET", "HEAD"] },
    "Compress": true,
    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6"
  },
  "CacheBehaviors": {
    "Quantity": 1,
    "Items": [
      {
        "PathPattern": "/api/*",
        "TargetOriginId": "LambdaApiOrigin",
        "ViewerProtocolPolicy": "redirect-to-https",
        "AllowedMethods": {
          "Quantity": 7,
          "Items": ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"],
          "CachedMethods": { "Quantity": 2, "Items": ["GET", "HEAD"] }
        },
        "Compress": true,
        "CachePolicyId": "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
        "OriginRequestPolicyId": "b689b0a8-53d0-40ab-baf2-68738e2966ac"
      }
    ]
  },
  "CustomErrorResponses": {
    "Quantity": 1,
    "Items": [
      {
        "ErrorCode": 404,
        "ResponsePagePath": "/index.html",
        "ResponseCode": "200",
        "ErrorCachingMinTTL": 60
      }
    ]
  }
}
EOF
)
  DIST_ID="$(aws cloudfront create-distribution --distribution-config "$DIST_CFG" --query Distribution.Id --output text)"
fi

DIST_DOMAIN="$(aws cloudfront get-distribution --id "$DIST_ID" --query Distribution.DomainName --output text)"
DIST_ARN="arn:aws:cloudfront::${ACCOUNT_ID}:distribution/${DIST_ID}"

aws s3api put-bucket-policy --bucket "$BUCKET_NAME" --policy "{
  \"Version\":\"2012-10-17\",
  \"Statement\":[{
    \"Sid\":\"AllowCloudFrontOAC\",
    \"Effect\":\"Allow\",
    \"Principal\":{\"Service\":\"cloudfront.amazonaws.com\"},
    \"Action\":\"s3:GetObject\",
    \"Resource\":\"arn:aws:s3:::${BUCKET_NAME}/*\",
    \"Condition\":{\"StringEquals\":{\"AWS:SourceArn\":\"${DIST_ARN}\"}}
  }]
}"

aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null
echo "=========================================="
echo "LIVE URL:        https://${DIST_DOMAIN}/"
echo "DISTRIBUTION ID: ${DIST_ID}"
echo "S3 BUCKET:       ${BUCKET_NAME}"
echo "LAMBDA URL:      ${FUNC_URL}"
echo "=========================================="
