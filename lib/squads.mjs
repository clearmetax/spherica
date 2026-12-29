// Squads v4: what a multisig proposal will really run.
// A vote names only Squads and the proposal account. The instructions the vault will run are stored
// in a separate account, so they are fetched and read here. Anything not understood is reported, never skipped.
import {createHash} from 'node:crypto';
import {base58} from '../core.mjs';
import {encode58} from './util.mjs';
import {finalized} from './rpc.mjs';
import {onCurve} from './kernel.mjs';
import {SYSTEM} from './solana.mjs';

export const SQUADS = 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf';
const ALT = 'AddressLookupTab1e1111111111111111111111111';
const disc = (kind, name) => createHash('sha256').update(`${kind}:${name}`).digest().subarray(0, 8);
const ACCOUNT = Object.fromEntries(['Multisig', 'Proposal', 'VaultTransaction', 'ConfigTransaction', 'Batch', 'VaultBatchTransaction', 'TransactionBuffer'].map(n => [n, disc('account', n)]));
const is = (a, name) => !!a && a.owner === SQUADS && a.data.length >= 8 && a.data.subarray(0, 8).equals(ACCOUNT[name]);
const isStored = a => ['VaultTransaction', 'ConfigTransaction', 'Batch'].some(n => is(a, n));
export const pub = (d, o) => encode58(d.subarray(o, o + 32));

// ---------- account access ----------
// `rpc(method, params, role)` is injected so tests can run against a local VM.
export async function many(rpc, keys, slice, minContextSlot) {
  const out = new Map(); let slot = Infinity;
  for (let i = 0; i < keys.length; i += 100) {
    const part = keys.slice(i, i + 100);
    const r = await rpc('getMultipleAccounts', [part, {...finalized, encoding: 'base64', ...(slice ? {dataSlice: slice} : {}), ...(minContextSlot ? {minContextSlot} : {})}]);
    if (!Array.isArray(r?.value) || r.value.length !== part.length) throw Error('Malformed account batch');
    slot = Math.min(slot, r.context.slot);
    r.value.forEach((v, j) => out.set(part[j], v && {owner: v.owner, executable: v.executable, space: v.space, data: Buffer.from(v.data[0], 'base64')}));
  }
  return {slot, accounts: out};
}
const one = async (rpc, key) => (await many(rpc, [key])).accounts.get(key);
export async function loadedAddresses(rpc, tx) {
  if (!tx.lookups.length) return [];
  const {accounts} = await many(rpc, tx.lookups.map(l => l.table)), w = [], r = [];
  for (const l of tx.lookups) {
    const a = accounts.get(l.table);
    if (!a || a.owner !== ALT) throw Error(`Lookup table ${l.table} is not available`);
    const at = i => { if (56 + 32 * i + 32 > a.data.length) throw Error('Lookup table index out of range'); return pub(a.data, 56 + 32 * i); };
    w.push(...l.writable.map(at)); r.push(...l.readonly.map(at));
  }
  return [...w, ...r];
}

// ---------- addresses ----------
export function pda(seeds, program) {
  for (let bump = 255; bump >= 0; bump--) {
    const h = createHash('sha256'); for (const s of [...seeds, Buffer.from([bump]), base58(program), Buffer.from('ProgramDerivedAddress')]) h.update(s);
    const b = h.digest(); if (!onCurve(b)) return encode58(b);
  }
  throw Error('No program address');
}
const S = s => Buffer.from(s), u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const derived = (multisig, ...rest) => pda([S('multisig'), base58(multisig), ...rest], SQUADS);
export const squadsVault = (multisig, index) => derived(multisig, S('vault'), Buffer.from([index]));
export const transactionAddress = (multisig, index) => derived(multisig, S('transaction'), u64(index));
export const proposalAddress = (multisig, index) => derived(multisig, S('transaction'), u64(index), S('proposal'));
const batchItemAddress = (multisig, index, item) => derived(multisig, S('transaction'), u64(index), S('batch_transaction'), u32(item));

