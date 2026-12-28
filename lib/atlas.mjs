// Atlas: which Solana upgrades are on. Names come from a dated copy of the Agave source; state comes from the chain.
import {readFileSync} from 'node:fs';
import {checked, finalized} from './rpc.mjs';
import {FEATURE} from './solana.mjs';
const known = JSON.parse(readFileSync(new URL('./features.json', import.meta.url)));
export async function upgrades(rpc = checked) {
  const live = await rpc('getProgramAccounts', [FEATURE, {...finalized, encoding: 'base64'}]), slot = await rpc('getSlot', [finalized]), rows = [], seen = new Set();
  for (const {pubkey, account} of live) { const d = Buffer.from(account.data[0], 'base64'); seen.add(pubkey); rows.push({address: pubkey, name: known.names[pubkey] || null, state: d[0] === 1 ? 'on' : 'waiting', since: d[0] === 1 ? Number(d.readBigUInt64LE(1)) : null}); }
  for (const [address, name] of Object.entries(known.names)) if (!seen.has(address)) rows.push({address, name, state: 'not started', since: null});
  rows.sort((a, b) => (b.since ?? 0) - (a.since ?? 0)); const n = s => rows.filter(r => r.state === s).length;
  return {slot, on: n('on'), waiting: n('waiting'), notStarted: n('not started'), namesFrom: known.source, namesRead: known.read, upgrades: rows};
}
