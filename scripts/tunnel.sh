#!/usr/bin/env bash
# Mở tunnel HTTPS công khai vào proxy :8080 (cần NGROK_AUTHTOKEN, NGROK_DOMAIN trong .env).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
: "${NGROK_AUTHTOKEN:?Chưa đặt NGROK_AUTHTOKEN trong .env}"
: "${NGROK_DOMAIN:?Chưa đặt NGROK_DOMAIN trong .env}"
exec ngrok http "${PROXY_PORT:-8080}" --authtoken "$NGROK_AUTHTOKEN" --url "$NGROK_DOMAIN"
