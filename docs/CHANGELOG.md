# Changelog
## v0.2.0 — 2026-12-28
- Incorporated in-progress real RPC adapters into server and UI: raw token/Token-2022 partial decoder, program data, portfolio, concentration, history, reserve observation, feature account, capture, simulation.
- Corrected full mainnet genesis hash vs CAIP-2 prefix.
- Added persistent local agent genome, task allowlist and hash-linked journal with integrity checking, local frontend and routes.
- Added handoff, capability ledger, research sources, candidate agent kernel and decisions. Seven tests passed. No live chain validation or deployment.

## 0.3.0
Actual trainable S-BIC, worker/API/UI, model commitments, six-way held-out benchmark, measured learned projection, agent neural task, finalized RPC corpus collector, source example, cross-origin POST rejection. Preserves v0.2 features and roadmap.

## 0.4.0
- Added agent kernel Rust candidate (initialize, evidence, pause, resume, evolve).
- Added PDA and wire client, unsigned transaction preparation, account inspection and reference transitions.
- Added local decision replay, identity export and Agent kernel workspace.
- Added candidate Lean policy model, build script and updated handoff; 18 Node tests pass.

## 0.5.0
- New front page: Radius reading, recheck, saved readings, held transactions. Old workspaces moved to /lab.
- Hold program, transaction codec for all three formats, SDK, mainnet radius study.
- Agent kernel compiled and tested on a validator. Lean files rewritten without Mathlib and checked.
- Docker, compose, .env, start.bat with Node fallback. Host header check, HTTPS-aware origin check, retry on rate limits.

## 0.6.0
- Fixed: a vote on a Squads proposal was reported as something nobody could change. It is now read through to what the vault will run.
- Paste a Squads multisig, vault or proposal address to see what is waiting.
- Holds go inside new Squads proposals. Deadlines up to 30 days.
- Watch: checks saved readings and multisigs every five minutes, with an optional Slack or Discord webhook.
- MCP server for AI agents: `sdk/mcp.mjs`.
- Lab rebuilt with real forms and readable results. All nine workspaces kept.
- No change to the on-chain programs.

## 0.7.0
- Swap page: routes from Jupiter, read by Radius before you sign.
- Vaults page and program: shares backed by one token, no admin, fees and income stay inside.
- Connect a browser wallet, sign and send. The signed transaction is compared with the one you reviewed.
- Signed proof passports instead of plain saved readings. Old files still open.
- What backs a token: follows vaults and stake pools down.
- All Solana upgrades with their state. Watch any account. Alerts within seconds over a live connection.
- Agents can ask each other for help, upgrade their model only on a better score, and record their journal on chain.
- Optional paid API at `/v1` using x402.
- Practice mode: `start-practice.bat` runs everything on a private network with play money.
- Devnet mode: `start-devnet.bat` and `deploy-devnet.bat`.

## 0.7.1
- Fixed: votes in Squads v3 and in DAOs were reported as something nobody could change. They are now read through to what they run.
- Batch proposals are tested against the real Squads program.
- S-BIC measured on real Solana transactions: `docs/research/SBIC_SOLANA.json`.
- Darker secondary text for easier reading.

## 0.7.2
- Hold, Vault and the agent kernel are live on devnet. `npm run test:devnet` uses them for real.
- DAOs that run their own copy of the governance program are recognised.
- Fixed: the platform test was missing a file in its container, so test.bat would have failed.

## 0.8.0
- Public mode for hosting: `SPHERICA_PUBLIC=1` turns off Watch, agents and training, and limits requests per visitor.
- Fixed: passports signed whatever reading the browser sent. Spherica now makes the reading itself and signs only that.
- Fixed: the list of waiting proposals in a multisig was never shown.
- Fixed: a wallet that only refreshed the blockhash caused a confusing question.
- Squads v3 multisigs, and v3 and DAO proposals, can be read by address. Proposals uploaded in pieces are read from the upload.
- Warns about old proposals that were approved under weaker rules and can still run.
- MCP: added `backing`.

## 0.8.1
- Fixed: the warning about old approvals also covered changes to the multisig itself, which Squads blocks. Only approvals that Squads still allows are shown.
- Study of every approved, unexecuted Squads v4 proposal: `scripts/proposal-study.mjs`.
- Brief for a security reviewer and a note for multisig teams.

## 0.8.2
- Approved Squads v4 proposals show whether they would run today, from a trial run that sends nothing.
- `scripts/find-teams.mjs` reads the public multisigs behind well-known programs. Its results stay in `data/`, which is private.

## 0.9.0
- Hosted mode: wallet sign-in, private watches and Discord or Slack alerts for each account, optional paid plan in USDC checked on chain.
- Account and How it works pages. Fly.io setup in `docs/HOSTING.md`. Automatic tests on GitHub.
- Fixed: a visitor could fake their address to dodge the request limit.

## 0.10.0
- Watching a multisig now follows the code and token rules under every waiting proposal. Before, it only noticed new proposals.
- Team spaces: members of a Squads multisig share watches and alerts. Membership is read from the chain, so removing someone there removes them here within a minute.
- Links to a reading: `/?q=<address or signature>`.
- Requests to the RPC are paced, and a busy server is waited for.

## 0.11.0
- Alerts that cannot be delivered are kept and sent again. Before, they were lost.
- One damaged account or watch file no longer stops everyone else's alerts.
- Telegram alerts for a private chat or a group.
- Your wallet stays connected between pages, and can be disconnected.
- A warning three days before a paid plan ends.
- For developers page, a page for missing addresses, an icon, link previews, a skip link, and links to Solana Explorer.
- The server answers monitors, sends unchanged pages only once, and stops cleanly.

## 0.12.0
- Says what a proposal does in plain words: who gets paid and how much, whose code is replaced, who gains control. Steps it does not know are named as unknown. Repeated steps are grouped so an unusual one cannot hide in a long batch.
- Squads v4 members can approve, reject, cancel and run proposals from Spherica. Approving and running are refused if anything changed since the page read it.
- Propose a payment in SOL or a token from a multisig, with a hold inside where the Hold program is available.
- Proposals too big for the old transaction format use lookup tables.
- Practice mode includes the real Squads program and can make a practice multisig. It now needs an internet connection to start.
- Fixed: the diagram covered other parts of the front page.
