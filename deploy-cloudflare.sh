#!/bin/bash
# Deploy to Cloudflare Pages using API directly

# Usage: ./deploy-cloudflare.sh <project-name> <account-id> <api-token> <build-dir>

PROJECT_NAME=$1
ACCOUNT_ID=$2
API_TOKEN=$3
BUILD_DIR=$4

if [ -z "$PROJECT_NAME" ] || [ -z "$ACCOUNT_ID" ] || [ -z "$API_TOKEN" ] || [ -z "$BUILD_DIR" ]; then
    echo "Usage: $0 <project-name> <account-id> <api-token> <build-dir>"
    exit 1
fi

echo "Deploying $PROJECT_NAME to Cloudflare Pages..."

# Create a zip of the build directory
cd "$BUILD_DIR"
zip -r ../deploy.zip . -x "*.map" -x "*.tsbuildinfo" -x "*.ts" -x "*.tsx" -x "*.md" -x "*.txt" -x "*.json" -x "*.config.*" -x "*.lock" -x "*.toml" -x "*.yml" -x "*.yaml" -x "*.sh" -x "*.bat" -x "*.ps1" -x "*.cmd" -x "*.git*" -x "*.env*" -x "*.log" -x "*.tmp" -x "*.tmp/*" -x "*/node_modules/*" -x "*/dist/*" -x "*/build/*" -x "*/.git/*" -x "*/.github/*" -x "*/.vscode/*" -x "*/.idea/*" -x "*/coverage/*" -x "*/.nyc_output/*" -x "*/.turbo/*" -x "*/.next/cache/*" -x "*/.next/trace" -x "*/.next/*.map" -x "*/.next/required-server-files.json" -x "*/.next/routes-manifest.json" -x "*/.next/prerender-manifest.json" -x "*/.next/react-loadable-manifest.json" -x "*/.next/app-build-manifest.json" -x "*/.next/build-manifest.json" -x "*/.next/package.json" -x "*/.next/required-server-files.json" 2>/dev/null

# Actually, for Cloudflare Pages, we need to upload the .next directory contents
# Let's use the Cloudflare API to create a deployment

# First, create a new deployment
DEPLOYMENT_RESPONSE=$(curl -s -X POST \
  "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/pages/projects/$PROJECT_NAME/deployments" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"branch":"main","environment":"production"}')

echo "Deployment response: $DEPLOYMENT_RESPONSE"

# The above is simplified - actual deployment requires uploading files via multipart/form-data
# For Cloudflare Pages, the recommended approach is using wrangler CLI
echo "Note: Full deployment requires wrangler CLI or multipart upload via API"
echo "Build directory: $BUILD_DIR"
