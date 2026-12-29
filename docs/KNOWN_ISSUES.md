# Known issues
Mainnet request unverified because container DNS failed. Lean candidate theorems uncompiled. Browser visual and Windows startup untested in their target environments. Public RPC may return rate limits or incomplete history; endpoints may require separate providers. Unknown transaction versions are unsupported. Account data depends on RPC parser coverage; no independent reserve reconstruction, market quotes or historical similarity corpus. No persistent storage, wallet signing, x402 payments, on-chain programs, automated Atlas/Sentinel, production hosting, trained neural model or proof registry. Local-only prototype, not production security software.

## v0.2
Mainnet adapter still requires real network verification; partial Token-2022 and loader/feature decoding needs upstream layout validation. Reserve associations are user-declared, not ownership claims. Local agent journal is not anchored, signed, multi-process safe or authenticated; local-only trusted environment. Full inputs are not persisted, only input hashes. No on-chain agent kernel, payments, neural training, Lean compilation or financial programs. Browser visual and Windows execution not tested. See capability matrix for full scope.

## v0.3 current status (supersedes earlier neural status)
Trainable research model is implemented and locally tested. Native on-chain kernel, Lean compilation, x402, asset deployment, production security, live RPC and Windows/browser visual tests remain outstanding. DNS error EAI_AGAIN reproduced. Model is small with four-byte context; prefix-only cache, heuristic weighting, no deterministic masks or full original S-BIC spec. One source-code corpus experiment, no family-separated real blockchain benchmark. Checkpoints are local and unsigned, no immutable external availability. No automatic provenance binding from capture to training. Existing agents cannot gain neural permission without an explicitly authorized future upgrade. Cross-origin rejection is not complete authentication; trusted local use only.

## v0.4 gates
Kernel source uncompiled; dependency pin is not a full lockfile, native behavior and PDA derivation not cross-validated against SDK/SVM. No deployment, signing, broadcasting, treasury, delegation, proof enforcement, autonomous workers or on-chain storage availability. Authority-only genome evolution is not benchmark-gated. Replay relies on trusted original input and locally available checkpoint, and journal root needs independent anchoring. JS reference semantics are not SVM execution. Browser and Windows tests pending; RPC DNS failed again. No new S-BIC benchmark performed.

## v0.5 (supersedes earlier status where it differs)
Resolved: mainnet access, Rust compilation, validator tests, Lean checking, browser inspection.
Open:
- Nothing is deployed or audited. "Build held transaction" stays off until SPHERICA_HOLD_PROGRAM is set.
- Finding a multisig behind a vault searches recent history, so it can take several seconds and sometimes fails. The page then says it could not be traced; it never guesses.
- The public RPC rate limits. Use your own endpoint for regular use.
- Protocol settings accounts are not read. Loader v4 was abandoned by Solana (its feature address in the Agave source now says so).

## v0.6
- A hold can only be added while a proposal is being created, not to one that already exists.
- Serum multisig votes are flagged as unread. A hold cannot be added to a proposal that was uploaded in pieces. Watching a whole Squads v3 multisig is not supported; watching one of its proposals is.
- Once an old proposal is closed on chain, votes on it can no longer be read and are reported as such.
- Watch runs only while Spherica is running. It follows code, token rules and Squads v4 rules, not protocol settings.
- The public RPC refuses "Who holds a token" with a rate limit. It needs your own endpoint, and was not confirmed here.
- Discord, Slack and Telegram delivery are tested against local servers, not the real services.

## v0.7
- Vaults and on-chain agents need deployed programs, so on mainnet their buttons are off. Use practice mode.
- Not tried with real wallets such as Phantom or Solflare, only with a practice wallet that follows the same standard.
- No real swap or x402 payment has been made.
- With a hold added, some large swaps will not fit in one transaction. The app says so.
- Upgrade names come from a copy of the Agave source dated 2026-12-28.
- Wallets on a phone need the wallet app's own browser.
- Practice wallets disappear when the tab reloads.

## Devnet, 2026-12-28
- All three programs are live on devnet: Hold `8AjCB4aShcCnbXBKSEK199yyAC7QR9XQ59tKwtrsrBwp`, Vault `5PFVXiz3okfQd9qb8xA2JcZw9sngfFJEh55sKQhTe78u`, agent kernel `EwFxmfHgYyQT47NMWQBk7bmSM8stV3QGiXGCFTKeUoLT`.
- One throwaway key can replace them, on purpose, so bugs can be fixed. Radius reports this correctly. On mainnet they should have no such key.
- The keys are in `data/devnet`, left out of git and Docker images. Losing them means the devnet programs can no longer be updated.
- Uploading took 28 minutes because the public devnet server limits writes. A run that is cut off continues where it stopped.

## v0.8
- Public mode has been tested only on this computer, not behind a real proxy.
- The review in this version was done by the same author as the code. It does not replace an outside review.

## v0.10
- Only the 30 newest waiting proposals in a multisig are followed closely.
- Team spaces are for Squads v4 only. Any member can change or delete the team's watches and alerts.
- On the free public RPC, starting to watch a multisig takes about 10 seconds.

## v0.12
- Voting and running from Spherica is tested on a local validator, not on mainnet with a real wallet.
- Batches cannot be run from Spherica, and tokens with transfer fees, hooks or confidential transfers cannot be proposed. Use the Squads app for those.
- Payments come from the multisig's first vault only.
- Steps are explained for the System, Token, Associated Token, Memo and program loader programs. Everything else is named and marked as unknown.
