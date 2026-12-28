# Brief for a security reviewer
Three small Solana programs. None is on mainnet. All are on devnet, addresses in `KNOWN_ISSUES.md`. Please review in this order.

| Program | Source | Size | Holds money |
|---|---|---|---|
| Vault | `programs/vault/src/lib.rs` | 83,928 bytes | **Yes** |
| Hold | `programs/hold/src/lib.rs` | 10,632 bytes | No, no state and no CPI |
| Agent kernel | `programs/agent-kernel/src/lib.rs` | 71,424 bytes | Rent only |

Rebuild: `docker compose --profile build run --rm --build build`. Compare with `artifacts/SHA256SUMS`.

## What must always be true
**Vault**
1. `(reserve + 1) / (shares + 1000)` never falls, for any deposit, redemption, gift or burn.
2. The reserve leaves only through a redemption signed by the owner of the shares.
3. Shares are created only by a deposit into the matching reserve.
4. Nobody can change fees, pause, or block a vault from being created.
5. Only the original Token program and an initialized mint are accepted.

**Hold**
1. It succeeds only if every listed account matches the seal and the deadline slot has not passed.
2. An account of the wrong kind or owner is an error, never a pass.
3. An unknown Token-2022 extension counts as a change.
4. Reading 45 bytes of program data is enough. This relies on the loader stamping a later slot on every deploy and refusing two in one slot. Checked by us in Agave 4.4, 4.5 and master on 2026-12-28: deploy, upgrade and extend all stamp the current slot and refuse a second change in it. Please confirm.

**Agent kernel**
1. Only the authority can change its own agent, only from the exact current sequence and root, and never while paused, except to resume.

## Where we would look first
- The vault's phantom shares: is there any profitable first-depositor or gift attack at 1000?
- Very large supplies: shares must fit in 64 bits. Can someone cheaply push a vault to where deposits fail? Redemptions must still work.
- A vault whose token can be frozen: the app warns, the program allows it.
- Hold inside a proposal that itself upgrades a program or changes a token rule.
- `lib/send.mjs`: can a wallet or web page get past the comparison with what the user reviewed?
- `lib/squads.mjs` and `lib/governance.mjs`: any vote that would look safe while its contents were not read. Two such bugs were found and fixed here already.

## What exists already
Lean proofs of the vault rounding and the Hold logic, as models and not of the compiled code. A 300,000 case Rust test, 3,000 random games in `tests/attack.test.mjs`, and validator tests in `chain-tests/`. All were written by the same author as the code.

## Not covered
The Solana runtime, Squads, SPL Token, Jupiter, wallets, and the RPC provider, which is trusted for what it returns.
