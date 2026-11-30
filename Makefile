SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := help

COMPOSE = python3 scripts/compose.py
OPERATE = python3 scripts/operate.py
PY = $(COMPOSE) run --rm --no-deps -T backend-quality
JS = $(COMPOSE) run --rm --no-deps -T frontend-quality
PORTAL_SCRIPT_MOUNTS = -v "$(CURDIR)/scripts:/portal-scripts:ro" -v "$(CURDIR)/frontend/tools/check_ux.py:/frontend-tools/check_ux.py:ro"
SHELLCHECK = koalaman/shellcheck:v0.11.0@sha256:61862eba1fcf09a484ebcc6feea46f1782532571a34ed51fedf90dd25f925a8d
LOCK_MOUNT = -v "$(CURDIR)/frontend/package-lock.json:/metadata/package-lock.json:ro"

.PHONY: up up-observability reset down logs status migrate reset-password test e2e smoke lint typecheck build-check quality quality-images quality-architecture quality-duplicates quality-dead quality-dependencies quality-security help

up up-observability reset:
	@$(OPERATE) $@

reset-password:
	@python3 scripts/create_user.py --reset

down:
	@$(COMPOSE) --profile maintenance --profile observability down

logs:
	@$(COMPOSE) --profile observability logs --follow db redis backend frontend collector prometheus loki tempo grafana

status:
	@$(COMPOSE) --profile maintenance --profile observability ps --all

migrate:
	@$(COMPOSE) up -d --wait db
	@$(COMPOSE) run --rm --build --no-deps -T migrate

quality-images:
	@$(COMPOSE) build backend-quality frontend-quality

.PHONY: test-services
test-services: quality-images
	@$(COMPOSE) up -d --wait redis
	@$(MAKE) migrate

test: test-services
	@$(PY) pytest -q
	@$(JS) npm test

coverage:
	@$(MAKE) --keep-going test-backend-coverage test-frontend-coverage

.PHONY: coverage test-backend-coverage test-frontend-coverage
test-backend-coverage: test-services
	@$(PY) pytest -q --cov

test-frontend-coverage: quality-images
	@$(JS) npm run test:coverage

e2e:
	@./frontend/tools/e2e.sh

smoke: quality-images
	@$(COMPOSE) run --rm --no-deps -T frontend-quality node tools/smoke.ts

lint: lint-frontend quality-images
	@$(PY) sh -ec 'ruff check . && ruff format --check .'
	@$(COMPOSE) run --rm --no-deps -T $(PORTAL_SCRIPT_MOUNTS) backend-quality sh -ec \
		'ruff check --target-version py39 /portal-scripts /frontend-tools && ruff format --check --target-version py39 /portal-scripts /frontend-tools'

.PHONY: lint-frontend quality-env
lint-frontend: quality-images
	@$(JS) sh -ec './node_modules/.bin/svelte-kit sync && npm run lint && npm run format:check'

quality-env:
	@docker run --rm --network none -v "$(CURDIR)/frontend/tools:/mnt:ro" $(SHELLCHECK) e2e.sh observability-check.sh
	@python3 scripts/check_environment.py

typecheck: quality-images
	@$(PY) mypy --cache-dir /tmp/mypy src migrations tests tools
	@$(COMPOSE) run --rm --no-deps -T $(PORTAL_SCRIPT_MOUNTS) backend-quality mypy --config-file /app/pyproject.toml --cache-dir /tmp/mypy /portal-scripts /frontend-tools
	@$(JS) npm run typecheck

build-check: quality-images
	@$(PY) python -c 'from backend.main import app; assert "/customers" in app.openapi()["paths"]'
	@$(JS) sh -ec 'FRONTEND_API_URL=http://private-upstream.invalid npm run build && node tools/verify-build.ts'

quality-architecture: quality-images
	@$(PY) python tools/architecture.py test
	@$(PY) python tools/architecture.py python
	@$(JS) node tools/imports.ts | $(PY) python tools/architecture.py typescript

