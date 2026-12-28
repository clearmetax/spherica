# Spherica: portable engineering handoff
Read this file first, then docs/HANDOFF.md, docs/MASTER_PLAN.md, docs/CAPABILITY_MATRIX.md, docs/research/RESEARCH_PROGRAM.md, docs/protocols/AGENT_KERNEL.md and docs/DECISIONS.md. These files are the durable project context; do not require access to previous chats. The goal is one genuinely original Solana-native intelligence and economic infrastructure platform, not a collection of wrappers around third-party APIs.

## Non-negotiables
- Preserve original concepts including S-BIC raw-byte spherical neural architecture, true geodesic optimization, grouped depthwise causal convolutions, adaptive exact suffix induction, constraints, entropy mapping, real model-state visualizations, Lean, economic compiler, SPCO/SPCI, agent genome/memory/evolution, Solana enforcement and paid services.
- No stub, mock, dummy or fabricated result in a production pathway. Incomplete research and interfaces must be labeled as such, not exposed as working. Synthetic inputs may be used for explicit mathematical/unit tests, never as purported mainnet data.
- Keep user journey in mind: paste anything, analyze, inspect evidence, simulate, specify, prove, review, sign, deploy, monitor. No wallet for public reads. One cohesive website.
- Mainnet integration must use real RPC and verify the full genesis hash. Distinguish observations, simulations, inferences, mathematical proofs, and verified deployed-program properties. Never request user private keys or automatically spend/deploy.
- Check latest official specs and actual feature activation, pin versions, record primary URLs and dates. No unverified novelty or performance claims.
- Before each pass inspect current code, record baseline, choose measurable acceptance tests, implement vertical slices, run tests, record failures and blockers. Update docs/DEVELOPMENT_LOG.md, CHANGELOG.md, CAPABILITY_MATRIX.md, KNOWN_ISSUES.md and research records after each meaningful change. Update start.bat as dependencies change. Deliver full repository ZIP without secrets, private data, or installed dependencies.
- Do not remove or silently shrink roadmap. Explicitly distinguish code present, locally tested, compiled, live verified, deployed, audited, and research-only. Do not declare completion from plans or scaffold folders.

## Latest handoff v0.3
Read docs/research/SBIC_IMPLEMENTATION.md and SBIC_BENCHMARK.json; preserve the actual model and all six baselines. Do not claim general superiority from the single source-code benchmark. Continue native kernel, formal verification and real transaction corpus work.

## Latest handoff v0.4
Read docs/protocols/KERNEL_WIRE.md; native source is present but uncompiled. Do not treat client tests as validator tests. Next priority actual toolchain, validator and cross-language state equivalence tests. Preserve all previous research and roadmap; no real funds before verification.

## Latest handoff v0.7
Anything that signs goes through `public/review.js` and `lib/send.mjs`; do not add a second path. If you change the arithmetic in `programs/vault`, change `lib/vault.mjs` and `lean/Vault.lean` the same way and run `npm run test:platform` in the chain-tests container.

## Latest handoff v0.6
Squads proposals are read by `lib/squads.mjs`. It must fail closed: anything not understood goes into `problems`. After changing it, run `npm test` and `npm run test:squads`.

## Latest handoff v0.5
Read docs/CONCEPT.md, then docs/protocols/HOLD_WIRE.md. The product is Radius and Hold. If you change `leaf()` or `extensions()` in Rust, change `lib/hold.mjs` the same way and run `npm run test:chain`. Never convert slots to time by a fixed rate: mainnet slots measured 0.216 s on 2026-12-28, not 0.4 s. Use block times.
