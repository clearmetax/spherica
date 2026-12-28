# Security and trust
Local research preview only. Public addresses and public bytes only; never paste private keys, seed phrases or sensitive signed transactions. RPC responses are provider observations, not trustless verification. Genesis hash check detects accidental wrong-network configuration, not a malicious RPC. Finalized commitment does not make an RPC trustworthy. Simulation replaces blockhash and skips signature verification; no broadcast. JSON export is unsigned. No automatic risk classification or owner attribution.

Before public hosting: authentication where needed, quotas/rate limits, CSRF/origin controls, reverse proxy/TLS, safe logs, secret management, isolation of untrusted proof jobs, dependency pinning, monitoring, abuse controls, independent review. Before financial deployment: audits, formal scope and assumptions, reproducible builds, program hash binding, key management, governance and incident response. No unreviewed AI-generated contracts.

## v0.3
Bound training corpus, epochs, worker concurrency, timeout and inference size. Verify checkpoint hash and reject cross-origin browser POST requests. Local trusted user only; no authentication, on-chain policy enforcement, signed checkpoint manifests or remote artifact availability.

## Hosting it for others (v0.8)
Never expose a normal copy to the internet: it has no login, so visitors could change your watches and agents. Set `SPHERICA_PUBLIC=1`, list your domain in `SPHERICA_ALLOWED_HOSTS`, and set `SPHERICA_TRUST_PROXY=1` only when a proxy you control sits in front. Use your own RPC address. A passport proves which copy of Spherica made a reading and that it was not edited, not that the reading was right.
