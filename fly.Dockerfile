# Like Dockerfile, for hosts whose storage belongs to root when it is first attached.
# Starts as root only to hand over /data, then runs Spherica as an ordinary user.
FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 SPHERICA_DATA_DIR=/data/agents SPHERICA_MODEL_DIR=/data/models SPHERICA_WATCH_DIR=/data/watch SPHERICA_ACCOUNTS_DIR=/data/accounts SPHERICA_IDENTITY_FILE=/data/identity.pem
RUN apk add --no-cache su-exec
WORKDIR /app
COPY package.json core.mjs server.mjs ./
COPY lib ./lib
COPY public ./public
EXPOSE 8787
CMD ["sh", "-c", "mkdir -p /data && chown -R node:node /data && exec su-exec node node server.mjs"]