// ---------- layouts ----------
class Reader {
  constructor(b, o = 0) { this.b = b; this.o = o; }
  take(n) { if (this.o + n > this.b.length) throw Error('Squads data ends early'); const s = this.b.subarray(this.o, this.o + n); this.o += n; return s; }
  u8() { return this.take(1)[0]; }
  u16() { return this.take(2).readUInt16LE(0); }
  u32() { return this.take(4).readUInt32LE(0); }
  u64() { return this.take(8).readBigUInt64LE(0); }
  key() { return encode58(this.take(32)); }
  list(n, f) { if (n > 1024) throw Error('Squads list is too long'); return Array.from({length: n}, f); }
}
export function decodeSquads(d) {
  if (d.length < 100 || !d.subarray(0, 8).equals(ACCOUNT.Multisig)) return null;
  let o = 94; o += 1 + (d[o] ? 32 : 0) + 1; // rent collector option, bump
  const n = d.readUInt32LE(o), members = [];
  if (n > 1000 || o + 4 + 33 * n > d.length) return null;
  for (let i = 0; i < n; i++) members.push({key: pub(d, o + 4 + 33 * i), votes: !!(d[o + 36 + 33 * i] & 2)});
  const config = pub(d, 40);
  return {threshold: d.readUInt16LE(72), timelockSeconds: d.readUInt32LE(74), voters: members.filter(m => m.votes).length, configAuthority: config === SYSTEM ? null : config};
}
/** What one wallet may do in a Squads v4 multisig: 1 start, 2 vote, 4 run, added together. Null if it is not a member. */
export function squadsPermissions(d, who) { const i = squadsMembers(d).indexOf(who); if (i < 0) return null; let o = 94; o += 1 + (d[o] ? 32 : 0) + 1; return d[o + 36 + 33 * i]; }
/** Every wallet in a Squads v4 multisig, whatever it may do there. */
export function squadsMembers(d) { if (!decodeSquads(d)) return []; let o = 94; o += 1 + (d[o] ? 32 : 0) + 1; return Array.from({length: d.readUInt32LE(o)}, (_, i) => pub(d, o + 4 + 33 * i)); }
const STATUS = ['draft', 'active', 'rejected', 'approved', 'executing', 'executed', 'cancelled'];
export function decodeProposal(d) {
  const r = new Reader(d, 8), multisig = r.key(), index = r.u64().toString(), status = STATUS[r.u8()];
  if (!status) throw Error('Unknown proposal status');
  if (status !== 'executing') r.take(8); // when it entered this status
  r.u8(); const keys = () => r.list(r.u32(), () => r.key());
  return {multisig, index, status, approved: keys(), rejected: keys(), cancelled: keys()};
}
// The same message has two encodings: short lengths inside a create instruction, u32 lengths once stored.
function message(r, small) {
  const n = () => small ? r.u8() : r.u32(), signers = r.u8(), writableSigners = r.u8(), writableOthers = r.u8();
  const keys = r.list(n(), () => r.key());
  const instructions = r.list(n(), () => ({program: r.u8(), accounts: [...r.take(n())], data: Buffer.from(r.take(small ? r.u16() : r.u32()))}));
  const lookups = r.list(n(), () => ({table: r.key(), writable: [...r.take(n())], readonly: [...r.take(n())]}));
  const total = keys.length + lookups.reduce((s, l) => s + l.writable.length + l.readonly.length, 0);
  if (signers > keys.length || writableSigners > signers || instructions.some(i => i.program >= total || i.accounts.some(a => a >= total))) throw Error('Malformed vault message');
  return {signers, writableSigners, writableOthers, keys, instructions, lookups};
}
export function parseMessage(b) { const r = new Reader(b), m = message(r, true); if (r.o !== b.length) throw Error('Unexpected bytes after the vault message'); return m; }
const count = n => { if (n > 255) throw Error('Vault message is too large'); return Buffer.from([n]); }, vec = a => Buffer.concat([count(a.length), Buffer.from(a)]);
export function serializeMessage(m) {
  return Buffer.concat([Buffer.from([m.signers, m.writableSigners, m.writableOthers]), count(m.keys.length), ...m.keys.map(k => Buffer.from(base58(k))),
    count(m.instructions.length), ...m.instructions.flatMap(i => [Buffer.from([i.program]), vec(i.accounts), u16(i.data.length), i.data]),
    count(m.lookups.length), ...m.lookups.flatMap(l => [Buffer.from(base58(l.table)), vec(l.writable), vec(l.readonly)])]);
}
const owner = r => { const multisig = r.key(); r.key(); return {multisig, index: r.u64().toString()}; }; // multisig, creator, index
const decodeStored = d => owner(new Reader(d, 8));
export function decodeVaultTransaction(d) {
  const r = new Reader(d, 8), id = owner(r); r.u8(); const vaultIndex = r.u8(); r.u8(); r.take(r.u32()); // bumps
  return {...id, vaultIndex, message: message(r, false)};
}
function decodeBatchItem(d) { const r = new Reader(d, 8); r.u8(); r.take(r.u32()); return message(r, false); }
function decodeBatch(d) { const r = new Reader(d, 8), id = owner(r); r.u8(); const vaultIndex = r.u8(); r.u8(); return {...id, vaultIndex, size: r.u32()}; }

