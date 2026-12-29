#!/usr/bin/env bash
# Runs the 5k scheduled SMS load test against a sandbox environment.
#
# Required env vars:
#   API_USERNAME      Basic Auth username
#   API_PASSWORD      Basic Auth password
#   SCHEDULED_DATE    Date for the scheduled messages (YYYY-MM-DD)
#   SCHEDULED_TIME    Time for the scheduled messages (HH:mm, 24-hour)
#
# Optional env vars:
#   BASE_URL              API base URL (default: https://21gateway-back.3035service.com)
#   SCHEDULED_TIMEZONE    UTC offset (default: -03:00)
#   REQUEST_DELAY         Delay between requests in ms (default: 0 for SQS mode, use 1100 for sync)
#
# Never hardcode API_USERNAME or API_PASSWORD in this file.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

BASE_URL="${BASE_URL:-https://21gateway-back.3035service.com}"
SCHEDULED_TIMEZONE="${SCHEDULED_TIMEZONE:--03:00}"
REQUEST_DELAY="${REQUEST_DELAY:-1}"

if [[ -z "${API_USERNAME:-}" || -z "${API_PASSWORD:-}" ]]; then
  echo "ERROR: API_USERNAME and API_PASSWORD must be set" >&2
  exit 1
fi
if [[ -z "${SCHEDULED_DATE:-}" || -z "${SCHEDULED_TIME:-}" ]]; then
  echo "ERROR: SCHEDULED_DATE (YYYY-MM-DD) and SCHEDULED_TIME (HH:mm) must be set" >&2
  exit 1
fi

echo "Generating fresh load data..."
node "$SCRIPT_DIR/generate-sms-load.mjs" --mode scheduled

ENV_FILE="$(mktemp /tmp/newman-env-XXXXXX.json)"
trap 'rm -f "$ENV_FILE"' EXIT

node -e "
// The collection URL is https://{{baseUrl}}/v1/send, so Newman prepends 'https://'.
// Pass only the hostname (no protocol) so the final URL is https://<host>/v1/send.
const rawUrl = process.argv[1];
const baseUrl = rawUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
const env = {
  id: 'run-env',
  name: 'run-env',
  values: [
    { key: 'baseUrl',           value: baseUrl,          enabled: true },
    { key: 'apiUsername',       value: process.argv[2],  enabled: true },
    { key: 'apiPassword',       value: process.argv[3],  enabled: true },
    { key: 'sandboxConfirmed',  value: 'true',           enabled: true },
    { key: 'scheduledDate',     value: process.argv[4],  enabled: true },
    { key: 'scheduledTime',     value: process.argv[5],  enabled: true },
    { key: 'scheduledTimezone', value: process.argv[6],  enabled: true },
  ]
};
require('fs').writeFileSync(process.argv[7], JSON.stringify(env));
" "$BASE_URL" "$API_USERNAME" "$API_PASSWORD" "$SCHEDULED_DATE" "$SCHEDULED_TIME" "$SCHEDULED_TIMEZONE" "$ENV_FILE"

echo "Running 5k scheduled load test..."
echo "  base URL : $BASE_URL"
echo "  scheduled: $SCHEDULED_DATE $SCHEDULED_TIME $SCHEDULED_TIMEZONE"
echo "  delay    : ${REQUEST_DELAY}ms"
echo ""

npx newman run "$SCRIPT_DIR/sms-load-scheduled-5k.postman_collection.json" \
  --iteration-data "$SCRIPT_DIR/sms-load-scheduled-5k.postman-data.json" \
  --environment "$ENV_FILE" \
  --delay-request "$REQUEST_DELAY"
