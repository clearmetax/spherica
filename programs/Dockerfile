# Rebuilds every on-chain program: docker compose --profile build run --rm --build build
FROM rust:1.95-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl bzip2 && rm -rf /var/lib/apt/lists/*
RUN curl -sSfL https://release.anza.xyz/v4.4.2/install -o /tmp/install.sh && sh /tmp/install.sh && rm /tmp/install.sh
ENV PATH=/root/.local/share/solana/install/active_release/bin:$PATH
WORKDIR /src
CMD ["sh", "-ec", "for p in agent-kernel hold vault; do rm -rf /tmp/$p; cp -r /src/$p /tmp/$p; rm -rf /tmp/$p/target; (cd /tmp/$p && cargo build-sbf); cp /tmp/$p/target/deploy/*.so /artifacts/; done; cd /artifacts && sha256sum *.so > SHA256SUMS && cat SHA256SUMS && ls -l *.so"]
