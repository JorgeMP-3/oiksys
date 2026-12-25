# Use the release from tools/versions.toml on a pinned Debian base. Build on amd64.
FROM python:3.12.10-alpine@sha256:4bbf5ef9ce4b273299d394de268ad6018e10a9375d7efc7c2ce9501a6eb6b86c AS node
ADD --checksum=sha256:e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz /node.tar.xz
RUN mkdir /release && tar -xJf /node.tar.xz -C /release --strip-components=1

FROM node@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d AS base
COPY --from=node /release/ /usr/local/
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack pnpm install --frozen-lockfile --prod --ignore-scripts

FROM base
COPY --from=deps /app/node_modules node_modules
COPY package.json LICENSE THIRD_PARTY_NOTICES.md ./
COPY deploy/server/postgres-LICENSE.txt ./licenses/
RUN cp /usr/local/LICENSE licenses/node-LICENSE.txt && \
    test -s node_modules/postgres/package.json && grep -q '"license": "Unlicense"' node_modules/postgres/package.json
COPY src src
COPY public public
COPY content content
COPY modulos/equipo/web modulos/equipo/web
# The shared catalogue lands independently of the installer. Keep the rest of the kit out of the image.
RUN --mount=type=bind,source=devkit,target=/kit,readonly \
    if [ -d /kit/modules ]; then mkdir -p devkit && cp -R /kit/modules /kit/LICENSE devkit/; fi
COPY deploy/server/bootstrap.mjs .
COPY deploy/server/build-site.mjs deploy/server/
COPY deploy/server/iam/es.json .
ENV OIKSYS_INSTALLATION_DIR=/site
USER node
CMD ["node", "src/server.mjs"]
