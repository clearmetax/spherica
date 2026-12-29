// Radius: how many separate parties can change what a transaction does after you read it.
// Solana makes this answerable: a transaction must list every account it may touch, and every
// program it may call is one of those accounts. The list is closed before anyone signs.
import {createHash} from 'node:crypto';
import {base58} from '../core.mjs';
import {address, b64, encode58, sig, now} from './util.mjs';
import {checked, finalized, GENESIS, practice} from './rpc.mjs';
import {TOKEN, TOKEN22, SYSTEM, decodeAccount} from './solana.mjs';
import {onCurve} from './kernel.mjs';
import {parseTx, serializeTx, appendReadonly, LIMIT} from './tx.mjs';
import {SQUADS, many, loadedAddresses, pub, pda, decodeSquads, squadsVault, SQUADS3, MS3, decodeSquads3, squads3Vault, expandTransaction, readSquadsAddress, openProposals, insertIntoProposal} from './squads.mjs';
import {CODE, RULES, LOADER3, leaf, seal, holdInstruction} from './hold.mjs';

const NATIVE = 'NativeLoader1111111111111111111111111111111';
const OLD_LOADERS = ['BPFLoader2111111111111111111111111111111111', 'BPFLoader1111111111111111111111111111111111'];
const LOADER4 = 'LoaderV411111111111111111111111111111111111';
import {describeAll} from './describe.mjs';
import {expandOther, readOtherAddress, openProposals3} from './governance.mjs';
export {many, decodeSquads, squadsVault, openProposals};
// What a transaction would set in motion, not only what it runs itself.
async function expand(rpc, tx, keys) { const a = await expandTransaction(rpc, tx, keys), b = await expandOther(rpc, tx, keys); return {creates: a.creates, uploaded: a.uploaded, votes: a.votes || b.votes, keys: [...a.keys, ...b.keys], proposals: [...a.proposals, ...b.proposals], problems: [...a.problems, ...b.problems]}; }
// Slot length changes with network upgrades, so ages come from recorded block times, never from slot arithmetic.
const times = new Map();
async function daysSince(rpc, slot) {
  if (!times.has(slot)) { let t = null; try { t = await rpc('getBlockTime', [slot], 'history'); } catch { return null; } if (typeof t === 'number') times.set(slot, t); else return null; }
  return Math.max(0, (Date.now() / 1000 - times.get(slot)) / 86400);
}
export async function slotSeconds(rpc = checked) {
  const r = await rpc('getRecentPerformanceSamples', [30]), n = r.reduce((a, x) => a + Number(x.numSlots), 0);
  if (!n && practice) return 0.4; // a new test network has no history yet
  if (!n) throw Error('The RPC returned no timing samples');
  return r.reduce((a, x) => a + Number(x.samplePeriodSecs), 0) / n;
}
export const names = {
  [SYSTEM]: 'System', [LOADER3]: 'Program loader (upgrades)', [TOKEN]: 'Token', [TOKEN22]: 'Token-2022', ComputeBudget111111111111111111111111111111: 'Compute Budget',
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: 'Associated Token', MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: 'Memo',
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter', whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: 'Orca Whirlpools',
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium AMM', CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: 'Raydium CLMM', CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: 'Raydium CPMM',
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: 'Meteora DLMM', cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: 'Meteora DAMM v2',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P': 'Pump', pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: 'PumpSwap', pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ: 'Pump Fees',
  [SQUADS]: 'Squads', KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD: 'Kamino Lend', dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH: 'Drift',
  So11111111111111111111111111111111111111112: 'SOL', EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
};

