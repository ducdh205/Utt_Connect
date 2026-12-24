#!/bin/bash
# Bộ chạy thử tách hẳn khỏi bản đang dùng: bản sao mã ở ~/uttc-thu, CSDL, Redis, MinIO và cổng riêng, dữ liệu demo mới.
#   scripts/thu-rieng.sh len              dựng lại từ mã hiện tại, seed, build, mở http://localhost:8180
#   scripts/thu-rieng.sh cap-nhat         build lại theo mã mới, giữ dữ liệu
#   scripts/thu-rieng.sh e2e [tham số]    chạy e2e của dự án (vd. e2e groups --project=mobile-375)
#   scripts/thu-rieng.sh kich-ban <tệp>   chạy một tệp Playwright nháp (viết như đang nằm trong e2e/)
#   scripts/thu-rieng.sh tat | xoa        dừng (giữ bản sao) | dừng rồi xóa hết những gì tệp này tạo ra
set -uo pipefail
SRC=$(cd "$(dirname "$0")/.." && pwd)
# Nhiều bản sao mã (git worktree) chạy cùng lúc: đặt TEN và LECH trong tệp .thu-rieng ở gốc bản sao để có thư mục, cổng, container riêng.
# Biến môi trường cùng tên thắng tệp đó, để một bản sao mã dựng được hai bộ (chia đôi e2e cho nhanh).
CHON="${TEN:-} ${LECH:-}"
TEN=uttc-thu; LECH=0
[ -f "$SRC/.thu-rieng" ] && . "$SRC/.thu-rieng"
[ "$CHON" = " " ] || read -r TEN LECH <<< "$CHON"
[[ $TEN =~ ^uttc-[a-z0-9]+$ && $LECH =~ ^[0-9]+$ ]] || { echo "TEN phải có dạng uttc-<chữ>, LECH là số."; exit 1; }
F=$HOME/$TEN; L=$F/.log
PG=$((5551 + LECH)); RD=$((6491 + LECH)); S3=$((9190 + LECH)); API=$((4100 + LECH)); WEB=$((3100 + LECH)); PROXY=$((8180 + LECH))
[ -d "$HOME/pwlibs/root/usr/lib/x86_64-linux-gnu" ] && export LD_LIBRARY_PATH=$HOME/pwlibs/root/usr/lib/x86_64-linux-gnu
mkdir -p "$L"

step() { local log=$L/$1.log; shift; "$@" > "$log" 2>&1 || { echo "Hỏng: $* (xem $log)"; tail -30 "$log"; exit 1; }; }

copy() {
  rsync -a --delete --exclude node_modules --exclude dist --exclude dist-seed --exclude '.next*' --exclude generated --exclude screenshots \
    --exclude test-results --exclude '*.tsbuildinfo' --exclude .git --exclude .env --exclude .log --exclude .lock.md5 --exclude .superpowers \
    --exclude huongdansudung "$SRC/" "$F/"
  local h; h=$(md5sum < "$F/package-lock.json")
  if [ ! -d "$F/node_modules" ] || [ "$h" != "$(cat "$F/.lock.md5" 2>/dev/null)" ]; then
    (cd "$F" && step npm npm ci) || exit 1
    echo "$h" > "$F/.lock.md5"
  fi
  sed -e "s#^API_PORT=.*#API_PORT=$API#; s#^WEB_PORT=.*#WEB_PORT=$WEB#; s#^PROXY_PORT=.*#PROXY_PORT=$PROXY#" \
    -e "s#^DATABASE_URL=.*#DATABASE_URL=postgresql://uttconnect:uttconnect_dev@localhost:$PG/uttc_thu#" \
    -e "s#^REDIS_URL=.*#REDIS_URL=redis://localhost:$RD/0#; s#^S3_ENDPOINT=.*#S3_ENDPOINT=http://localhost:$S3#" \
    -e "s#^APP_ORIGIN=.*#APP_ORIGIN=http://localhost:$PROXY#" "$SRC/.env.example" > "$F/.env"
  echo TRUST_PROXY=loopback >> "$F/.env"
}

