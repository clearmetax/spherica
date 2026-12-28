// Client side of programs/hold. leaf() must stay byte-identical to leaf() in programs/hold/src/lib.rs;
// chain-tests/ checks that against the compiled program.
import {createHash} from 'node:crypto';
import {base58} from '../core.mjs';
import {address, encode58, uint} from './util.mjs';
import {TOKEN, TOKEN22} from './solana.mjs';

export const LOADER3 = 'BPFLoaderUpgradeab1e11111111111111111111111';
export const CODE = 1, RULES = 2, MAX_ITEMS = 48;
const H = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
const raw = s => Buffer.from(base58(address(s)));

function extensions(d) {
  let h = Buffer.alloc(32);
  while (d.length >= 4) {
    const tag = d.readUInt16LE(0), len = d.readUInt16LE(2);
    if (tag === 0) break;
    if (4 + len > d.length) throw Error('Malformed token extension');
    const head = d.subarray(0, 4), v = d.subarray(4, 4 + len);
    if (tag === 1 && len === 108) h = H(h, head, v.subarray(0, 64), v.subarray(72));
    else if (tag === 16 && len === 129) h = H(h, head, v.subarray(0, 65));
    else if (!(tag >= 18 && tag <= 24)) h = H(h, head, v);
    d = d.subarray(4 + len);
  }
  return h;
}
export function leaf({kind, address: key, owner, data}) {
  const d = Buffer.from(data), pre = [Buffer.from([kind]), raw(key), raw(owner)];
  if (kind === CODE) {
    if (owner !== LOADER3 || d.length < 45 || d.readUInt32LE(0) !== 3) throw Error('Not upgradeable program code');
    return H(...pre, d.subarray(0, 45));
  }
  if (kind === RULES) {
    const t22 = owner === TOKEN22;
    if (!(owner === TOKEN || t22) || d.length < 82 || d[45] !== 1) throw Error('Not a token mint');
    let ext;
    if (d.length === 82) ext = Buffer.alloc(32);
    else if (t22 && d.length >= 166 && d.length !== 355 && d[165] === 1) ext = extensions(d.subarray(166));
    else throw Error('Not a token mint');
    return H(...pre, d.subarray(0, 36), d.subarray(44, 82), ext);
  }
  throw Error('Unknown evidence kind');
}
export function seal(leaves) {
  if (leaves.length > MAX_ITEMS) throw Error(`A hold covers at most ${MAX_ITEMS} items`);
  return H(Buffer.from('SPH-HOLD-V1'), Buffer.from([leaves.length]), ...leaves);
}
export function holdInstruction(program, deadlineSlot, items) {
  const head = Buffer.alloc(9); head[0] = 1; head.writeBigUInt64LE(uint(String(deadlineSlot), 'Deadline slot'), 1);
  return {program: address(program), accounts: items.map(i => i.address), data: Buffer.concat([head, seal(items.map(leaf)), Buffer.from(items.map(i => i.kind))])};
}
export {encode58};
