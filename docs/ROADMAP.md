# Roadmap and release gates
1. Current preview: account/transaction RPC, token parsed fields, exact economics, byte lab, simulation. Gate: local tests pass; mainnet smoke test still required.
2. Mainnet compatibility: test provider endpoints, v1 and legacy transactions, account extensions; verify known mint and transaction against independent sources. Registry of SIMDs and feature gates, bank-aware streaming, RPC service split, Agave/Firedancer compatibility. Track Alpenglow/Votor/Rotor, P-Token, PQ signatures and new syscalls by actual activation, not assumptions.
3. Economic intelligence: protocol-specific adapters for SPL stake pool, Token-2022, wrappers, toroSOL after code/deployment audit; reserve graph, authority/fee disclosures, redemption liquidity, circular-dependency detection. Reconcile real balances against independent sources.
4. Lean and SPCO: pin Lean/mathlib, evaluate Solanalib/Aeneas/Lusterna availability and coverage, compile proof candidates, reject sorry/unapproved axioms, model integer rounding and authorization, bind proof to deployed binary. Test invalidation and counterexamples.
5. DNA/Cortex: temporal and family-split real datasets; compare n-gram, PPM, cache, transformer, Euclidean and spherical models; report bits/byte, calibration, latency, memory, false positives and proof assistance. Train actual model before labeling neural output.
6. Forge/Vault: audited reusable Solana Rust programs, reserve deposits/redemption, fee harvest/burn, revenue allocation, configurable quote asset, staking and recursive wrappers; test initialization, donations, fees, overflow and insolvency. Local validator/devnet first; explicit authorization and audit before mainnet deployment.
7. Intent/Exchange: Solana Kit, Jupiter, Raydium, Orca, Meteora, Sanctum; route validation, slippage, simulation, wallet review, atomic where possible, receipts. No custody.
8. Pay/Compute/SDK: x402 service payments, idempotent fulfillment, quotas, MCP, API, TypeScript/Rust/Python SDK, independent proof workers. Managed infrastructure first. Measure actual unit economics.
9. Sentinel/Atlas/Quantum: continuous dependency and proof invalidation, upgrade tracking, cryptographic migration inventory. No unsupported features enabled.
10. Expand chains, decentralize providers only with proven demand. Native token conditional on necessity, economics, and legal/security review.

## v0.3 milestone update
Initial neural training/inference/benchmark/UI completed locally; expand corpus, scale and test as specified in research/SBIC_IMPLEMENTATION.md. Native agent kernel and Lean pipeline remain critical next implementation gates. All original capabilities remain in CAPABILITY_MATRIX.md.

v0.4 progress: native kernel source and client implemented; next release gate is real SVM testing and reproducible builds, then reviewed signing and finalized evidence anchoring. All subsequent economic, commerce, agent evolution, cross-chain and S-BIC research goals remain open.

v0.5: the order of work is now the "Next" list in CONCEPT.md. The numbered gates above remain as the long-term research backlog.