// ---------- who holds the key ----------
const MULTISIG = createHash('sha256').update('account:Multisig').digest().subarray(0, 8);
for (const [k, n] of [['HOLD', 'Spherica Hold'], ['VAULT', 'Spherica Vault'], ['KERNEL', 'Spherica agent kernel']]) if (process.env[`SPHERICA_${k}_PROGRAM`]) names[process.env[`SPHERICA_${k}_PROGRAM`]] ??= n;
const holders = new Map();
export async function resolveHolder(rpc, key, via = []) {
  if (onCurve(base58(key))) return {type: 'key', signatures: 1};
  const hit = holders.get(key); if (hit && Date.now() - hit.at < 600000) return hit.value;
  let value = {type: 'program', signatures: null};
  try { // A vault address does not name its multisig, so look for one in the vault's own recent history.
    const sigs = []; // Upgrades of the program itself are the best lead, then the vault's own activity.
    for (const k of [...via.slice(0, 1), key]) sigs.push(...(await rpc('getSignaturesForAddress', [k, {...finalized, limit: 12}], 'history')).filter(s => !s.err).slice(0, 4));
    for (const s of sigs) {
      const t = await rpc('getTransaction', [s.signature, {...finalized, encoding: 'base64', maxSupportedTransactionVersion: 1}], 'history');
      if (!t) continue;
      const p = parseTx(b64(t.transaction[0], 8192)), keys = [...p.keys, ...(t.meta?.loadedAddresses?.writable || []), ...(t.meta?.loadedAddresses?.readonly || [])];
      if (!keys.includes(SQUADS) && !keys.includes(SQUADS3)) continue;
      const {accounts} = await many(rpc, keys, {offset: 0, length: 8});
      const found = keys.filter(k => accounts.get(k)?.owner === SQUADS && accounts.get(k).data.equals(MULTISIG));
      for (const m of found) for (let i = 0; i < 8; i++) if (squadsVault(m, i) === key) {
        const full = await many(rpc, [m]), q = decodeSquads(full.accounts.get(m).data);
        if (q) value = {type: 'multisig', multisig: m, version: 4, signatures: q.configAuthority ? 1 : q.threshold, ...q};
      }
      for (const m of keys.filter(k => accounts.get(k)?.owner === SQUADS3 && accounts.get(k).data.equals(MS3))) for (let i = 0; i < 6; i++) if (squads3Vault(m, i) === key) {
        const q = decodeSquads3((await many(rpc, [m])).accounts.get(m).data);
        if (q) value = {type: 'multisig', multisig: m, version: 3, signatures: q.threshold, ...q};
      }
      if (value.type === 'multisig') break;
    }
  } catch { value = {type: 'program', signatures: null, incomplete: true}; }
  if (!value.incomplete) holders.set(key, {at: Date.now(), value});
  return value;
}

// ---------- the reading ----------
// Token authorities that can change how a transfer behaves. Mint authority changes supply, not
// this transaction, so it is sealed but not counted.
function ruleAuthorities(owner, data) {
  const d = decodeAccount({owner, executable: false, lamports: 0, data: [data.toString('base64'), 'base64']}), out = [];
  if (d.kind !== 'mint' || !d.initialized) return null;
  if (d.freezeAuthority) out.push({can: 'freeze accounts', by: d.freezeAuthority});
  for (const e of d.extensions) {
    const raw = Buffer.from(e.rawHex, 'hex');
    if (e.type === 1 && e.value?.configAuthority) out.push({can: 'change the transfer fee', by: e.value.configAuthority});
    if (e.type === 12 && e.value?.authority) out.push({can: 'move anyone’s tokens', by: e.value.authority});
    if (e.type === 14 && e.value?.authority) out.push({can: 'change the transfer hook', by: e.value.authority});
    if (e.type === 26 && raw.length >= 32 && raw.subarray(0, 32).some(x => x)) out.push({can: 'pause transfers', by: encode58(raw.subarray(0, 32))});
  }
  return out;
}

