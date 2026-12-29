#!/usr/bin/env bash
# Monitors dispatch batch completion after a scheduled SMS run.
#
# Polls the sms_dispatch_batches table until all recent open batches complete,
# then prints total elapsed time and throughput.
#
# Required env vars:
#   DATABASE_URL   PostgreSQL connection string
#                  e.g. postgres://user:pass@host:5432/dbname
#
# Optional env vars:
#   WINDOW_MINUTES  How far back to look for batches (default: 60)
#   POLL_INTERVAL   Seconds between polls (default: 5)
#
# Usage:
#   DATABASE_URL=postgres://... bash ops/postman/monitor-dispatch.sh
#
# If using kubectl port-forward:
#   kubectl port-forward -n <ns> svc/postgres 5432:5432 &
#   DATABASE_URL=postgres://user:pass@localhost:5432/dbname bash ops/postman/monitor-dispatch.sh
set -euo pipefail

DATABASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
WINDOW_MINUTES="${WINDOW_MINUTES:-60}"
POLL_INTERVAL="${POLL_INTERVAL:-5}"

QUERY_STATUS="
SELECT
  COUNT(*)                                   AS total,
  COUNT(*) FILTER (WHERE completed_at IS NULL) AS open,
  COUNT(*) FILTER (WHERE completed_at IS NOT NULL) AS done
FROM sms_dispatch_batches
WHERE created_at >= NOW() - INTERVAL '${WINDOW_MINUTES} minutes';
"

QUERY_RESULT="
SELECT
  COUNT(*)                                                                        AS batches,
  COUNT(*) * 200                                                                  AS mensagens_estimadas,
  TO_CHAR(MIN(created_at) AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI:SS')        AS primeiro_lote,
  TO_CHAR(MAX(completed_at) AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI:SS')      AS ultimo_lote,
  ROUND(EXTRACT(EPOCH FROM (MAX(completed_at) - MIN(created_at))))               AS segundos_totais,
  ROUND(
    (COUNT(*) * 200.0) /
    NULLIF(EXTRACT(EPOCH FROM (MAX(completed_at) - MIN(created_at))), 0)
  , 1)                                                                            AS sms_por_segundo
FROM sms_dispatch_batches
WHERE created_at >= NOW() - INTERVAL '${WINDOW_MINUTES} minutes'
  AND completed_at IS NOT NULL;
"

psql_q() { psql "$DATABASE_URL" -t -A -c "$1" 2>/dev/null; }

echo "Aguardando lotes de despacho (janela: últimos ${WINDOW_MINUTES} min)..."
echo ""

START_TS=$(date +%s)

while true; do
  ROW=$(psql_q "$QUERY_STATUS" | tr '|' '\t')
  TOTAL=$(echo "$ROW" | awk '{print $1}')
  OPEN=$(echo  "$ROW" | awk '{print $2}')
  DONE=$(echo  "$ROW" | awk '{print $3}')

  if [[ "$TOTAL" -eq 0 ]]; then
    printf "\r[%s] Nenhum lote encontrado ainda...        " "$(date +%H:%M:%S)"
    sleep "$POLL_INTERVAL"
    continue
  fi

  ELAPSED=$(( $(date +%s) - START_TS ))
  printf "\r[%s] %d lotes — %d concluídos, %d abertos (monitorando há %ds)   " \
    "$(date +%H:%M:%S)" "$TOTAL" "$DONE" "$OPEN" "$ELAPSED"

  if [[ "$OPEN" -eq 0 && "$DONE" -gt 0 ]]; then
    echo ""
    echo ""
    echo "=== Despacho concluído ==="
    psql "$DATABASE_URL" -c "$QUERY_RESULT"
    break
  fi

  sleep "$POLL_INTERVAL"
done
