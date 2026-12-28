FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 SPHERICA_DATA_DIR=/data/agents SPHERICA_MODEL_DIR=/data/models SPHERICA_WATCH_DIR=/data/watch SPHERICA_ACCOUNTS_DIR=/data/accounts SPHERICA_IDENTITY_FILE=/data/identity.pem
WORKDIR /app
COPY package.json core.mjs server.mjs ./
COPY lib ./lib
COPY public ./public
COPY sdk ./sdk
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "server.mjs"]
