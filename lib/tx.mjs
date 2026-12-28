// Solana transaction codec for all three wire formats: legacy, v0 and v1 (SIMD-0385).
// Dependency free. Tested by round-tripping real mainnet transactions byte for byte.
import {base58} from '../core.mjs';
import {encode58} from './util.mjs';

export const LIMIT = {legacy: 1232, 0: 1232, 1: 4096};
const MAX_ACCOUNTS = 64;

class Reader {
  constructor(b) { this.b = b; this.o = 0; }
  take(n) { if (this.o + n > this.b.length) throw Error('Transaction ends early'); const s = this.b.subarray(this.o, this.o + n); this.o += n; return s; }
  u8() { return this.take(1)[0]; }
  short() { // compact-u16
    let v = 0;
    for (let i = 0; i < 3; i++) { const x = this.u8(); v |= (x & 127) << (7 * i); if (!(x & 128)) return v; }
    throw Error('Invalid compact length');
  }
  key() { return encode58(this.take(32)); }
}
const short = n => { const out = []; for (;;) { const x = n & 127; n >>= 7; if (n) out.push(x | 128); else { out.push(x); return Buffer.from(out); } } };
const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const key = s => Buffer.from(base58(s));

export function parseTx(b) {
  b = Buffer.from(b);
  const r = new Reader(b);
  const t = b[0] === 0x81 ? parseV1(r) : parseOld(r);
  if (r.o !== b.length) throw Error('Unexpected bytes after the transaction');
  const [signers, roSigned, roUnsigned] = t.header;
  if (!signers || roSigned >= signers || signers + roUnsigned > t.keys.length || t.signatures.length !== signers) throw Error('Invalid transaction header');
  if (new Set(t.keys).size !== t.keys.length) throw Error('Transaction lists an account twice');
  const total = t.keys.length + t.lookups.reduce((s, l) => s + l.writable.length + l.readonly.length, 0);
  for (const ix of t.instructions) if (ix.program >= total || ix.accounts.some(a => a >= total)) throw Error('Instruction refers to a missing account');
  return t;
}
function parseOld(r) {
  const signatures = Array.from({length: r.short()}, () => Buffer.from(r.take(64)));
  let version = 'legacy', first = r.u8();
  if (first & 128) { version = first & 127; if (version !== 0) throw Error(`Unsupported transaction version ${version}`); first = r.u8(); }
  const header = [first, r.u8(), r.u8()];
  const keys = Array.from({length: r.short()}, () => r.key());
  const lifetime = Buffer.from(r.take(32));
  const instructions = Array.from({length: r.short()}, () => {
    const program = r.u8(), accounts = [...r.take(r.short())];
    return {program, accounts, data: Buffer.from(r.take(r.short()))};
  });
  const lookups = version === 0 ? Array.from({length: r.short()}, () => ({table: r.key(), writable: [...r.take(r.short())], readonly: [...r.take(r.short())]})) : [];
  return {version, header, keys, lifetime, instructions, lookups, signatures, mask: null, config: null};
}
function parseV1(r) {
  r.u8();
  const header = [r.u8(), r.u8(), r.u8()], mask = r.take(4).readUInt32LE(0), lifetime = Buffer.from(r.take(32));
  const nIx = r.u8(), nKeys = r.u8();
  const keys = Array.from({length: nKeys}, () => r.key());
  let bits = 0; for (let m = mask; m; m >>>= 1) bits += m & 1;
  const config = Buffer.from(r.take(4 * bits));
  const heads = Array.from({length: nIx}, () => ({program: r.u8(), n: r.u8(), len: r.take(2).readUInt16LE(0)}));
  const instructions = heads.map(h => ({program: h.program, accounts: [...r.take(h.n)], data: Buffer.from(r.take(h.len))}));
  const signatures = Array.from({length: header[0]}, () => Buffer.from(r.take(64)));
  return {version: 1, header, keys, lifetime, instructions, lookups: [], signatures, mask, config};
}
export function serializeTx(t) {
  const sigs = Buffer.concat(t.signatures);
  if (t.version === 1) {
    const mask = Buffer.alloc(4); mask.writeUInt32LE(t.mask);
    return Buffer.concat([Buffer.from([0x81, ...t.header]), mask, t.lifetime, Buffer.from([t.instructions.length, t.keys.length]), ...t.keys.map(key), t.config,
      ...t.instructions.map(i => Buffer.concat([Buffer.from([i.program, i.accounts.length]), u16(i.data.length)])),
      ...t.instructions.flatMap(i => [Buffer.from(i.accounts), i.data]), sigs]);
  }
  return Buffer.concat([short(t.signatures.length), sigs, ...(t.version === 0 ? [Buffer.from([0x80])] : []), Buffer.from(t.header), short(t.keys.length), ...t.keys.map(key), t.lifetime, short(t.instructions.length),
    ...t.instructions.flatMap(i => [Buffer.from([i.program]), short(i.accounts.length), Buffer.from(i.accounts), short(i.data.length), i.data]),
    ...(t.version === 0 ? [short(t.lookups.length), ...t.lookups.flatMap(l => [key(l.table), short(l.writable.length), Buffer.from(l.writable), short(l.readonly.length), Buffer.from(l.readonly)])] : [])]);
}
// Append one read-only instruction. It goes last so programs that refer to instructions
// by position keep working; the whole transaction still reverts if it fails.
// `loaded` is the resolved lookup-table address list in runtime order (writable, then readonly).
export function appendReadonly(t, loaded, {program, accounts, data}) {
  const at = t.keys.length, all = [...t.keys, ...loaded];
  // Programs may not come from a lookup table, so the called program must be a static key.
  const fresh = [...new Set([...(t.keys.includes(program) ? [] : [program]), ...accounts.filter(a => !all.includes(a))])];
  if (loaded.includes(program)) throw Error('Hold program is already loaded through a lookup table');
  const shift = i => i >= at ? i + fresh.length : i;
  const keys = [...t.keys, ...fresh], index = a => { const s = keys.indexOf(a); return s >= 0 ? s : keys.length + loaded.indexOf(a); };
  const next = {...t, keys, header: [t.header[0], t.header[1], t.header[2] + fresh.length],
    instructions: [...t.instructions.map(i => ({...i, program: shift(i.program), accounts: i.accounts.map(shift)})), {program: index(program), accounts: accounts.map(index), data}],
    signatures: t.signatures.map(() => Buffer.alloc(64))};
  if (keys.length + loaded.length > MAX_ACCOUNTS) throw Error(`Guarded transaction would lock ${keys.length + loaded.length} accounts; the limit is ${MAX_ACCOUNTS}`);
  const wire = serializeTx(next), limit = LIMIT[t.version];
  if (wire.length > limit) throw Error(`Guarded transaction would be ${wire.length} bytes; the limit for this format is ${limit}`);
  return wire;
}
