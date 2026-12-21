#!/usr/bin/env bash
set -euo pipefail

SERIAL=""
URL="${VITO_WEBHOOK_URL:-https://vito.rasppi.cloud}"
SECRET="${VITO_WEBHOOK_SECRET:-}"
ITEM_ID="${VITO_PLUGGY_ITEM_ID:-test-item-adb}"
STREAM_SECONDS="${VITO_STREAM_SECONDS:-15}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --serial) SERIAL="$2"; shift 2 ;;
    --url) URL="${2%/}"; shift 2 ;;
    --secret) SECRET="$2"; shift 2 ;;
    --item-id) ITEM_ID="$2"; shift 2 ;;
    --seconds) STREAM_SECONDS="$2"; shift 2 ;;
    -h|--help)
      echo "Uso: $0 [--serial ID] [--url BASE_URL] [--secret SECRET] [--item-id ITEM_ID] [--seconds N]"
      exit 0
      ;;
    *)
      echo "Argumento desconhecido: $1" >&2
      exit 1
      ;;
  esac
done

ADB_CMD=(adb)
if [[ -n "$SERIAL" ]]; then
  ADB_CMD+=( -s "$SERIAL" )
fi

echo "==> Verificando dispositivos ADB..."
"${ADB_CMD[@]}" devices -l

echo "==> Verificando notificacoes (com.andrevmp.vito)..."
"${ADB_CMD[@]}" shell dumpsys notification --noredact | grep -i -C 2 "com.andrevmp.vito" | head -n 40 || echo "(sem notificacoes ativas)"

echo "==> Verificando Doze whitelist (deviceidle)..."
"${ADB_CMD[@]}" shell dumpsys deviceidle whitelist | grep -i "com.andrevmp.vito" || echo "(app NAO esta na whitelist de bateria)"

if [[ -z "$SECRET" ]]; then
  echo "Aviso: --secret nao informado; pulando disparo curl." >&2
  exit 0
fi

echo "==> Limpando logcat..."
"${ADB_CMD[@]}" logcat -c

echo "==> Disparando webhook transactions/created para ${URL}/api/v1/webhooks/pluggy..."
curl -sS -X POST "${URL}/api/v1/webhooks/pluggy?secret=${SECRET}" \
  -H "Content-Type: application/json" \
  -H "X-Pluggy-Webhook-Secret: ${SECRET}" \
  -d "{\"event\":\"transactions/created\",\"itemId\":\"${ITEM_ID}\"}"
echo ""

echo "==> Monitorando logcat por ${STREAM_SECONDS}s..."
timeout "${STREAM_SECONDS}" "${ADB_CMD[@]}" logcat -v time | grep -E "VITO_FINANCE_BG_SYNC|ReactNativeJS|FirebaseMessaging|ExpoNotifications" || true
echo "==> Concluido."