export async function readDependencies(rpc, keys, {holders: resolve = true} = {}) {
  const first = await many(rpc, keys, {offset: 0, length: 170});
  let slot = first.slot;
  const code = [], fixed = [], network = [], unresolved = [], mints = new Set();
  for (const k of keys) {
    const a = first.accounts.get(k); if (!a) continue;
    if (a.owner === NATIVE) { network.push({address: k, name: names[k] || null}); continue; }
    if (OLD_LOADERS.includes(a.owner) && a.executable) { fixed.push({address: k, name: names[k] || null}); continue; }
    if (a.owner === LOADER4 && a.executable) { unresolved.push({address: k, reason: 'It uses Loader v4, which was not live on mainnet when this was written and is not read'}); continue; }
    if (a.owner === LOADER3 && a.space === 36 && a.data.length >= 36 && a.data.readUInt32LE(0) === 2) { code.push({program: k, data: pub(a.data, 4)}); continue; }
    if (a.owner === TOKEN || a.owner === TOKEN22) {
      const t = a.data[165];
      if (a.space === 82 || (a.owner === TOKEN22 && a.space !== 355 && t === 1)) mints.add(k);
      else if (a.space === 165 || (a.owner === TOKEN22 && a.space !== 355 && t === 2)) mints.add(pub(a.data, 0));
    }
  }
  const heads = code.length ? await many(rpc, code.map(c => c.data), {offset: 0, length: 45}) : {slot, accounts: new Map()};
  const rules = mints.size ? await many(rpc, [...mints]) : {slot, accounts: new Map()};
  slot = Math.min(slot, heads.slot, rules.slot);

  const items = [], control = new Map(), grant = (by, what) => { if (!control.has(by)) control.set(by, []); control.get(by).push(what); };
  for (const c of code) {
    const a = heads.accounts.get(c.data), name = names[c.program] || null;
    if (!a || a.owner !== LOADER3 || a.data.length < 45 || a.data.readUInt32LE(0) !== 3) { unresolved.push({address: c.program, name, reason: 'Program data is missing or closed'}); continue; }
    if (a.data[12] === 0 || pub(a.data, 13) === SYSTEM) { /* nobody can sign as the System program */ fixed.push({address: c.program, name}); continue; }
    const changed = Number(a.data.readBigUInt64LE(4)), ageDays = await daysSince(rpc, changed);
    items.push({kind: CODE, address: c.data, subject: c.program, name, owner: a.owner, data: a.data, changedSlot: changed, ageDays});
    grant(pub(a.data, 13), {kind: 'code', address: c.program, name, can: 'replace the program', changedSlot: changed, ageDays});
  }
  for (const m of mints) {
    const a = rules.accounts.get(m), name = names[m] || null; if (!a) continue;
    let auth; try { auth = ruleAuthorities(a.owner, a.data); } catch (e) { unresolved.push({address: m, name, reason: `Token rules could not be read: ${e.message}`}); continue; }
    if (!auth) continue;
    const mintAuthority = a.data.readUInt32LE(0) === 1;
    if (auth.length || mintAuthority || a.data.length > 82) items.push({kind: RULES, address: m, subject: m, name, owner: a.owner, data: a.data});
    for (const x of auth) grant(x.by, {kind: 'token', address: m, name, can: x.can});
  }
  const controllers = [];
  for (const [by, controls] of control) controllers.push({address: by, ...(resolve ? await resolveHolder(rpc, by, items.filter(i => i.kind === CODE && controls.some(x => x.address === i.subject)).map(i => i.address)) : (onCurve(base58(by)) ? {type: 'key', signatures: 1} : {type: 'pending', signatures: null, via: items.filter(i => i.kind === CODE && controls.some(x => x.address === i.subject)).map(i => i.address)})), controls});
  controllers.sort((a, b) => (a.signatures ?? 99) - (b.signatures ?? 99) || b.controls.length - a.controls.length);
  const known = controllers.map(c => c.signatures).filter(Boolean);
  return {slot, items, controllers, fixed, network, unresolved,
    radius: controllers.length, codeRadius: controllers.filter(c => c.controls.some(x => x.kind === 'code')).length,
    fewestSignatures: known.length ? Math.min(...known) : null,
    newestCodeDays: items.filter(i => i.kind === CODE && i.ageDays !== null).reduce((m, i) => m === null ? i.ageDays : Math.min(m, i.ageDays), null)};
}

const usesNonce = tx => { const ix = tx.instructions[0]; return !!ix && tx.keys[ix.program] === SYSTEM && ix.data.length >= 4 && ix.data.readUInt32LE(0) === 4; };
const pack = items => items.map(i => ({kind: i.kind, address: i.address, subject: i.subject, name: i.name, leaf: leaf(i).toString('hex')}));

const LIMITS = ['Counts who can replace program code or change token transfer rules. It does not judge whether that code is safe.',
      'One key means one signature on chain. It may still be split or guarded off chain, which nobody can see from here.',
      'Settings a protocol keeps in its own accounts, such as fees or oracles, are not read.',
      'The RPC provider is trusted for what it returns.'];
const label = proposals => proposals.map(p => ({...p, calls: p.calls.map(address => ({address, name: names[address] || null})), steps: describeAll(p.steps || [], k => names[k])}));

