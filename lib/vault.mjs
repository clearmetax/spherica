// Client for programs/vault. The arithmetic must stay identical to the Rust; chain-tests/platform.mjs compares them.
import {address, uint, integer, encode58} from './util.mjs';
import {checked} from './rpc.mjs';
import {many, pda} from './squads.mjs';
import {TOKEN, SYSTEM, decodeAccount} from './solana.mjs';
import {key, u64, R, W, S, SW, WSOL, unsigned, tokenAccount, createTokenAccount, transferSol, token} from './build.mjs';

const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, PHANTOM = 1000n, U64 = (1n << 64n) - 1n;
export const vaultProgram = () => { const p = process.env.SPHERICA_VAULT_PROGRAM; if (!p) throw Error('No vault program is configured. Deploy programs/vault, then set SPHERICA_VAULT_PROGRAM to its address.'); return address(p); };
export function vaultAddresses(program, underlying, entry, exit) { const vault = pda([Buffer.from('vault'), key(underlying), u16(entry), u16(exit)], program); return {vault, shares: pda([Buffer.from('shares'), key(vault)], program), reserve: pda([Buffer.from('reserve'), key(vault)], program)}; }
export function decodeVault(d) {
  if (d.length !== 109 || d.subarray(0, 8).toString('latin1') !== 'SPHVLT01') return null;
  const k = o => encode58(d.subarray(o, o + 32)); return {underlying: k(8), shares: k(40), reserve: k(72), entryBps: d.readUInt16LE(104), exitBps: d.readUInt16LE(106)};
}
export const fee = (amount, bps) => (amount * BigInt(bps) + 9999n) / 10000n;
export const sharesFor = (amount, reserve, supply, entry) => (amount - fee(amount, entry)) * (supply + PHANTOM) / (reserve + 1n);
export const tokensFor = (shares, reserve, supply, exit) => { const gross = shares * (reserve + 1n) / (supply + PHANTOM); return gross - fee(gross, exit); };
const bps = (v, label) => integer(v, label, 0, 1000);
const mintInfo = a => { const d = a && decodeAccount({owner: a.owner, executable: false, lamports: 0, data: [a.data.toString('base64'), 'base64']}); if (d?.kind !== 'mint' || !d.initialized) throw Error('That is not a token'); return d; };

export async function readVault({underlying, entryBps, exitBps}, rpc = checked, program = vaultProgram()) {
  address(underlying); const e = bps(entryBps, 'Entry fee'), x = bps(exitBps, 'Exit fee'), at = vaultAddresses(program, underlying, e, x), {slot, accounts} = await many(rpc, [at.vault, at.shares, at.reserve, underlying]);
  const mint = mintInfo(accounts.get(underlying)); if (mint.owner !== TOKEN) throw Error('Vaults take only original Solana tokens. Token-2022 rules could take or freeze the reserve.');
  const base = {...at, program, underlying, entryBps: e, exitBps: x, decimals: mint.decimals, shareDecimals: mint.decimals + 3, freezable: !!mint.freezeAuthority, slot};
  const v = accounts.get(at.vault); if (!v || v.owner !== program) return {...base, exists: false, reserveAmount: '0', supply: '0'};
  if (!decodeVault(v.data)) throw Error('That vault account is not valid');
  return {...base, exists: true, reserveAmount: accounts.get(at.reserve).data.readBigUInt64LE(64).toString(), supply: accounts.get(at.shares).data.readBigUInt64LE(36).toString()};
}
export async function vaultPosition({owner, ...v}, rpc = checked) {
  const s = await readVault(v, rpc), a = (await many(rpc, [tokenAccount(address(owner), s.shares), tokenAccount(owner, s.underlying), owner])).accounts;
  const amount = k => a.get(k)?.data.length >= 72 ? a.get(k).data.readBigUInt64LE(64) : 0n, held = amount(tokenAccount(owner, s.shares));
  return {...s, held: held.toString(), worth: held ? tokensFor(held, BigInt(s.reserveAmount), BigInt(s.supply), s.exitBps).toString() : '0', balance: amount(tokenAccount(owner, s.underlying)).toString()};
}
/** Builds one unsigned transaction. Actions: create, deposit, redeem, burn, income. Amounts are in the smallest unit. */
export async function vaultTransaction({action, owner, amount, slippageBps = 50, ...v}, rpc = checked) {
  address(owner); const s = await readVault(v, rpc), p = s.program, sol = s.underlying === WSOL, mine = tokenAccount(owner, s.underlying), held = tokenAccount(owner, s.shares), out = {action, vault: s};
  const create = {program: p, accounts: [SW(owner), W(s.vault), W(s.shares), W(s.reserve), R(s.underlying), R(TOKEN), R(SYSTEM)], data: Buffer.concat([Buffer.from([0]), u16(s.entryBps), u16(s.exitBps)])};
  if (action === 'create') { if (s.exists) throw Error('That vault already exists. Anyone can use it.'); return {...out, transaction: await unsigned(owner, [create], rpc)}; }
  if (!['deposit', 'redeem', 'burn', 'income'].includes(action)) throw Error('Unknown vault action');
  const n = uint(amount), slip = BigInt(integer(slippageBps, 'Slippage', 0, 5000)), least = x => x * (10000n - slip) / 10000n, ixs = [], reserve = BigInt(s.reserveAmount), supply = BigInt(s.supply); if (!n) throw Error('Enter an amount above zero');
  if (!s.exists && action !== 'deposit') throw Error('That vault does not exist yet');
  const wrap = () => { if (sol) ixs.push(createTokenAccount(owner, owner, WSOL), transferSol(owner, mine, n), token(17, [W(mine)])); };
  const swap = (tag, min) => ({program: p, accounts: [S(owner), W(mine), W(held), R(s.vault), W(s.shares), W(s.reserve), R(TOKEN)], data: Buffer.concat([Buffer.from([tag]), u64(n), u64(min)])});
  if (action === 'deposit') {
    const get = sharesFor(n, reserve, supply, s.entryBps); if (!get || get > U64) throw Error('That amount is too small or too large for this vault');
    if (!s.exists) ixs.push(create); wrap(); ixs.push(createTokenAccount(owner, owner, s.shares), swap(1, least(get))); Object.assign(out, {receive: get.toString(), atLeast: least(get).toString()});
  } else if (action === 'redeem') {
    const get = tokensFor(n, reserve, supply, s.exitBps); if (n > supply || !get) throw Error('That is more shares than exist, or too few to be worth anything');
    ixs.push(createTokenAccount(owner, owner, s.underlying), swap(2, least(get))); if (sol) ixs.push(token(9, [W(mine), W(owner), S(owner)])); Object.assign(out, {receive: get.toString(), atLeast: least(get).toString()});
  } else if (action === 'burn') ixs.push(token(8, [W(held), W(s.shares), S(owner)], n));
  else { wrap(); ixs.push(token(3, [W(mine), W(s.reserve), S(owner)], n)); }
  return {...out, transaction: await unsigned(owner, ixs, rpc)};
}
