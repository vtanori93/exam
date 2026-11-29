#!/bin/sh
set -eu

python3 scripts/compose.py --profile observability run --rm --no-deps --entrypoint /bin/promtool   -v "$PWD/infrastructure/observability:/checks:ro" -w /checks prometheus   test rules alerts.test.yaml
verify() {
  python3 scripts/compose.py --profile observability run --rm --no-deps -T     frontend-quality node tools/observability.ts "$@"
}
verify
restore() {
  python3 scripts/compose.py --profile observability start collector
}
trap restore EXIT
python3 scripts/compose.py --profile observability stop collector
verify degraded
restore
trap - EXIT
