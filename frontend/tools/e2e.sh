#!/bin/sh
set -eu
umask 077
export PORTAL_ISOLATED=1 OBSERVABILITY_MODE=off INFRA_OTEL_ENDPOINT=""
export BACKEND_DB_HOST=db BACKEND_DB_PORT=5432 BACKEND_DB_NAME=customers BACKEND_DB_USER=customers
export BACKEND_REDIS_URL=redis://redis:6379/0 BACKEND_TEST_REDIS_URL=redis://redis:6379/1
BACKEND_DB_PASSWORD=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
BACKEND_JWT_SECRET=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
INFRA_GRAFANA_PASSWORD=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
export BACKEND_DB_PASSWORD BACKEND_JWT_SECRET INFRA_GRAFANA_PASSWORD
workspace=$(mktemp -d)
prefix=$(python3 -c 'import secrets; print(secrets.token_hex(6))')
export COMPOSE_PROJECT_NAME="customers-e2e-$prefix"
export FRONTEND_PORT=0 BACKEND_PORT=0 FRONTEND_ORIGIN=http://localhost:3000 FRONTEND_INTERNAL_PORT=3000
export BOOTSTRAP_USERNAME=synthetic-browser@example.com
export E2E_PWA_USERNAME=synthetic-pwa@example.com
export E2E_EXPIRED_TOKEN_FILE="$workspace/expired-token"
export BOOTSTRAP_PASSWORD_FILE="$workspace/password" E2E_USERNAME="$BOOTSTRAP_USERNAME"
python3 -c 'import secrets; print("synthetic-"+secrets.token_hex(24)+chr(36)+"!!")' > "$BOOTSTRAP_PASSWORD_FILE"

cleanup() {
  result=$?
  trap - EXIT
  if ! python3 scripts/compose.py down --volumes --remove-orphans; then
    result=1
  fi
  rm -rf "$workspace"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

python3 backend/tools/test_bootstrap.py start
if [ "${E2E_MODE:-all}" = "all" ]; then
  python3 scripts/create_user.py --username "$E2E_PWA_USERNAME" --password-file "$BOOTSTRAP_PASSWORD_FILE"
fi
set --
if [ "${UPDATE_VISUAL:-0}" = "1" ]; then
  set -- -v "$PWD/frontend/tests/visual-baselines:/app/tests/visual-baselines"
fi
cat "$BOOTSTRAP_PASSWORD_FILE" "$E2E_EXPIRED_TOKEN_FILE" |
  python3 scripts/compose.py run --rm --build --no-deps -T "$@" -e E2E_MODE -e E2E_BROWSER -e UPDATE_VISUAL -e E2E_PWA_USERNAME browser node tools/browser-check.ts
if [ "${E2E_MODE:-all}" != "all" ]; then exit 0; fi
python3 backend/tools/test_bootstrap.py restart
python3 scripts/compose.py run --rm --build --no-deps -T -e E2E_USERNAME frontend-quality \
  node tools/persistence.ts < "$BOOTSTRAP_PASSWORD_FILE"
python3 backend/tools/test_bootstrap.py reset
