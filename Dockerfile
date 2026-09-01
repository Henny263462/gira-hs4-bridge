# syntax=docker/dockerfile:1

FROM ghcr.io/voidzero-dev/vite-plus:latest AS build
WORKDIR /app
COPY --chown=vp:vp package.json pnpm-lock.yaml pnpm-workspace.yaml .node-version* ./
COPY --chown=vp:vp apps ./apps
COPY --chown=vp:vp packages ./packages
COPY --chown=vp:vp fixtures ./fixtures
COPY --chown=vp:vp scripts ./scripts
COPY --chown=vp:vp tsconfig.base.json tsconfig.json vite.config.ts ./
RUN vp install --frozen-lockfile
COPY --chown=vp:vp . .
RUN vp run -r pack && vp run --filter ./apps/web build
RUN cp "$(vp env which node | head -1)" /tmp/node

FROM debian:bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV GIRA_HS_WEB_DIR=/app/apps/web/build
ENV GIRA_HS_BIND=127.0.0.1
ENV GIRA_HS_HTTP_PORT=8787
ENV GIRA_HS_DATA_DIR=/data
COPY --from=build /tmp/node /usr/local/bin/node
COPY --from=build /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/web/build ./apps/web/build
COPY --from=build /app/apps/web/package.json ./apps/web/package.json
RUN mkdir -p /data && chown nobody:nogroup /data
VOLUME ["/data"]
USER nobody
EXPOSE 8787
CMD ["node", "apps/server/dist/index.mjs"]
