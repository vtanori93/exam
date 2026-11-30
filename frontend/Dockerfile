FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS dependencies
WORKDIR /app
ENV NODE_OPTIONS=--throw-deprecation
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts && chown node:node /app /app/node_modules

FROM dependencies AS quality
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
RUN ./node_modules/.bin/playwright install --with-deps --only-shell chromium
COPY --chown=node:node . .
USER node

FROM dependencies AS browser
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
RUN ./node_modules/.bin/playwright install --with-deps chromium firefox webkit
COPY --chown=node:node . .
USER node

FROM dependencies AS build
COPY --chown=node:node . .
USER node
RUN npm run build

FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /app/build ./build
COPY server.ts telemetry-node.ts node-configuration.ts ./
COPY src/error.html ./src/error.html
COPY src/configuration.ts ./src/configuration.ts
COPY src/lib/shared/api-error.ts ./src/lib/shared/api-error.ts
COPY tools/runtime-status.ts ./tools/runtime-status.ts
USER node
EXPOSE 3000
CMD ["node", "server.ts"]
