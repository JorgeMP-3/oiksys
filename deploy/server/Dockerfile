# Use the release from tools/versions.toml on a pinned Debian base. Build on amd64.
FROM python:3.12.16-alpine@sha256:c5ba3deef00c7758561a0f03c26f44f10589263d40e732b8748e0d1f38f6dd89 AS node
ADD --checksum=sha256:e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz /node.tar.xz
RUN mkdir /release && tar -xJf /node.tar.xz -C /release --strip-components=1

FROM node@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
COPY --from=node /release/ /usr/local/
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack pnpm install --frozen-lockfile --prod --ignore-scripts

# Compile once, before the image reaches any company. Keep the build tools out of the portal.
FROM deps AS checks
RUN corepack pnpm install --frozen-lockfile --ignore-scripts && cp -RL node_modules/typescript /typescript
COPY LICENSE ./
COPY src/claude src/claude
RUN node src/claude/build.mjs

FROM base AS portal
COPY --from=deps /app/node_modules node_modules
COPY package.json LICENSE THIRD_PARTY_NOTICES.md ./
COPY deploy/server/postgres-LICENSE.txt ./licenses/
RUN cp /usr/local/LICENSE licenses/node-LICENSE.txt && \
    test -s node_modules/postgres/package.json && grep -q '"license": "Unlicense"' node_modules/postgres/package.json
COPY src src
COPY --from=checks /app/src/claude/dist src/claude/dist
COPY public public
COPY content content
COPY devkit/modules devkit/modules
COPY devkit/simulator/own.mjs devkit/simulator/ads.mjs devkit/simulator/data.mjs devkit/simulator/es.mjs devkit/simulator/
COPY devkit/LICENSE devkit/
COPY deploy/server/bootstrap.mjs .
COPY deploy/server/build-site.mjs deploy/server/application.mjs deploy/server/company.mjs deploy/server/fill.mjs deploy/server/diagnose.mjs deploy/server/ending.mjs deploy/server/
COPY deploy/server/way-out deploy/server/way-out
COPY deploy/server/mail-out deploy/server/mail-out
COPY deploy/server/mcp-out deploy/server/mcp-out
COPY deploy/server/telegram-out deploy/server/telegram-out
COPY deploy/server/iam/es.json .
ENV OIKSYS_INSTALLATION_DIR=/site
USER node
CMD ["node", "src/server.mjs"]

# Only the collector needs the kit's parser.
FROM portal AS tools
COPY --from=checks /typescript node_modules/typescript
COPY deploy/herramientas deploy/herramientas
COPY devkit/installation.mjs devkit/installation.json devkit/default-roles.json devkit/
COPY devkit/bin/es.mjs devkit/bin/prepare.mjs devkit/bin/pack.mjs devkit/bin/
COPY devkit/client/generate.mjs devkit/client/
COPY devkit/templates/light-tool/oiksys-modulo.json devkit/templates/light-tool/
COPY devkit/check devkit/check
COPY devkit/frame/es.js devkit/frame/
COPY devkit/catalogue devkit/catalogue

# The only dependencies ever installed for a rebuild come from this release of the kit.
FROM base AS kit-deps
COPY devkit/templates/light-tool/package.json devkit/templates/light-tool/pnpm-lock.yaml devkit/templates/light-tool/pnpm-workspace.yaml ./
RUN corepack pnpm install --frozen-lockfile --ignore-scripts

# Only the fixed kit, prepared once. No repository or caller files enter this template.
FROM kit-deps AS draft-kit
COPY devkit/catalogue devkit/catalogue
COPY devkit/base devkit/base
COPY devkit/bin/es.mjs devkit/bin/prepare.mjs devkit/bin/
COPY devkit/installation.mjs devkit/installation.json devkit/default-roles.json devkit/
COPY devkit/modules devkit/modules
COPY devkit/client devkit/client
COPY devkit/ui devkit/ui
COPY devkit/server devkit/server
COPY devkit/templates/light-tool/index.html devkit/templates/light-tool/oiksys-modulo.json devkit/templates/light-tool/tsconfig.json devkit/templates/light-tool/package.json draft/
COPY devkit/templates/light-tool/src/main.tsx devkit/templates/light-tool/src/index.css draft/src/
COPY deploy/rebuild/draft draft/src
RUN node --input-type=module -e 'import { prepare } from "./devkit/bin/prepare.mjs"; prepare("draft")' && \
    echo '@page { size: A4 portrait; margin: 10mm; } @media print { html, body, .ox-app, .ox-main { background: none; min-height: 0; } }' >> draft/src/index.css

FROM base AS rebuilder
COPY --from=draft-kit /app/draft draft
COPY --from=kit-deps /app/node_modules node_modules
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY devkit/LICENSE devkit/
COPY devkit/base/vite.mjs devkit/base/es.mjs kit/
COPY devkit/ui/vite.mjs kit/ui/
COPY deploy/herramientas/socket.mjs deploy/herramientas/page-digest.mjs deploy/herramientas/
COPY deploy/rebuild deploy/rebuild
USER 0:1000
CMD ["node", "deploy/rebuild/server.mjs"]

FROM portal