services() {
  docker rm -f $TEN-pg $TEN-redis $TEN-minio $TEN-proxy >/dev/null 2>&1
  sed -e "s#host.docker.internal:{\$API_PORT}#127.0.0.1:$API#; s#host.docker.internal:{\$WEB_PORT}#127.0.0.1:$WEB#" \
    -e "s#^:8080#:$PROXY#; s#{\$PROXY_SUBNET}#127.0.0.1/32#" "$SRC/infra/Caddyfile" > "$L/Caddyfile"
  docker run -d --name $TEN-pg --tmpfs /var/lib/postgresql/data -p 127.0.0.1:$PG:5432 -e POSTGRES_USER=uttconnect \
    -e POSTGRES_PASSWORD=uttconnect_dev -e POSTGRES_DB=uttc_thu pgvector/pgvector:pg17 -c fsync=off -c full_page_writes=off >/dev/null &&
  docker run -d --name $TEN-redis -p 127.0.0.1:$RD:6379 redis:7 >/dev/null &&
  docker run -d --name $TEN-minio -p 127.0.0.1:$S3:9000 -e MINIO_ROOT_USER=minioadmin -e MINIO_ROOT_PASSWORD=minioadmin \
    chainguard/minio:latest server /data >/dev/null &&
  docker run -d --name $TEN-proxy --network host -v "$L/Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2.8 >/dev/null || exit 1
  # Postgres khởi động hai lần lúc tạo mới: chỉ cổng TCP mới cho biết lần thật đã xong.
  for _ in $(seq 60); do docker exec $TEN-pg pg_isready -q -h 127.0.0.1 -U uttconnect && break; sleep 0.5; done
  docker exec $TEN-pg psql -qU uttconnect -d uttc_thu -c 'CREATE EXTENSION IF NOT EXISTS vector' -c 'CREATE EXTENSION IF NOT EXISTS unaccent'
}

# Chỉ dừng tiến trình chạy từ bản sao này.
stop() {
  local port p
  for port in $API $WEB; do
    for p in $(ss -ltnpH "sport = :$port" | grep -oP 'pid=\K[0-9]+' | sort -u); do
      case "$(readlink "/proc/$p/cwd")" in "$F"/*) kill "$p" ;; *) echo "Cổng $port đang có chương trình khác dùng ($p), không đụng tới."; exit 1 ;; esac
    done
    for _ in $(seq 40); do ss -ltnH "sport = :$port" | grep -q . || break; sleep 0.25; done
  done
}

load_env() { set -a; . "$F/.env"; set +a; }

build() {
  cd "$F" && step shared npm run build -w shared
  step api-build npm run build -w backend &
  local api=$!
  NODE_ENV=production step web-build npm run build -w frontend
  wait $api || exit 1
}

open() {
  (cd "$F/backend" && setsid node dist/main.js > "$L/api.log" 2>&1 &)
  # -H 127.0.0.1 thì Next coi đích rewrite trong proxy.ts là máy khác, mở / sẽ quay vòng.
  (cd "$F/frontend" && NODE_ENV=production setsid npx next start -H localhost -p $WEB > "$L/web.log" 2>&1 &)
  local u
  for u in api/health login; do
    for _ in $(seq 90); do curl -sf -m 5 -o /dev/null "http://localhost:$PROXY/$u" && continue 2; sleep 1; done
    echo "http://localhost:$PROXY/$u chưa lên, xem $L/api.log và $L/web.log"; exit 1
  done
  echo "Đang mở: http://localhost:$PROXY"
}

pw() { cd "$F" && load_env && npx playwright test -c e2e "$@"; }

case ${1:-} in
  len) stop; copy; services; load_env; build
    (cd "$F/backend" && step migrate npx prisma migrate deploy) || exit 1
    step seed npm run seed -w backend; step seed-content npm run seed:content -w backend
    open ;;
  cap-nhat) stop; copy; load_env; build; (cd "$F/backend" && step migrate npx prisma migrate deploy) || exit 1; open ;;
  e2e) shift; rsync -a --exclude screenshots --exclude test-results "$SRC/e2e/" "$F/e2e/"; pw "$@" ;;
  kich-ban) f=$2; shift 2; cp "$f" "$F/e2e/nhap-$(basename "$f")"; pw "nhap-$(basename "$f")" --project=mobile-375 "$@" ;;
  tat) stop; docker stop $TEN-proxy $TEN-redis $TEN-minio $TEN-pg >/dev/null 2>&1; echo "Đã dừng." ;;
  xoa) stop; docker rm -f $TEN-pg $TEN-redis $TEN-minio $TEN-proxy >/dev/null 2>&1; cd / && rm -rf "$F"; echo "Đã xóa bộ chạy thử." ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
