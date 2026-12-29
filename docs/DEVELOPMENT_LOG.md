# Development log / changelog
2026-12-28 v0.1: created dependency-free Node backend, responsive frontend, mainnet RPC adapter with genesis check and optional history endpoint, lab, exact economics, read-only simulation, JSON export, candidate Lean source, Windows startup/test scripts. Local unit and HTTP integration tests passed (5). Attempted real public RPC from build container; DNS resolution failed. Lean toolchain absent. No live chain result, proof compilation, browser rendering test or Windows execution test claimed. No financial deployments.

## 2026-12-28 v0.2
Baseline v0.1 ZIP plus in-progress lib/rpc.mjs, lib/solana.mjs and lib/util.mjs recovered from working tree. Integrated and corrected genesis guard; added local agent protocol experiment and browser controls. Acceptance: existing local tests preserved, journal survives store reload, detects altered event and denies transfer; 7/7 passed. External network, Lean, validator and browser visual verification not completed. Next pass: live RPC decoder validation and local-validator kernel implementation with actual policy enforcement. See handoff and research program.

## 2026-12-28 v0.3
Baseline recovered v0.2 ZIP, 7/7 tests. Implemented dependency-free S-BIC network, true geodesic SGD, grouped causal convolution, measured state visualization, worker training, checkpoint archive and verification, neural Genesis decisions, real RPC corpus collection and source corpus example. Six-way benchmark executed on core.mjs, see research JSON. 12/12 tests pass, including HTTP training/inference/agent journal. Mainnet attempt failed EAI_AGAIN. No Lean/Rust/Solana CLI or deployment verification.

## v0.4 — 2026-12-28
Baseline 12/12 Node tests. Added native Rust kernel source, binary wire codec, PDA derivation, unsigned legacy transaction preparation, finalized account inspection, local reference semantics, deterministic decision replay, browser workspace and five API endpoints. Added abstract Lean policy candidate. Initial new test failed due to mistaken expected serialized size (299 vs actual 301); corrected after manually counting message fields. Final 18/18 Node tests. `node --check public/app.js` passed. Live RPC attempted: EAI_AGAIN api.mainnet.solana.com. Rust/SBF/Lean tools absent, no compilation, validator execution or deployment. No private keys or real funds used. Preserve all v0.3 model/benchmark artifacts.

## v0.5 — 2026-12-28
Baseline 18/18 Node tests. Now 25/25 Node, 20/20 on Agave 4.4.2 (host and container), ten Lean theorems checked, 565/565 transactions from one mainnet block round-tripped. Live reading of Kamino Lend matched the multisig, 5-of-10 threshold and 24 h delay published by solana-upgrade-watch.
Found and fixed on the way: program ages were wrong because slots are now about 0.216 s, so ages come from block times; Docker's default seccomp profile blocks io_uring, which the validator needs; `curl | sh` hid a failed install in the test image. Container access to mainnet for the app image was not confirmed here because this build machine intercepts TLS; the same code reached mainnet outside the container.

## Squads test, 2026-12-28
Ran on Windows 11 with Docker Desktop: 9/9 Squads checks, 20/20 chain checks, 25/25 Node tests (Node 26). Containers reached mainnet for cloning. The first run failed one check because it assumed Squads was upgradeable; a live mainnet reading shows it is permanent. That exposed the false comfort issue now in KNOWN_ISSUES.

## v0.6, 2026-12-28
33/33 Node tests, 20/20 chain checks, 12/12 Squads checks, all run through test.bat on Windows 11. start.bat run with Docker and with the Node fallback. Proposal layouts checked against live mainnet transactions, and one captured proposal is a permanent test: the message in its create instruction equals the stored account. Lab tools run in a browser. Lean files unchanged and not rerun.
Found on the way: a hold placed last inside a proposal that upgrades its own dependency would always fail, so it goes first.

## v0.7, 2026-12-28
38/38 Node tests, 20/20, 12/12 and 13/13 validator checks, 14 Lean theorems, a 300,000 case Rust test of the vault arithmetic. Browser run of every page against mainnet and practice mode.
Not done: no mainnet or devnet transaction was sent, no real browser wallet was used, and no real x402 payment was made.
Found on the way: Radius counted an all-zero upgrade key as a party, though nobody can sign with it; now treated as permanent.

## v0.7.2, 2026-12-28
42/42 Node tests, 20/20, 13/13 and 13/13 validator checks, 5/5 devnet checks with real transactions. Live votes read: Squads v4, Squads v3, Realms and Jito's own governance program.

## v0.8, 2026-12-28
47/47 Node tests, 20/20, 14/14 and 13/13 validator checks. `tests/attack.test.mjs` plays 3,000 random vault games with a thief, sends 20,000 random inputs to the decoders and attacks a public copy. Contrast, labels and heading order checked on the front page; labels and phone overflow on every Lab tool. On-chain programs unchanged since the devnet upload.

## v0.10, 2026-12-29
52/52 Node tests; validator checks 20/20, 16/16 and 14/14. The full life of a watched proposal (opened, approved, code replaced underneath, run) is tested on the validator, each reported once. Read live from three mainnet multisigs with 16 waiting proposals. Joining a team space as a real member is tested with a captured multisig, not with a real wallet.

## v0.11, 2026-12-29
58/58 Node tests; validator checks 20/20, 16/16 and 14/14. Telegram was tested against a stand-in server, not the real one. Wallet memory was tested with a stand-in that follows the Wallet Standard.

## v0.12, 2026-12-29
60/60 Node tests; validator checks 20/20, 19/19 and 14/14. The full journey (make a multisig, propose, approve, run) was done in the browser in practice mode. Plain-word steps were checked on six live mainnet proposals. No proposal was voted on or run on mainnet.
