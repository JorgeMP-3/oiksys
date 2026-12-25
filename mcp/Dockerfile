# Built from the root of the repository (mcp/build.sh): the pages use the UI kit of devkit/ui, the shell's styles and the
# portal's fonts.
FROM node@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d AS web
WORKDIR /build/mcp/web
COPY mcp/web/package.json mcp/web/pnpm-lock.yaml mcp/web/pnpm-workspace.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile --ignore-scripts
COPY devkit/ui /build/devkit/ui
COPY public/_shell/v1/shell.css /build/public/_shell/v1/shell.css
COPY public/_frame/v1/fonts /build/public/_frame/v1/fonts
COPY mcp/web/ ./
RUN pnpm run build

FROM python:3.12.10-alpine@sha256:4bbf5ef9ce4b273299d394de268ad6018e10a9375d7efc7c2ce9501a6eb6b86c AS service
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OIKSYS_INSTALLATION_DIR=/service/installation
WORKDIR /service
COPY mcp/requirements.lock ./requirements.lock
RUN pip install --no-cache-dir --require-hashes -r requirements.lock && addgroup -g 10001 mcp && adduser -D -u 10001 -G mcp mcp && mkdir /state && chown mcp:mcp /state
COPY mcp/plane_mcp ./plane_mcp
COPY --from=web /build/mcp/web/dist ./plane_mcp/connect_web
COPY --from=web /build/mcp/web/dist-widgets ./plane_mcp/widgets
COPY mcp/THIRD_PARTY_NOTICES.md ./THIRD_PARTY_NOTICES.md
# The invented company. A real installation mounts its own directory here.
COPY deploy/example/site.json ./installation/site.json
USER mcp
VOLUME /state
EXPOSE 8000
CMD ["uvicorn", "plane_mcp.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--no-access-log"]
