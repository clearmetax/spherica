# Runs the compiled programs on a local validator. Nothing touches mainnet except read-only account clones.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl bzip2 && rm -rf /var/lib/apt/lists/*
RUN curl -sSfL https://release.anza.xyz/v4.4.2/install -o /tmp/install.sh && sh /tmp/install.sh && rm /tmp/install.sh
ENV PATH=/root/.local/share/solana/install/active_release/bin:$PATH
RUN solana-test-validator --version
WORKDIR /app
COPY core.mjs server.mjs package.json ./
COPY lib ./lib
COPY artifacts ./artifacts
COPY chain-tests ./chain-tests
CMD ["node", "chain-tests/run.mjs"]