export async function readTransaction({transaction, signature, holders = true}, rpc = checked) {
  let raw, loaded, landed = null;
  if (signature) {
    sig(signature);
    const t = await rpc('getTransaction', [signature, {...finalized, encoding: 'base64', maxSupportedTransactionVersion: 1}], 'history');
    if (!t) throw Error('No finalized transaction with that signature was returned by the RPC');
    raw = b64(t.transaction[0], 8192); landed = t.slot;
    loaded = [...(t.meta?.loadedAddresses?.writable || []), ...(t.meta?.loadedAddresses?.readonly || [])];
  } else raw = b64(transaction, 8192);
  const tx = parseTx(raw);
  loaded ??= await loadedAddresses(rpc, tx);
  const keys = [...tx.keys, ...loaded];
  if (new Set(keys).size !== keys.length) throw Error('Transaction loads an account twice');
  const inside = await expand(rpc, tx, keys);
  const r = await readDependencies(rpc, [...new Set([...keys, ...inside.keys])], {holders}); r.unresolved.push(...inside.problems);
  const waits = usesNonce(tx), {items, ...rest} = r;
  return {kind: 'radius', genesis: GENESIS, observedAt: now(), landedSlot: landed, format: tx.version === 'legacy' ? 'legacy' : 'v' + tx.version, bytes: raw.length, accounts: keys.length, ...rest, proposals: label(inside.proposals), createsProposal: inside.creates,
    neverExpires: waits, evidence: {seal: seal(items.map(leaf)).toString('hex'), slot: r.slot, items: pack(items)},
    transaction: signature ? null : raw.toString('base64'),
    limits: LIMITS};
}
export async function readAddress(input, rpc = checked, {holders = true} = {}) {
  address(input);
  let squads = await readSquadsAddress(rpc, input);
  if (!squads) squads = await readOtherAddress(rpc, input);
  const team = (m, v) => (v === 3 ? openProposals3 : openProposals)(rpc, m);
  if (squads?.multisig) return {kind: 'multisig', genesis: GENESIS, observedAt: now(), ...await team(input, squads.version)};
  const r = await readDependencies(rpc, squads ? squads.keys : [input], {holders}), {items, ...rest} = r;
  if (squads) {
    r.unresolved.push(...squads.problems);
    return {kind: 'radius', genesis: GENESIS, observedAt: now(), format: 'proposal', accounts: squads.keys.length, ...rest, proposals: label(squads.proposals), neverExpires: false, evidence: {seal: seal(items.map(leaf)).toString('hex'), slot: r.slot, items: pack(items)}, transaction: null, limits: LIMITS};
  }
  if (!items.length && !r.fixed.length && !r.network.length && !r.unresolved.length && !onCurve(base58(input))) { // perhaps a vault: people know that address best
    const h = await resolveHolder(rpc, input); if (h.multisig) return {kind: 'multisig', genesis: GENESIS, observedAt: now(), ...await team(h.multisig, h.version)};
  }
  if (!items.length && !r.fixed.length && !r.network.length && !r.unresolved.length) throw Error('That address is not a program, a token, or a Squads multisig, vault or proposal');
  return {kind: 'radius', genesis: GENESIS, observedAt: now(), format: 'address', accounts: 1, ...rest, neverExpires: false, evidence: {seal: seal(items.map(leaf)).toString('hex'), slot: r.slot, items: pack(items)}, transaction: null,
    limits: ['Covers this address only. Programs it calls appear when you read a real transaction.', 'The RPC provider is trusted for what it returns.']};
}