// ---------- instructions ----------
const IX = Object.fromEntries(['vault_transaction_create', 'vault_transaction_create_from_buffer', 'vault_transaction_execute', 'batch_create', 'batch_add_transaction', 'batch_execute_transaction',
  'proposal_create', 'proposal_activate', 'proposal_approve', 'proposal_reject', 'proposal_cancel', 'proposal_cancel_v2', 'config_transaction_create', 'config_transaction_execute',
  'transaction_buffer_create', 'transaction_buffer_extend', 'transaction_buffer_close', 'multisig_create', 'multisig_create_v2', 'spending_limit_use',
  'config_transaction_accounts_close', 'vault_transaction_accounts_close', 'vault_batch_transaction_account_close', 'batch_accounts_close',
  'multisig_add_member', 'multisig_remove_member', 'multisig_set_time_lock', 'multisig_change_threshold', 'multisig_set_config_authority', 'multisig_set_rent_collector', 'multisig_add_spending_limit', 'multisig_remove_spending_limit',
].map(n => [disc('global', n).toString('hex'), n]));
const IN_PIECES = ['transaction_buffer_create', 'transaction_buffer_extend', 'batch_add_transaction'];
export const instructionName = data => IX[data.subarray(0, 8).toString('hex')] || null;
const embedded = data => { const r = new Reader(data, 10), bytes = Buffer.from(r.take(r.u32())); return {bytes, memo: data.subarray(r.o)}; };
const messageKeys = async (rpc, m) => [...m.keys, ...await loadedAddresses(rpc, m)];
const raw = (m, keys) => m.instructions.map(i => ({program: keys[i.program], accounts: i.accounts.map(x => keys[x]), data: i.data}));
const calls = (m, keys) => [...new Set(m.instructions.map(i => keys[i.program]))];

// Everything one stored proposal would run.
async function readStored(rpc, multisig, index) {
  const at = transactionAddress(multisig, index), a = await one(rpc, at), out = {multisig, index, kind: null, keys: [], calls: [], steps: [], problems: []};
  const bad = reason => { out.problems.push({address: at, name: `Squads proposal ${index}`, reason}); return out; };
  if (!a) return bad('What it will run is no longer stored on chain');
  try {
    if (is(a, 'ConfigTransaction')) { out.kind = 'config'; return out; }
    if (is(a, 'VaultTransaction')) { const {message: m} = decodeVaultTransaction(a.data); out.kind = 'vault'; out.keys = await messageKeys(rpc, m); out.calls = calls(m, out.keys); out.steps = raw(m, out.keys); return out; }
    if (!is(a, 'Batch')) return bad('Its contents are of a kind that is not read here');
    const {size} = decodeBatch(a.data); out.kind = 'batch';
    if (size > 50) return bad(`It holds ${size} transactions, more than can be read here`);
    const at = Array.from({length: size}, (_, i) => batchItemAddress(multisig, index, i + 1)), items = (await many(rpc, at)).accounts;
    for (const [i, k] of at.entries()) {
      if (!is(items.get(k), 'VaultBatchTransaction')) { bad(`Transaction ${i + 1} of its batch could not be read`); continue; }
      const m = decodeBatchItem(items.get(k).data), keys = await messageKeys(rpc, m); out.keys.push(...keys); out.calls.push(...calls(m, keys)); out.steps.push(...raw(m, keys));
    }
    out.keys = [...new Set(out.keys)]; out.calls = [...new Set(out.calls)]; return out;
  } catch (e) { return bad(`Its contents could not be read: ${e.message}`); }
}
async function summary(rpc, s) {
  const p = proposalAddress(s.multisig, s.index), {accounts} = await many(rpc, [s.multisig, p]), m = accounts.get(s.multisig), q = accounts.get(p);
  const team = m && decodeSquads(m.data), prop = is(q, 'Proposal') ? decodeProposal(q.data) : null;
  return {multisig: s.multisig, index: s.index, proposal: p, kind: s.kind, calls: s.calls, steps: s.steps, status: prop?.status || 'not open for voting yet', approvals: prop?.approved.length || 0,
    threshold: team?.threshold ?? null, voters: team?.voters ?? null, timelockSeconds: team?.timelockSeconds ?? null, configAuthority: team?.configAuthority ?? null};
}

