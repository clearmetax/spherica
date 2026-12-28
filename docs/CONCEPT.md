# Spherica: the concept
Decided 2026-12-28. This is the product. Everything else in the repository is the lab behind it.

## In one line
Spherica tells you who can change a Solana transaction after you approve it, and lets the transaction refuse to run if they do.

## The overlooked variable
Every checker answers "is this safe?" at the moment you ask. None of them say how long the answer lasts. On Solana, most programs can be replaced at the same address, so an approval given on Monday can run different code on Thursday.

- **Radius** is the number of separate parties who can change what a transaction does after you read it. Zero means nobody.
- **Hold** is one instruction added to that transaction. It carries a 32-byte seal of what you read, plus a deadline. If a program is replaced, a token rule changes or the deadline passes, the whole transaction fails.

Solana makes Radius answerable. A transaction must list every account it may touch, and any program it calls has to be on that list. The list is closed before anyone signs, so the count does not depend on simulating the right path.

## What we measured
585 successful token-moving mainnet transactions, one per fee payer per block, from 10 blocks spread over about 22 hours. Full data: `research/RADIUS_STUDY.json`. Rerun with `npm run study`.

| Finding | Result |
|---|---|
| Could be changed by at least one party | 99.7% |
| Median radius, 90th percentile, maximum | 2, 4, 10 |
| Rely on code that one on-chain signature can replace | 24.4% |
| Rely on code replaced in the last day | 2.6% |
| Rely on code replaced in the last 7 days | 28.4% |
| Rely on code replaced in the last 30 days | 81.0% |

This is one day of traffic from ten blocks, so treat it as a first reading and not a network-wide rate. An independent census by VaultLint (July 2026) points the same way: 49 of the 100 busiest programs were under a single keypair and the median had been redeployed 13 days earlier.

## Who it is for
The data rules out the obvious customer. If you sign and send within seconds, the chance of an upgrade landing in between is tiny. Hold is cheap insurance there, not a reason to pay.

It matters when approval and execution are far apart:
1. **Multisig teams.** Proposals wait hours or days for signatures. In April 2026 Drift lost about $285M after signers were tricked into approving durable-nonce transactions that were executed days later. A deadline inside the transaction ends that kind of open-ended approval. It would only have helped if the signers' own tools had required one.
2. **Agents with allowlists.** "This program was vetted" goes stale. Recheck answers that in one call.
3. **Teams that build on other protocols.** They need to know when a dependency's code or key holder changes.

## What already exists
| Exists | What it does | What it leaves open |
|---|---|---|
| Lighthouse | General on-chain assertions, used by wallets. Could express the same check one account at a time | You have to know what to assert. One measured assertion loads 424,457 bytes; the whole Hold program is 10,632 bytes |
| solana-upgrade-watch | Resolves one program's upgrade authority, multisig and queued upgrades | One program at a time, nothing bound to a transaction |
| VaultLint | Census of upgrade authorities, source linter | No per-transaction reading, no guard |
| TxGuard, OpenGuard, solguard and similar | Allow or block before signing | The verdict is not enforced once signed |
| RugRadar, SolSentry and similar | Token risk scores for around a cent | A crowded commodity |
| ReleaseGate (found later, 2026-12-28) | Puts a check inside a Squads upgrade proposal: buffer hash and the program's last deploy slot, using Lighthouse | Program upgrades only, no deadline; a prototype with devnet signing |
| Certora Lusterna, Lean Directory | Lean proofs for Solana programs | Proofs, not expiry |

No product was found that counts every party across a whole transaction and then binds that reading to the transaction. ReleaseGate does the binding part for one case, program upgrades, so "a check inside the proposal" is not new. That is a search result, not proof that none exists. The pieces are not new. The combination, and treating the lifetime of a check as the thing to measure, is the bet.

**Position:** do not compete with the firewalls. Any of them can use Hold to make its verdict stick.

## Money
**Per-call payments will not carry this.** One study put all x402 volume on Base and Solana at $119,947 over 35 days. Its most-used paid resource, a two-cent token check, was called 63,319 times, or about $1,270 for the whole period.

| | Price | Why |
|---|---|---|
| Read, recheck, SDK, Hold program | Free | It has to be everywhere to matter, and a fee inside a safety guard is a reason to remove it |
| **Watch, hosted** | Test $99 a month per team | Alerts when anything a team depends on moves, without keeping a computer on. The local version is free |
| Grants | One-off | Free, open safety tooling fits public-goods funding. Solana Foundation applications were reported open on a rolling basis in December 2026, and Colosseum Eternal sprints can start until 21 March 2027 |

$99 is a guess. No customer has been asked yet. There is no token: its income would come from its own trading, which breaks the rule that money must arrive from outside.

**Kill test:** show ten multisig teams a reading of their own pending proposal. If fewer than two agree to pay within 30 days, Watch is not a business and this stays a free tool and a grant application.

## Where the original ideas went
Nothing was dropped. `CAPABILITY_MATRIX.md` still lists all of it.
- **Proof passports (SPCO)** become the reading: a portable record that knows when it stops being true.
- **Agent kernel** records an agent's decisions. A decision can now commit to the seal it was made under.
- **Lean** covers the logic of Hold, the agent policy and the reserve arithmetic.
- **S-BIC, Forge, Atlas and the rest** stay in the Lab. S-BIC has one small benchmark on source code and no result on Solana data, so it does not belong on the front page.

## Next, in order
1. ~~Hold inside a real Squads proposal, and Radius reading what a proposal will run.~~ Done in v0.6, 12 checks in `chain-tests/squads.mjs`.
2. Ten conversations, using readings of real pending proposals.
3. Outside review of the 10 KB Hold program, then deploy it with no upgrade authority. If Hold could be upgraded, it would add one to every radius it guards.
4. Hosted Watch for paying teams, only if step 2 passes. A local version is built in v0.6: it runs on your own computer and needs no account.

## Update, v0.7
The wider platform from the master plan was built around Radius and Hold at the owner's request: Swap, Vaults, passports, agents on chain and a paid API. The advice above has not changed. The next steps are still an outside review and talking to ten multisig teams.

## Evidence found later, 2026-12-28
**For the idea.** Squads' own auditors described it in 2023. Neodyme's finding L2, "Callee Programs Might be Updated Before Being Executed", recommends checking on execution that a program was not upgraded since the proposal began. Squads chose a warning in its app and declined a general check because of user experience. Hold is that check, opt-in, one proposal at a time.

**Against it.** The auditors rated it Low. Nothing found yet shows a team losing money this way. Forgotten approvals look mostly harmless:

| Squads v4 on mainnet, `PROPOSAL_STUDY.json` | Result |
|---|---|
| Approved and never run | 34,984 proposals in 11,301 multisigs, median age 741 days |
| Would still run today, random sample of 80 | 18 in a trial run, so roughly 15% to 33% of all |
| Of those 18, vault holds more than 1 SOL | 0 |
| Calls replaceable code, same sample | 14, and in 13 that code was replaced after approval |
| Of those 13, would still run | 1 |

So code really does change under old approvals, but these are mostly abandoned and nearly empty multisigs. SOL balances were checked, not other tokens. The people to ask are active teams with money at stake whose votes take days. Do not sell this on the number 34,984.

A note to send to teams exists but is not published.
