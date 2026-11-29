FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS swagger
WORKDIR /swagger
COPY --from=frontend_source package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir assets && \
    cp node_modules/swagger-ui-dist/swagger-ui-bundle.js node_modules/swagger-ui-dist/swagger-ui.css \
       node_modules/swagger-ui-dist/favicon-32x32.png assets/
COPY --from=frontend_source src/lib/shared/presentation/fonts.css assets/
COPY --from=frontend_source src/lib/shared/presentation/fonts assets/fonts
COPY swagger-theme.css assets/

FROM python:3.14-slim@sha256:22eafb370920ad8b429e0aec3fff433e0669968519f5d60469d83729c138b28b AS base
WORKDIR /app
ENV UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH" PYTHONPATH=/app/src PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN pip install --no-cache-dir uv==0.13.10 && useradd --create-home app
COPY pyproject.toml uv.lock ./

FROM base AS quality
RUN uv sync --locked
COPY --chown=app:app . .
RUN chown app:app /app
USER app

FROM base AS runtime
RUN uv sync --locked --no-dev
COPY --from=swagger /swagger/assets /app/swagger
COPY alembic.ini ./
COPY migrations migrations
COPY src src
USER app
EXPOSE 8000
CMD ["python", "-m", "backend.serve"]