/** Finds every proposal a transaction creates, votes on or runs, and the accounts those proposals would use. */
export async function expandTransaction(rpc, tx, keys) {
  const out = {keys: [], proposals: [], problems: [], creates: false, votes: false};
  if (!keys.includes(SQUADS)) return out;
  const wanted = new Map(), inline = new Map(), opened = new Set(), running = new Set(), want = (m, i) => wanted.set(`${m}:${i}`, [m, String(i)]), fail = reason => out.problems.push({address: SQUADS, name: 'Squads', reason});
  const {accounts} = await many(rpc, keys);
  for (const k of keys) { // covers direct votes and programs that call Squads themselves
    const a = accounts.get(k);
    try { if (is(a, 'Proposal')) { const p = decodeProposal(a.data); want(p.multisig, p.index); } else if (isStored(a)) { const t = decodeStored(a.data); want(t.multisig, t.index); } } catch (e) { fail(e.message); }
  }
  for (const ix of tx.instructions) {
    if (keys[ix.program] !== SQUADS) continue;
    const name = instructionName(ix.data), at = i => keys[ix.accounts[i]];
    try {
      if (!name) fail('One of its instructions is not recognised');
      else if (name === 'vault_transaction_create') { const m = parseMessage(embedded(ix.data).bytes), ks = await messageKeys(rpc, m); inline.set(at(1), {multisig: at(0), kind: 'vault', keys: ks, calls: calls(m, ks), steps: raw(m, ks), problems: []}); out.creates = true; }
      else if (name === 'vault_transaction_create_from_buffer') { // the message was uploaded earlier, in pieces
        const b = accounts.get(at(5)); if (!is(b, 'TransactionBuffer')) { fail('The uploaded proposal it uses is no longer stored'); continue; }
        const r = new Reader(b.data, 74), hash = r.take(32), size = r.u16(), bytes = Buffer.from(r.take(r.u32())); if (bytes.length !== size || !createHash('sha256').update(bytes).digest().equals(hash)) { fail('The uploaded proposal is not complete yet'); continue; }
        const m = parseMessage(bytes), ks = await messageKeys(rpc, m); inline.set(at(1), {multisig: at(0), kind: 'vault', keys: ks, calls: calls(m, ks), steps: raw(m, ks), problems: []}); out.uploaded = true; }
      else if (IN_PIECES.includes(name)) fail('It uploads a proposal in pieces. Read the proposal itself once it exists');
      else if (name === 'proposal_create') { want(at(0), new Reader(ix.data, 8).u64()); opened.add(at(1)); }
      else if (name.startsWith('proposal_') && (out.votes = true) && !is(accounts.get(at(2)), 'Proposal') && !opened.has(at(2))) fail('The proposal it votes on is no longer stored, so what that would run could not be read');
      else if (name.includes('_execute')) ix.accounts.forEach(i => running.add(keys[i]));
    } catch (e) { fail(e.message); }
  }
  for (const [m, i] of wanted.values()) {
    const at = transactionAddress(m, i), here = inline.get(at); inline.delete(at);
    const s = here ? {...here, index: i} : await readStored(rpc, m, i);
    out.keys.push(...s.keys); if (!running.has(at)) out.problems.push(...s.problems); // an execute lists what it runs in its own accounts
    out.proposals.push(await summary(rpc, s));
  }
  for (const s of inline.values()) { out.keys.push(...s.keys); out.proposals.push({multisig: s.multisig, index: null, proposal: null, kind: 'vault', calls: s.calls, steps: s.steps, status: 'being created', approvals: 0, threshold: null, voters: null, timelockSeconds: null, configAuthority: null}); }
  out.keys = [...new Set(out.keys)];
  return out;
}