quality-duplicates: quality-images
	@$(COMPOSE) run --rm --no-deps -T -v "$(CURDIR)/backend/src:/source/backend:ro" frontend-quality 		npm run duplicates -- /source/backend src

quality-dead: quality-images
	@$(PY) vulture src tools/vulture_allowlist.py --min-confidence 60
	@$(JS) sh -ec './node_modules/.bin/svelte-kit sync && ./node_modules/.bin/knip --config tools/knip.json --treat-config-hints-as-errors'

quality-dependencies: quality-images
	@$(PY) uv lock --check
	@$(JS) npm ls --all --omit=optional >/dev/null
	@$(COMPOSE) run --rm --no-deps -T $(LOCK_MOUNT) backend-quality python tools/dependencies.py

quality-security: quality-images
	@$(PY) sh -ec 		'python tools/dependencies.py --requirements > /tmp/audit.txt && pip-audit --strict --no-deps --disable-pip -r /tmp/audit.txt'
	@$(JS) npm audit --audit-level=low

.PHONY: quality-source quality-performance
quality-source: quality-images typecheck
	@$(PY) python tools/check_source.py . --python
	@$(COMPOSE) run --rm --no-deps -T -v "$(CURDIR)/frontend/README.md:/frontend/README.md:ro" backend-quality python tools/check_source.py /frontend
	@$(JS) node tools/check-source.ts

quality-performance: build-check test-services
	@$(PY) python tools/check_performance.py

quality: quality-ux quality-env lint quality-source quality-performance quality-architecture quality-duplicates quality-dead quality-dependencies quality-security coverage smoke observability-check e2e quality-zoom quality-cross-browser

help:
	@printf '%s\n' 'make up                  Inicia PostgreSQL, Redis, backend y webapp.' 'make up-observability    Inicia el portal con observabilidad.' 		'make down               Detiene servicios y conserva datos.' 		'make logs / status      Consulta actividad y estado.' 		'make migrate            Aplica migraciones pendientes.' 		'./scripts/create_user.py Crea la cuenta de soporte sin solicitar datos.' 'make reset-password     Cambia la contraseña de una cuenta.' 		'make test / e2e / smoke  Ejecuta pruebas de integración, navegador y salud.' 		'make lint / typecheck    Revisa estilo y tipos.' 		'make quality            Ejecuta la puerta completa de calidad.' 		'make quality-architecture / quality-duplicates / quality-dead' 		'make quality-dependencies / quality-security' \
		'make reset              Borra los datos Docker del portal y ejecuta make up.' \
		'make quality-ui / quality-accessibility / test-responsive / test-visual' \
		'make quality-source / quality-performance' \
		'make coverage           Exige cobertura de 100 % en backend y frontend.' \
		'make observability-check Verifica alertas, señales y continuidad del portal.'

.PHONY: observability-check quality-ui quality-accessibility test-responsive test-visual
observability-check: quality-images
	@./frontend/tools/observability-check.sh

quality-ui:
	@E2E_MODE=ui ./frontend/tools/e2e.sh

quality-accessibility:
	@E2E_MODE=accessibility ./frontend/tools/e2e.sh

test-responsive:
	@E2E_MODE=responsive ./frontend/tools/e2e.sh

test-visual:
	@E2E_MODE=visual ./frontend/tools/e2e.sh


.PHONY: quality-ux quality-responsive quality-observability quality-cross-browser quality-zoom
quality-ux:
	@python3 frontend/tools/check_ux.py

quality-responsive: test-responsive quality-zoom quality-cross-browser

quality-zoom:
	@E2E_MODE=zoom E2E_BROWSER=chromium ./frontend/tools/e2e.sh

quality-cross-browser:
	@E2E_MODE=responsive E2E_BROWSER=firefox ./frontend/tools/e2e.sh
	@E2E_MODE=responsive E2E_BROWSER=webkit ./frontend/tools/e2e.sh

quality-observability: observability-check