// ---------- does the evidence still hold? ----------
async function current(rpc, list) {
  if (!Array.isArray(list) || list.length > 48) throw Error('Evidence must list at most 48 items');
  for (const i of list) { address(i.address); if (![CODE, RULES].includes(i.kind) || !/^[0-9a-f]{64}$/.test(i.leaf)) throw Error('Malformed evidence item'); }
  const code = list.filter(i => i.kind === CODE).map(i => i.address), rules = list.filter(i => i.kind === RULES).map(i => i.address);
  const a = code.length ? await many(rpc, code, {offset: 0, length: 45}) : null, b = rules.length ? await many(rpc, rules) : null;
  const slot = Math.min(a?.slot ?? Infinity, b?.slot ?? Infinity);
  const items = list.map(i => { const v = (i.kind === CODE ? a : b).accounts.get(i.address); let l = null, item = v && {kind: i.kind, address: i.address, owner: v.owner, data: v.data}; try { l = item && leaf(item).toString('hex'); } catch { /* closed or replaced: moved */ } return {...i, item, held: l === i.leaf}; });
  return {slot: Number.isFinite(slot) ? slot : null, items};
}
/** Which of many readings' items no longer match. Each account is fetched once, however many proposals use it. */
export async function changedItems(items, rpc = checked) {
  const id = i => i.address + i.leaf, all = [...new Map(items.map(i => [id(i), i])).values()], out = new Set();
  for (let n = 0; n < all.length; n += 48) for (const i of (await current(rpc, all.slice(n, n + 48))).items) if (!i.held) out.add(id(i));
  return i => out.has(id(i));
}
export async function recheck(evidence, rpc = checked) {
  const list = evidence?.items, r = await current(rpc, list);
  if (seal(list.map(i => Buffer.from(i.leaf, 'hex'))).toString('hex') !== evidence.seal) throw Error('Evidence does not match its seal');
  const moved = r.items.filter(i => !i.held).map(({kind, address, subject, name}) => ({kind: kind === CODE ? 'code' : 'token', address, subject, name}));
  return {kind: 'recheck', holds: moved.length === 0, moved, slot: r.slot, seal: evidence.seal, observedAt: now()};
}
export async function guard({transaction, evidence, deadlineSeconds = 60}, program = process.env.SPHERICA_HOLD_PROGRAM, rpc = checked) {
  if (!program) throw Error('No hold program is configured. Deploy programs/hold, then set SPHERICA_HOLD_PROGRAM to its address.');
  if (!Number.isInteger(deadlineSeconds) || deadlineSeconds < 5 || deadlineSeconds > 2592000) throw Error('Deadline must be 5 seconds to 30 days');
  const tx = parseTx(b64(transaction, 8192)), loaded = await loadedAddresses(rpc, tx), r = await current(rpc, evidence?.items);
  if (seal(evidence.items.map(i => Buffer.from(i.leaf, 'hex'))).toString('hex') !== evidence.seal) throw Error('Evidence does not match its seal');
  // Bind to what was read, never to what is there now.
  const moved = r.items.filter(i => !i.held);
  if (moved.length) throw Error(`Evidence no longer holds: ${moved.map(m => m.name || m.subject || m.address).join(', ')} changed since it was read. Read the transaction again.`);
  const inside = await expand(rpc, tx, [...tx.keys, ...loaded]);
  if (inside.problems.length) throw Error(`Part of this could not be read, so a hold would promise too much: ${inside.problems[0].reason}`);
  if (inside.uploaded) throw Error('This proposal was uploaded in pieces, so a hold cannot be added to it here. Create it in one transaction, or add the hold before uploading.');
  if (inside.votes && !inside.creates) throw Error('This votes on a proposal that already exists, and a hold cannot be added to it now. Cancel it and create it again with a hold inside.');
  const fresh = await readDependencies(rpc, [...new Set([...tx.keys, ...loaded, ...inside.keys])], {holders: false});
  if (seal(fresh.items.map(leaf)).toString('hex') !== evidence.seal) throw Error('Evidence was read from a different transaction, or something it depends on changed');
  const [slot, perSlot] = await Promise.all([rpc('getSlot', [{commitment: 'confirmed'}]), slotSeconds(rpc)]), deadline = slot + Math.ceil(deadlineSeconds / perSlot);
  const ix = holdInstruction(program, deadline, r.items.map(i => i.item)), wire = inside.creates ? serializeTx(await insertIntoProposal(rpc, tx, ix)) : appendReadonly(tx, loaded, ix);
  if (wire.length > LIMIT[tx.version]) throw Error(`With a hold inside, creating this proposal takes ${wire.length} bytes; the limit is ${LIMIT[tx.version]}`);
  return {kind: 'guarded', transaction: wire.toString('base64'), program, seal: evidence.seal, deadlineSlot: deadline, deadlineSeconds, bytes: wire.length, addedBytes: wire.length - parseTxLength(transaction), covers: r.items.length, signed: false, insideProposal: inside.creates,
    note: (inside.creates ? 'The hold is part of the proposal, so members approve it with everything else. ' : '') + 'Unsigned. Earlier signatures were cleared because the message changed. If a listed program or token rule changes, or the deadline passes, the whole transaction fails.'};
}
const parseTxLength = s => Buffer.from(s, 'base64').length;
