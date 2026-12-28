# Checks every proof: docker compose --profile proofs run --rm --build proofs
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl zstd && rm -rf /var/lib/apt/lists/*
RUN curl -sSfL https://releases.lean-lang.org/lean4/v4.37.1/lean-4.37.1-linux.tar.zst -o /tmp/lean.tar.zst && tar --zstd -xf /tmp/lean.tar.zst -C /opt && rm /tmp/lean.tar.zst
ENV PATH=/opt/lean-4.37.1-linux/bin:$PATH
WORKDIR /proofs
COPY *.lean ./
# Fails on any error, and on any proof that was skipped.
CMD ["sh", "-ec", "lean --version; for f in *.lean; do echo \"== $f\"; lean $f | tee /tmp/out; if grep -q sorry /tmp/out; then echo 'A proof was skipped'; exit 1; fi; done; echo 'All proofs checked'"]
