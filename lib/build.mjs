// Builds unsigned transactions from plain instructions. Nothing here signs or sends.
import {base58} from '../core.mjs';
import {serializeTx, LIMIT} from './tx.mjs';
import {checked, finalized} from './rpc.mjs';
import {pda} from './squads.mjs';
import {SYSTEM, TOKEN} from './solana.mjs';
export const WSOL = 'So11111111111111111111111111111111111111112', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export const R = address => ({address}), W = address => ({address, writable: true}), S = address => ({address, signer: true}), SW = address => ({address, signer: true, writable: true});
export const key = s => Buffer.from(base58(s)), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
// Account order the runtime requires: writable signers, signers, writable, read-only.
export function compile(payer, ixs, blockhash) {
  const m = new Map([[payer, {s: true, w: true}]]);
  for (const ix of ixs) { for (const a of ix.accounts) { const e = m.get(a.address) || {}; m.set(a.address, {s: !!(e.s || a.signer), w: !!(e.w || a.writable)}); } if (!m.has(ix.program)) m.set(ix.program, {s: false, w: false}); }
  const pick = (s, w) => [...m].filter(([, v]) => v.s === s && v.w === w).map(([k]) => k), g = [pick(true, true), pick(true, false), pick(false, true), pick(false, false)], keys = g.flat(), signers = g[0].length + g[1].length;
  const wire = serializeTx({version: 'legacy', header: [signers, g[1].length, g[3].length], keys, lifetime: key(blockhash), instructions: ixs.map(ix => ({program: keys.indexOf(ix.program), accounts: ix.accounts.map(a => keys.indexOf(a.address)), data: ix.data})), lookups: [], signatures: Array.from({length: signers}, () => Buffer.alloc(64)), mask: null, config: null});
  if (wire.length > LIMIT.legacy) throw Error(`That transaction would be ${wire.length} bytes; the limit is ${LIMIT.legacy}`);
  return wire;
}
export async function unsigned(payer, ixs, rpc = checked) { const {value} = await rpc('getLatestBlockhash', [finalized], 'execution'); return compile(payer, ixs, value.blockhash).toString('base64'); }
export const tokenAccount = (owner, mint, program = TOKEN) => pda([key(owner), key(program), key(mint)], ATA);
export const createTokenAccount = (payer, owner, mint) => ({program: ATA, accounts: [SW(payer), W(tokenAccount(owner, mint)), R(owner), R(mint), R(SYSTEM), R(TOKEN)], data: Buffer.from([1])}); // does nothing if it exists
export const transferSol = (from, to, amount) => ({program: SYSTEM, accounts: [SW(from), W(to)], data: Buffer.concat([u32(2), u64(amount)])});
export const token = (tag, accounts, amount) => ({program: TOKEN, accounts, data: Buffer.concat([Buffer.from([tag]), ...(amount === undefined ? [] : [u64(amount)])])});
