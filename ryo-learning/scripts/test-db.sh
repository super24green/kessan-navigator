#!/usr/bin/env bash
# マイグレーション・RLS をローカル PostgreSQL で検証する。
# 必要: PostgreSQL 15 以上（initdb / pg_ctl が PATH または /usr/lib/postgresql/*/bin にあること）
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"
DATA="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
RUNAS=""
if [ "$(id -u)" = "0" ]; then
  chown -R postgres "$DATA" 2>/dev/null || { useradd -m postgres; chown -R postgres "$DATA"; }
  RUNAS="runuser -u postgres --"
fi
$RUNAS initdb -D "$DATA" -U postgres -A trust >/dev/null
$RUNAS pg_ctl -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=127.0.0.1" -l "$DATA/log" -w start >/dev/null
trap '$RUNAS pg_ctl -D "$DATA" -m fast stop >/dev/null; rm -rf "$DATA"' EXIT
export DATABASE_URL="postgres://postgres@127.0.0.1:$PORT/postgres"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/db/supabase-stub.sql
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
npx tsx scripts/generate-seed-sql.ts > /dev/null
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/seed.sql
npx vitest run --config vitest.db.config.mts
