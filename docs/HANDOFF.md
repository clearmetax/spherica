# Handoff — 2026-12-28, v0.8.0
## Start here (supersedes older status below)
Read `CONCEPT.md` first. The product is now Radius and Hold; the earlier workspaces live at `/lab`.
- **Working on live mainnet:** `/api/radius` (transactions, votes, programs, tokens, Squads multisigs, vaults and proposals), `/api/holder`, `/api/recheck`, `/api/watch`, and transaction decoding for legacy, v0 and v1.
- **Compiled and validator tested:** `programs/hold`, `programs/agent-kernel` and `programs/vault`: 20 checks in `chain-tests/run.mjs`, 19 in `squads.mjs`, 14 in `platform.mjs`, on Agave 4.4.2. Rebuilding on a second machine gave byte-identical Hold and kernel files.
- **Lean checked:** all fourteen theorems in `lean/`. Repeat with `docker compose --profile proofs run --rm --build proofs`. They are models, not proofs about the compiled programs.
- **On devnet:** all three programs, addresses in KNOWN_ISSUES.
- **Not done:** nothing is audited or on mainnet. See KNOWN_ISSUES for the current gaps.
- **Next:** the list at the end of `CONCEPT.md`.

Code map additions: `lib/act.mjs` voting, running and proposing, `lib/describe.mjs` steps in plain words, `lib/governance.mjs` Squads v3 and DAO votes, `lib/build.mjs` unsigned transactions, `lib/vault.mjs`, `lib/backing.mjs`, `lib/jupiter.mjs`, `lib/send.mjs` the last check before sending, `lib/passport.mjs`, `lib/atlas.mjs`, `lib/stream.mjs`, `lib/pay.mjs`, `public/wallet.js`, `public/review.js` the one sign-and-send path, `lib/squads.mjs` proposals and account access, `lib/watch.mjs` alerts, `sdk/mcp.mjs` tools for AI agents, `lib/tx.mjs` transaction codec, `lib/hold.mjs` seal (must match the Rust byte for byte), `lib/radius.mjs` the reading, `sdk/index.mjs`, `scripts/radius-study.mjs`, `public/` the new front page with `lab.*` holding the old one.

# Earlier handoff, v0.3.0
## Product
Spherica is a single website, protocol and developer platform for discovering, understanding, simulating, proving, creating, executing and monitoring digital economic systems. Flagship: Spherica Genesis, an agent with persistent on-chain identity, policy-controlled treasury, committed memory and genome, versioned model, evidence-bound decisions, paid computation and controlled evolution. The on-chain agent kernel will enforce state transitions; off-chain workers perform model inference, Lean proof generation and indexing. Solana programs are invoked by transactions; they do not autonomously wake up. Agent portability requires independent artifact availability and replacement workers.

## Run now
Extract ZIP, install Node.js 22+, double-click start.bat or run `npm start`. Open http://127.0.0.1:8787. Run `npm test`. Configure SOLANA_RPC_URL, SOLANA_HISTORY_RPC_URL, SOLANA_EXECUTION_RPC_URL in the shell if needed. No secrets required for local features. Current local journal is stored in data/agents (or SPHERICA_DATA_DIR). Do not upload runtime data with handoff ZIP. Single process, local trusted user only.

## Code map
- server.mjs: local HTTP routes and static web UI
- core.mjs: original byte histogram, unigram/suffix cache and exact economic arithmetic
- lib/rpc.mjs: exact JSON integer handling and mainnet genesis guard, separate account/history/execution endpoints
- lib/solana.mjs: raw account decoder, partial Token-2022 TLV, upgradeable loader, token concentration, portfolios, declared reserve observations, history, feature account reads, capture and simulation
- lib/agent.mjs: local genome, permitted binary/economic tasks, persistent hash-linked journal and read-time integrity validation
- public/: one site with original workspaces plus local agents and advanced chain intelligence
- lean/Economics.lean: candidate theorem source; NOT compiled here
- tests/: unit and local integration tests

## What to do next
1. Test real mainnet with dedicated endpoints, record slot and exact genesis; verify decoders against raw bytes and official version-pinned layouts; correct any mismatches. Require multi-account snapshot consistency where appropriate.
2. Build original agent kernel on local validator/devnet with explicit signer checks, per-agent PDA, policy state, monotonic sequence, previous root, bounded expenditure and pause. No arbitrary CPI in first release. Prove modeled transitions and differential-test against SVM. No mainnet deployment without approval, funded account and review.
3. Add deterministic receipt encoding and replay tools, content-addressed artifacts and remote availability. Bind on-chain commitments to exact artifacts; a hash is not proof of computation.
4. Train and benchmark actual S-BIC against strong baselines on real captured data with chronological and family-separated splits. Integrate genuine state visualization only after measured inference exists.
5. Follow capability matrix for rest of product; implement vertically with UI/API/network/tests/docs. Do not build empty service directories as false progress.

## v0.3 additions
Read research/SBIC_IMPLEMENTATION.md and research/SBIC_BENCHMARK.json. S-BIC research workspace now trains actual CPU neural models through a worker, benchmarks six variants, persists checkpoints and displays measured inference. Use Load project source example, train, then enter hex such as 616263 and run inference. New agents can execute neural tasks with optional modelHash; old genomes are intentionally not migrated. Model files live in data/models (SPHERICA_MODEL_DIR override). Capture real finalized transaction signatures through the new corpus route; live integration is unverified. `npm run benchmark` reruns the non-blockchain source experiment. Do not conflate results with actual transaction performance. Next priority: native agent kernel with verified state transitions, then transaction-family corpus and factorial ablations; preserve all other roadmap items.

## Latest v0.4 continuation (supersedes older status)
Read protocols/KERNEL_WIRE.md and actual native source first. Next concrete gate: install Rust/SBF toolchain, compile and run real validator tests, cross-check PDA against SDK and compare native state bytes to reference transitions. Implement user-reviewed signing and finalized receipt verification only after verified build. Compile Lean candidate, extend to integer/byte semantics. Preserve S-BIC research and all outstanding capabilities. 18 Node tests passed; no live RPC or native/Lean compile. No deployment or funds. See v0.4 development log.

## v0.9 status
`lib/accounts.mjs` holds sign-in, plans and payments. 50 Node tests and 14 platform checks pass. The GitHub workflow passes. Left: deploy, a real USDC payment and a real wallet.
