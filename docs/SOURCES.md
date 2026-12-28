# Primary references reviewed during implementation
- https://solana.com/developers/docs/rpc/http/getaccountinfo
- https://solana.com/developers/docs/rpc/http/gettransaction (v1 max supported version)
- https://solana.com/developers/docs/rpc/http/simulatetransaction
- https://solana.com/developers/docs/rpc/http
- https://solana.com/developers/docs/tokens/extensions
- https://solana.com/developers/docs/tokens/extensions/transfer-fees
- https://solana.com/upgrades
- https://solana.com/upgrades/rpc-v2-0-and-agave-rpc-removal (localized page also indexed; track actual provider support)

Earlier conversation references requiring further verification: toroSOL and related wrapper deployments, S-BIC original full specification, Solanalib, Lean client, Lusterna, Aeneas, x402 and agent integrations. No claim of full third-party audit.

## v0.3 research check
https://arxiv.org/abs/2410.01131 ; https://arxiv.org/abs/2412.09871 ; https://solana.com/developers/docs/rpc/http/gettransaction (checked 2026-12-28). See research/SBIC_IMPLEMENTATION.md.

2026-12-28 native kernel references: https://solana.com/developers/docs/core/pda/pda-derivation ; https://solana.com/developers/docs/programs/rust/program-structure ; https://solana.com/developers/docs/core/cpi/cpi-with-pda ; https://solana.com/developers/docs/programs/rust ; https://edge.docs.solanalabs.com/clusters/available (full genesis). Reviewed for PDA ownership, signed CPI and build workflow. No claim of newest SDK compatibility.

## v0.5 (read 2026-12-28)
- Upgrade census: https://vaultlint.com/reports/solana-program-upgradeability-2026-q3/
- Single-program resolver: https://github.com/simonvellin/solana-upgrade-watch
- Assertions: https://github.com/jac0xb/lighthouse and loaded size https://dev.to/sankettt/your-wallet-can-rewrite-your-solana-transaction-before-it-signs-it-1b6d
- Durable nonce plus upgrade attack: https://dev.to/ohmygod/anatomy-of-a-solana-wallet-drainer-owner-reassignment-durable-nonces-and-blinks-phishing-50a8
- Drift: https://blocksec.com/blog/drift-protocol-incident-multisig-governance-compromise-via-durable-nonce-exploitation
- x402 volume: https://minia2a.uk/blog/most-used-agent-api-two-cents (secondary report of a BeInCrypto study)
- Transaction v1: https://github.com/solana-foundation/solana-improvement-documents/blob/main/proposals/0385-transaction-v1.md
- Loader rules: https://solana.com/docs/core/programs/program-deployment
- Lusterna: https://www.certora.com/blog/lusterna-solana-formal-verification-lean
- Grants: https://www.solanateams.com/blog/solana-grants-december-2026-open-paused-colosseum-jobs

## Read 2026-12-28, later
- Squads v4 audit by Neodyme: https://neodyme.io/reports/Squads-Multisig-v4.pdf . M2: approved vault transactions stay executable after a rule change, by design; config changes do not. L1: lookup tables can grow after approval. L2: programs a proposal calls can be upgraded before it runs.
- ReleaseGate: https://github.com/steven3002/ReleaseGate
- Loader source: https://github.com/anza-xyz/agave/blob/master/programs/bpf_loader/src/lib.rs
