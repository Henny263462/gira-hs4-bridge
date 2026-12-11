ARG BUILD_FROM=node:22-alpine
FROM ${BUILD_FROM}

ENV NODE_ENV=production \
    GIRA_HS_OPTIONS=/data/options.json \
    GIRA_HS_DATA_DIR=/data/bridge

WORKDIR /app
COPY app/ /app/

EXPOSE 8787
CMD ["node", "/app/addon.mjs"]
