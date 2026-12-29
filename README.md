# Spherica
See who can change a Solana transaction after you approve it. Then make the transaction refuse to run if they do.

## Start
Download this folder with **Code**, then **Download ZIP**, and unpack it. On Windows, double-click `start.bat`. On Mac or Linux, install Node.js 22 or newer and run `node server.mjs`.

`start.bat` uses Docker Desktop if it is running, otherwise Node.js 22 or newer. The app opens at http://127.0.0.1:8787. No wallet, account or key is needed.

Press **Use a recent Jupiter swap** for a live example, or paste a transaction, signature, program, token, or a Squads multisig, vault or proposal.

For regular use, put your own RPC address in `.env` as `SOLANA_RPC_URL`. The public one rate limits.

## What you can do
- **Read it:** every party who can replace a program or change a token rule in that transaction, and how many signatures each needs.
- **Check it still holds:** compare a reading with mainnet now, including one you saved last week.
- **Signed passport:** save a reading as a file anyone with Spherica can check later.
- **Build held transaction:** add the guard. Off until the Hold program is deployed and `SPHERICA_HOLD_PROGRAM` is set.
- **Squads proposals:** see what a vote will really run before you sign it.
- **Act on it:** members of a Squads multisig can approve, reject, cancel, run and propose payments.
- **Watch it for me:** Spherica checks every five minutes while it is running and tells you what changed. For Slack or Discord alerts, set `SPHERICA_ALERT_WEBHOOK` in `.env`.
- **Swap:** see who you are trusting before you trade. Routes come from Jupiter.
- **Vaults:** put a token in, get shares. No owner and no way to change the rules. Practice mode only until the program is deployed.
- **Lab:** the earlier research workspaces, at `/lab`.

## Practice with play money
Double-click `start-practice.bat`. It needs Docker Desktop. You get a private Solana network, a throwaway wallet and all three programs, so you can try everything without risk.

To use your own wallet instead, double-click `start-devnet.bat`. It runs on Solana's public test network with the real programs and money that has no value. Switch your wallet to devnet first.

## In code
```js
import {createSpherica} from './sdk/index.mjs';
const s = createSpherica({rpcUrl: process.env.SOLANA_RPC_URL});
const reading = await s.read({transaction});
const {holds, moved} = await s.recheck(reading.evidence);
```

## For AI agents
`sdk/mcp.mjs` is an MCP server with five tools: `read`, `recheck`, `proposals`, `backing` and `guard`. It never signs or sends. For Claude Code, run this in the Spherica folder:
```
claude mcp add spherica -- node sdk/mcp.mjs
```

## Hosting it
Do not put a normal copy online: it has no login. Set `SPHERICA_PUBLIC=1` first, then read "Hosting it for others" in [the security notes](docs/SECURITY_MODEL.md).

## Test
| Command | Checks |
|---|---|
| `npm test` | Decoder, seal, reading, proposals, Watch, MCP, server |
| `docker compose --profile chain run --rm --build chain-tests` | Both compiled programs on a local Solana validator |
| `docker compose --profile chain run --rm --build chain-tests node chain-tests/squads.mjs` | Hold inside a real Squads proposal |
| `docker compose --profile chain run --rm chain-tests node chain-tests/platform.mjs` | Vaults, sending, agents on chain, live updates |
| `docker compose --profile proofs run --rm --build proofs` | Every Lean proof |
| `npm run study` | Repeats the mainnet study |

## Status
Reading, rechecking, watching and swap routes work on mainnet. The three on-chain programs are live on devnet, but not audited and not on mainnet. Do not use them with real funds yet.

For a security reviewer: [the brief](docs/AUDIT_BRIEF.md). Start with [the concept](docs/CONCEPT.md), then [the handoff](docs/HANDOFF.md). Contributors and agents: [AGENTS.md](AGENTS.md).
