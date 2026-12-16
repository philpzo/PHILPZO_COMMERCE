#!/bin/bash
# Deploy Next.js static export to Render Static Sites

# Usage: ./deploy-render-static.sh <project-name> <build-dir> <api-token>

PROJECT_NAME=$1
BUILD_DIR=$2
API_TOKEN=$3

if [ -z "$PROJECT_NAME" ] || [ -z "$BUILD_DIR" ] || [ -z "$API_TOKEN" ]; then
    echo "Usage: $0 <project-name> <build-dir> <api-token>"
    exit 1
fi

echo "Deploying $PROJECT_NAME to Render Static Sites..."

# Create a zip of the build directory
cd "$BUILD_DIR"
zip -r ../deploy.zip . -x "*.map" -x "*.tsbuildinfo" -x "*.ts" -x "*.tsx" -x "*.md" -x "*.txt" -x "*.json" -x "*.config.*" -x "*.lock" -x "*.toml" -x "*.yml" -x "*.yaml" -x "*.sh" -x "*.bat" -x "*.ps1" -x "*.cmd" -x "*.git*" -x "*.env*" -x "*.log" -x "*.tmp" -x "*/node_modules/*" -x "*/dist/*" -x "*/build/*" -x "*/.git/*" -x "*/.github/*" -x "*/.vscode/*" -x "*/.idea/*" -x "*/coverage/*" -x "*/.nyc_output/*" -x "*/.turbo/*" -x "*/.next/cache/*" -x "*/.next/trace" -x "*/.next/*.map" -x "*/.next/required-server-files.json" -x "*/.next/routes-manifest.json" -x "*/.next/prerender-manifest.json" -x "*/.next/react-loadable-manifest.json" -x "*/.next/app-build-manifest.json" -x "*/.next/build-manifest.json" -x "*/.next/package.json" -x "*/.next/required-server-files.json" 2>/dev/null

# Upload to Render via API
# Render Static Sites API endpoint
echo "Uploading to Render Static Sites..."

# For Render Static Sites, we need to use the Render API
# First, create the static site
curl -X POST "https://api.render.com/v1/services" \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "static_site",
    "name": "'"$PROJECT_NAME"'",
    "repo": "https://github.com/philpzo/philpzo-commerce",
    "branch": "main",
    "buildCommand": "cd apps/'$PROJECT_NAME' && npm install && npm run build",
    "staticPublishPath": "apps/'$PROJECT_NAME'/.next",
    "envVars": [
      {"key": "NEXT_PUBLIC_API_BASE_URL", "value": "https://api.philpzo.com/api/v1"},
      {"key": "NEXT_PUBLIC_APP_ENV", "value": "production"}
    ]
  }'

echo "Deployment initiated for $PROJECT_NAME"
