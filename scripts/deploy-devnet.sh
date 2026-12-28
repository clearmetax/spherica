#!/bin/sh
# Puts the three programs on devnet, or updates them. Safe to run again: it skips what is already up to date.
# The keys in data/devnet are throwaway and for devnet only. Never send real SOL to them.
set -e
U=${DEVNET_RPC_URL:-https://api.devnet.solana.com}
[ "$(solana -u "$U" genesis-hash)" = EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG ] || { echo "That is not devnet. Stopping."; exit 1; }
cd /keys
for k in deployer hold vault kernel; do [ -f $k.json ] || solana-keygen new --no-bip39-passphrase --silent -o $k.json >/dev/null; done
(cd /app/artifacts && sha256sum -c SHA256SUMS >/dev/null) || { echo "The program files do not match their checksums. Stopping."; exit 1; }
D=$(solana-keygen pubkey deployer.json)
for p in hold:spherica_hold vault:spherica_vault kernel:spherica_agent_kernel; do
  k=${p%%:*}; so=/app/artifacts/${p#*:}.so; id=$(solana-keygen pubkey $k.json); n=$(wc -c < $so)
  if solana -u "$U" program dump $id /tmp/live.so >/dev/null 2>&1 && [ "$(head -c $n /tmp/live.so | sha256sum)" = "$(sha256sum < $so)" ]; then echo "$k is up to date at $id"; continue; fi
  echo "Deploying $k"
  # Each upload has its own saved key, so a run that is cut off continues where it stopped.
  [ -f $k-upload.json ] || solana-keygen new --no-bip39-passphrase --silent -o $k-upload.json >/dev/null
  solana -u "$U" -k deployer.json program deploy --use-rpc --max-sign-attempts 60 --with-compute-unit-price 20000 --buffer $k-upload.json --program-id $k.json $so && rm $k-upload.json || { echo; echo "Could not deploy $k. If it needs more test SOL, send some to $D"; echo "from https://faucet.solana.com (choose devnet), then run this again. Balance: $(solana -u "$U" -k deployer.json balance)"; exit 1; }
done
solana -u "$U" -k deployer.json program close --buffers >/dev/null 2>&1 || true # money left in abandoned uploads
echo "All three programs are on devnet. Left over: $(solana -u "$U" -k deployer.json balance)"
