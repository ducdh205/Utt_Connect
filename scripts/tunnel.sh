#!/usr/bin/env bash
# Mở tunnel HTTPS công khai vào proxy Caddy (:PROXY_PORT, mặc định 8080).
#  - Có NGROK_AUTHTOKEN và NGROK_DOMAIN (trong .env hoặc môi trường): dùng ngrok với tên miền tĩnh (link cố định).
#  - Không có: dùng cloudflared quick tunnel (không cần tài khoản, mỗi lần chạy ra một link khác).
#  - Thiếu cả hai công cụ: in lệnh cài đặt.
# Script không tạo tài khoản và không đổi cấu hình nào. Link này công khai: ai có link và mã truy cập đều vào được.
set -euo pipefail
cd "$(dirname "$0")/.."

# Biến đã đặt sẵn trong môi trường được ưu tiên hơn .env.
if [ -f .env ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      NGROK_AUTHTOKEN=*|NGROK_DOMAIN=*|PROXY_PORT=*|DEMO_PASSCODE=*|DEMO_STAFF_PASSCODE=*)
        key="${line%%=*}"; val="${line#*=}"; val="${val%\"}"; val="${val#\"}"; val="${val%\'}"; val="${val#\'}"
        [ -z "${!key:-}" ] && export "$key=$val"
        ;;
    esac
  done < .env
fi

PROXY_PORT="${PROXY_PORT:-8080}"
NGROK_AUTHTOKEN="${NGROK_AUTHTOKEN:-}"
NGROK_DOMAIN="${NGROK_DOMAIN:-}"
NGROK_DOMAIN="${NGROK_DOMAIN#https://}"; NGROK_DOMAIN="${NGROK_DOMAIN#http://}"; NGROK_DOMAIN="${NGROK_DOMAIN%/}"

# Link công khai: không mở khi mã truy cập demo còn là giá trị mẫu (ai đọc README cũng biết) hoặc ngắn hơn 8 ký tự.
# API cũng tự khóa đăng nhập demo trong trường hợp này khi APP_ORIGIN là https.
weak=""
for key in DEMO_PASSCODE DEMO_STAFF_PASSCODE; do
  val="${!key:-}"
  if [ -z "$val" ] || [ "$val" = "demo-passcode" ] || [ "$val" = "demo-staff-passcode" ] || [ "${#val}" -lt 8 ]; then
    weak="$weak $key"
  fi
done
if [ -n "$weak" ]; then
  cat >&2 <<MSG

==============================================================
 CẢNH BÁO: chưa mở tunnel.
 Mã truy cập demo vẫn là giá trị mẫu, để trống hoặc ngắn hơn 8 ký tự:$weak
 Ai có link cũng sẽ đăng nhập được, kể cả tài khoản quản trị.
 Đặt mã riêng của bạn trong .env (DEMO_PASSCODE, DEMO_STAFF_PASSCODE),
 khởi động lại API, rồi chạy lại: npm run tunnel
==============================================================

MSG
  exit 1
fi

remind() {
  cat <<MSG

==============================================================
 Link công khai: $1

 Việc cần làm ngay (chỉ lần đầu với link này):
   1. Đặt APP_ORIGIN=$1 trong .env
      (cookie đăng nhập, manifest và Web Push dùng giá trị này;
       có https thì cookie phiên tự có thuộc tính Secure).
   2. Khởi động lại (npm run demo: Ctrl+C rồi npm run demo:serve) rồi tự mở link
      trên điện thoại để thử đăng nhập trước khi phát cho người dùng thử.
 Giữ cửa sổ terminal WSL này mở. Nhấn Ctrl+C để đóng tunnel.
==============================================================

MSG
}

if [ -n "$NGROK_AUTHTOKEN" ] && [ -n "$NGROK_DOMAIN" ]; then
  if ! command -v ngrok >/dev/null 2>&1; then
    echo "Chưa cài ngrok. Cài bằng một trong các cách:" >&2
    echo "  snap install ngrok          (hoặc xem https://ngrok.com/download)" >&2
    exit 1
  fi
  remind "https://$NGROK_DOMAIN"
  exec ngrok http --authtoken "$NGROK_AUTHTOKEN" --domain="$NGROK_DOMAIN" "$PROXY_PORT"
fi

if command -v cloudflared >/dev/null 2>&1; then
  echo "Chưa đặt NGROK_AUTHTOKEN và NGROK_DOMAIN: dùng cloudflared quick tunnel (link thay đổi mỗi lần chạy)."
  log="$(mktemp)"
  cloudflared tunnel --url "http://localhost:$PROXY_PORT" >"$log" 2>&1 &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true; rm -f "$log"' EXIT INT TERM
  url=""
  for _ in $(seq 1 60); do
    url="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$log" | head -n 1 || true)"
    [ -n "$url" ] && break
    kill -0 "$pid" 2>/dev/null || { cat "$log" >&2; echo "cloudflared đã dừng." >&2; exit 1; }
    sleep 1
  done
  if [ -z "$url" ]; then cat "$log" >&2; echo "Không lấy được link từ cloudflared sau 60 giây." >&2; exit 1; fi
  remind "$url"
  wait "$pid"
  exit $?
fi

cat >&2 <<'MSG'
Chưa có công cụ tunnel nào. Cài một trong hai:

  cloudflared (không cần tài khoản, link đổi mỗi lần chạy):
    curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o ~/cloudflared \
      && chmod +x ~/cloudflared && sudo mv ~/cloudflared /usr/local/bin/cloudflared

  ngrok (link cố định, cần tài khoản miễn phí): xem https://ngrok.com/download
    rồi đặt NGROK_AUTHTOKEN và NGROK_DOMAIN trong .env.
MSG
exit 1
