#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v gh >/dev/null || ! gh auth status >/dev/null 2>&1; then
  echo "GitHub CLI is not authenticated. Run: gh auth login"
  exit 1
fi

if ! npx --yes vercel whoami >/dev/null 2>&1; then
  echo "Vercel login required."
  npx --yes vercel login
fi

npx --yes vercel link

API_TOKEN="$(openssl rand -hex 32)"
GITHUB_TOKEN="$(gh auth token)"

for environment in production preview development; do
  printf "%s" "$API_TOKEN" | npx --yes vercel env add API_ACCESS_TOKEN "$environment"
  printf "%s" "$GITHUB_TOKEN" | npx --yes vercel env add GITHUB_ACTIONS_TOKEN "$environment"
  printf "%s" "abdallh10055/BookToText" | npx --yes vercel env add GITHUB_REPOSITORY "$environment"
  printf "%s" "main" | npx --yes vercel env add GITHUB_ACTIONS_REF "$environment"
done

npx --yes vercel deploy --prod

echo
echo "Deployment complete."
echo "Your API token is:"
echo "$API_TOKEN"