/** Reads a multisig, proposal or stored transaction by address. Returns null if the address is none of these. */
export async function readSquadsAddress(rpc, key) {
  const a = await one(rpc, key);
  if (is(a, 'Multisig')) return {multisig: key};
  if (!is(a, 'Proposal') && !isStored(a)) return null;
  const {multisig, index} = is(a, 'Proposal') ? decodeProposal(a.data) : decodeStored(a.data), s = await readStored(rpc, multisig, index);
  return {keys: s.keys, problems: s.problems, proposals: [await summary(rpc, s)]};
}
/** What became of some proposals: executed, rejected, cancelled, or null if the account is gone. */
export async function proposalStatus(rpc, keys) { const {accounts} = await many(rpc, keys); return new Map(keys.map(k => [k, is(accounts.get(k), 'Proposal') ? decodeProposal(accounts.get(k).data).status : null])); }
/** Proposals still waiting, newest first. Looks back over the last `depth` proposals. */
export async function openProposals(rpc, multisig, depth = 100) {
  const {slot, accounts} = await many(rpc, [multisig]), a = accounts.get(multisig), team = a?.owner === SQUADS && decodeSquads(a.data);
  if (!team) throw Error('That address is not a Squads multisig');
  const last = a.data.readBigUInt64LE(78), stale = a.data.readBigUInt64LE(86), index = [], open = [];
  for (let i = last; i > 0n && index.length < depth; i--) index.push(i);
  const at = index.map(i => proposalAddress(multisig, i)), got = (await many(rpc, at)).accounts;
  at.forEach((k, n) => {
    if (!is(got.get(k), 'Proposal')) return;
    const p = decodeProposal(got.get(k).data); // a rule change makes older undecided proposals unusable, but approved ones can still run
    if (p.status === 'approved' || (['draft', 'active'].includes(p.status) && index[n] > stale)) open.push({index: p.index, proposal: k, status: p.status, approvals: p.approved.length, since: Number(got.get(k).data.readBigInt64LE(49))});
  });
  // After a rule change Squads refuses approved changes to the multisig itself, but still runs approved vault transactions.
  const old = open.filter(p => BigInt(p.index) <= stale), where = old.map(p => transactionAddress(multisig, p.index)), kinds = (await many(rpc, where, {offset: 0, length: 8})).accounts;
  old.forEach((p, i) => { const a = kinds.get(where[i]); if (!a || is(a, 'ConfigTransaction')) open.splice(open.indexOf(p), 1); else p.old = true; });
  return {multisig, slot, ...team, vault: squadsVault(multisig, 0), total: last.toString(), looked: index.length, open};
}

/** Puts one read-only instruction inside the proposal a transaction creates, so members approve it with the rest.
 *  It goes first, so a proposal that itself upgrades a program is checked before it changes anything. */
export async function insertIntoProposal(rpc, tx, {program, accounts, data}) {
  const which = tx.instructions.filter(ix => tx.keys[ix.program] === SQUADS && instructionName(ix.data) === 'vault_transaction_create');
  if (which.length !== 1) throw Error('The transaction must create exactly one proposal');
  const old = which[0].data, {bytes, memo} = embedded(old), m = parseMessage(bytes), loaded = await loadedAddresses(rpc, m), all = [...m.keys, ...loaded];
  const fresh = [...new Set([program, ...accounts])].filter(a => !all.includes(a)), cut = m.keys.length, shift = i => i >= cut ? i + fresh.length : i, keys = [...m.keys, ...fresh], order = [...keys, ...loaded];
  if (order.length > 58) throw Error(`The proposal would use ${order.length} accounts, too many to run in one transaction`);
  const next = serializeMessage({...m, keys, instructions: [{program: order.indexOf(program), accounts: accounts.map(a => order.indexOf(a)), data}, ...m.instructions.map(i => ({...i, program: shift(i.program), accounts: i.accounts.map(shift)}))]});
  return {...tx, instructions: tx.instructions.map(ix => ix === which[0] ? {...ix, data: Buffer.concat([old.subarray(0, 10), u32(next.length), next, memo])} : ix), signatures: tx.signatures.map(() => Buffer.alloc(64))};
}

// Squads v3, still used by some large programs.
export const SQUADS3 = 'SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu', MS3 = createHash('sha256').update('account:Ms').digest().subarray(0, 8);
export function decodeSquads3(d) {
  if (d.length < 58 || !d.subarray(0, 8).equals(MS3)) return null;
  const voters = d.readUInt32LE(54); return {threshold: d.readUInt16LE(8), timelockSeconds: 0, voters, configAuthority: null};
}
export const squads3Vault = (multisig, index) => { const n = Buffer.alloc(4); n.writeUInt32LE(index); return pda([Buffer.from('squad'), base58(multisig), n, Buffer.from('authority')], SQUADS3); };
