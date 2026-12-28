// What stands behind a token, followed down through every layer that can be read.
import {address, ratio, now} from './util.mjs';
import {checked, finalized} from './rpc.mjs';
import {many, pub} from './squads.mjs';
import {decodeAccount} from './solana.mjs';
import {decodeVault} from './vault.mjs';
import {onCurve} from './kernel.mjs';
import {base58} from '../core.mjs';
import {WSOL} from './build.mjs';
import {names} from './radius.mjs';
const POOLS = ['SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy', 'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY', 'SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn'];
export function decodeStakePool(d) { if (d.length < 282 || d[0] !== 1) return null; return {manager: pub(d, 1), mint: pub(d, 162), lamports: d.readBigUInt64LE(258), supply: d.readBigUInt64LE(266), epoch: d.readBigUInt64LE(274).toString()}; }
export async function backing(mint, rpc = checked, path = []) {
  address(mint); const node = {mint, name: names[mint] || null}; if (path.includes(mint)) return {...node, kind: 'loop', note: 'This token is backed by itself further up, so nothing real stands behind that part.'};
  if (mint === WSOL) return {...node, kind: 'base', note: 'SOL itself.'}; if (path.length > 5) return {...node, kind: 'deep', note: 'Too many layers to follow.'};
  const {slot, accounts} = await many(rpc, [mint]), a = accounts.get(mint); if (!a) throw Error('That token does not exist');
  const d = decodeAccount({owner: a.owner, executable: false, lamports: 0, data: [a.data.toString('base64'), 'base64']}); if (d.kind !== 'mint') throw Error('That address is not a token');
  Object.assign(node, {slot, supply: d.supply, decimals: d.decimals, readAt: now()}); const by = d.mintAuthority, open = {...node, kind: 'issued', issuer: by, note: by ? 'Nothing on chain that is understood here backs it. Whoever controls the issuer can create more.' : 'Nothing on chain that is understood here backs it. No more can be created.'};
  if (!by || onCurve(base58(by))) return open;
  const holder = (await many(rpc, [by])).accounts.get(by), v = holder && process.env.SPHERICA_VAULT_PROGRAM === holder.owner && decodeVault(holder.data);
  if (v && v.shares === mint) {
    const r = (await many(rpc, [v.reserve])).accounts.get(v.reserve).data.readBigUInt64LE(64), under = await backing(v.underlying, rpc, [...path, mint]);
    return {...node, kind: 'vault', vault: by, holds: r.toString(), perToken: ratio((r + 1n) * 10n ** 3n, BigInt(d.supply) + 1000n, 9), note: 'A Spherica vault. The program allows no other way to take the reserve than redeeming shares.', inside: under};
  }
  for (const program of POOLS) {
    const found = await rpc('getProgramAccounts', [program, {...finalized, encoding: 'base64', dataSlice: {offset: 0, length: 282}, filters: [{memcmp: {offset: 0, bytes: '2'}}, {memcmp: {offset: 162, bytes: mint}}]}]);
    const p = found?.[0] && decodeStakePool(Buffer.from(found[0].account.data[0], 'base64'));
    if (p && p.mint === mint) return {...node, kind: 'stake pool', pool: found[0].pubkey, manager: p.manager, holds: p.lamports.toString(), perToken: p.supply ? ratio(p.lamports, p.supply, 9) : null, updatedEpoch: p.epoch, note: 'A stake pool. The SOL figure is the pool’s own count from its last update, and unstaking can take days.', inside: {mint: WSOL, name: 'SOL', kind: 'base', note: 'SOL, staked with validators.'}};
  }
  return open;
}
