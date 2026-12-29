#!/usr/bin/env bash
# Runs the 5k immediate batch SMS load test against a sandbox environment.
#
# Required env vars:
#   API_USERNAME      Basic Auth username
#   API_PASSWORD      Basic Auth password
#
# Optional env vars:
#   BASE_URL          API base URL (default: https://21gateway-back.3035service.com)
#   REQUEST_DELAY     Delay between requests in ms (default: 1)
#
# Never hardcode API_USERNAME or API_PASSWORD in this file.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

BASE_URL="${BASE_URL:-https://21gateway-back.3035service.com}"
REQUEST_DELAY="${REQUEST_DELAY:-1}"

if [[ -z "${API_USERNAME:-}" || -z "${API_PASSWORD:-}" ]]; then
  echo "ERROR: API_USERNAME and API_PASSWORD must be set" >&2
  exit 1
fi

echo "Generating fresh load data..."
node "$SCRIPT_DIR/generate-sms-load.mjs" --mode batch --records 5000

ENV_FILE="$(mktemp /tmp/newman-env-XXXXXX.json)"
trap 'rm -f "$ENV_FILE"' EXIT

node -e "
const rawUrl = process.argv[1];
const baseUrl = rawUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
const env = {
  id: 'run-env',
  name: 'run-env',
  values: [
    { key: 'baseUrl',          value: baseUrl,         enabled: true },
    { key: 'apiUsername',      value: process.argv[2], enabled: true },
    { key: 'apiPassword',      value: process.argv[3], enabled: true },
    { key: 'sandboxConfirmed', value: 'true',          enabled: true },
  ]
};
require('fs').writeFileSync(process.argv[4], JSON.stringify(env));
" "$BASE_URL" "$API_USERNAME" "$API_PASSWORD" "$ENV_FILE"

echo "Running 5k immediate batch load test..."
echo "  base URL : $BASE_URL"
echo "  delay    : ${REQUEST_DELAY}ms"
echo ""

npx newman run "$SCRIPT_DIR/sms-load-batch-5k.postman_collection.json" \
  --iteration-data "$SCRIPT_DIR/sms-load-batch-5k.postman-data.json" \
  --environment "$ENV_FILE" \
  --delay-request "$REQUEST_DELAY"
