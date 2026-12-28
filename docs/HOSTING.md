# Putting Spherica online
Set `SPHERICA_HOSTED=1`. People sign in with a wallet and get their own watches and alerts. Never host a copy without `SPHERICA_HOSTED` or `SPHERICA_PUBLIC`.

## With Fly.io
1. Change `app` and both host names in `fly.toml` to your own app name.
2. `fly auth login`, `fly apps create <name>`, `fly volumes create data --size 1`.
3. `fly secrets set SOLANA_RPC_URL=<your own RPC address>`. The public one is too slow for several users.
4. To charge: `fly secrets set SPHERICA_PLAN_PAY_TO=<your Solana address>`. Until then everyone gets the full plan free.
5. `fly deploy`. Keep one machine only: accounts are files on one disk.

Back up the `/data` volume. It holds accounts, watches, payments and the passport key.

## Tested, and not
The container was run locally with root-owned storage and faked visitor addresses. It has not been deployed to Fly. Plan payments were tested on a local network, not with real USDC. Plans do not renew by themselves. You are responsible for terms, refunds and tax.
