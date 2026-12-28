# Hold v1 wire format
Source `programs/hold/src/lib.rs`, client `lib/hold.mjs`, compiled `artifacts/spherica_hold.so` (10,632 bytes, hash in `artifacts/SHA256SUMS`). Validator tested. Not audited, not deployed.

**Data:** version `1` (u8), deadline slot (u64 LE), seal (32 bytes), then one kind byte per account.
**Accounts:** up to 48, read-only, in kind-byte order. No signer, no state, no CPI.

- `seal = sha256("SPH-HOLD-V1" || n || leaf_1 || .. || leaf_n)`
- `leaf = sha256(kind || address || owner || projection)`

| Kind | Account | Projection |
|---|---|---|
| 1 code | ProgramData, loader v3 | First 45 bytes: tag, deploy slot, upgrade authority. The loader stamps a new slot on each deploy and refuses two in one slot, so the same header means the same code |
| 2 token rules | Token or Token-2022 mint | Mint authority, decimals, initialized flag, freeze authority, then transfer-relevant extensions. Supply and withheld fees are masked. Extensions 18 to 24 (metadata, groups, confidential supply) are skipped. Unknown extensions are hashed whole, so they fail closed |

**Errors:** 1 deadline passed, 2 something moved, 3 account is not the stated kind.

**Placement:** last. Programs that refer to instructions by position keep working, a durable nonce stays first, and a failure still reverts everything.

**Measured cost:** 1,060 compute units for one item, 3,258 for three including PYUSD. 110 bytes added to hold one program. Each further item adds about 34 bytes.

**Fits:** legacy and v0 up to 1,232 bytes, v1 up to 4,096, at most 64 accounts. The client refuses anything over and says why. Large swaps in v0 often will not fit; v1 has room.

## What Hold does not do
- It does not say the code is safe, only that it is the code you read.
- It does not cover settings a protocol keeps in its own accounts, such as fees, oracles or pause flags.
- It cannot be added by someone else after you sign, and it only helps if the signer's side adds it.
- It does not help a multisig unless it is inside the proposal. See below.

## Inside a Squads proposal
Tested on Agave 4.4.2 against the Squads v4 program cloned from mainnet (`chain-tests/squads.mjs`).

- **Where it goes:** among the instructions the vault will run, so members approve it with everything else. A hold added only to the execute transaction binds nobody, because whoever executes builds that transaction and can leave it out.
- **When it fails:** the whole execution reverts. The proposal stays approved but keeps failing after a code change or a passed deadline. A token rule that is changed and then changed back would pass again.
- **Swapping accounts:** Squads refuses an execution that supplies a different account from the one in the proposal.
- **Cost:** 111 bytes for one program. With one small instruction beside it, a hold covers at most 18 programs before the create transaction is full, without lookup tables.
- **Deadline:** must outlast the voting time and any timelock.

**In the app (v0.6):** `guard()` detects a transaction that creates a proposal and puts the hold inside it, first, so a proposal that itself upgrades a program is checked before it changes anything. It refuses a vote on an existing proposal, and anything it could not fully read.
