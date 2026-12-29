// Votes outside Squads v4: Squads v3 and SPL Governance (Realms). Like v4, a vote names only the proposal,
// so what it will run is fetched and read here. Anything not understood is reported, never skipped.
import {createHash} from 'node:crypto';
import {encode58} from './util.mjs';
import {base58} from '../core.mjs';
import {many, pda, decodeSquads3, squads3Vault, SQUADS3} from './squads.mjs';
export const REALMS = 'GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw';
const UNREAD = {msigmtwzgXJHj2ext4XJjCDmpbcMuufFb5cHuwg6Xdt: 'Serum multisig'};
const disc = (k, n) => createHash('sha256').update(`${k}:${n}`).digest().subarray(0, 8), S = s => Buffer.from(s), is3 = (a, n) => !!a && a.owner === SQUADS3 && a.data.length > 8 && a.data.subarray(0, 8).equals(disc('account', n));
class Reader { constructor(b, o) { this.b = b; this.o = o; } take(n) { if (this.o + n > this.b.length) throw Error('Stored proposal ends early'); const s = this.b.subarray(this.o, this.o + n); this.o += n; return s; } u8() { return this.take(1)[0]; } u32() { return this.take(4).readUInt32LE(0); } key() { return encode58(this.take(32)); } }
// Both programs store an instruction the same way: program, then accounts with two flags each, then data.
const stored = r => { const program = r.key(), n = r.u32(); if (n > 256) throw Error('Stored instruction is not valid'); const keys = [program]; for (let i = 0; i < n; i++) { keys.push(r.key()); r.take(2); } const data = Buffer.from(r.take(r.u32())); return {program, keys, data}; };
const IX3 = Object.fromEntries(['create', 'create_transaction', 'add_instruction', 'activate_transaction', 'approve_transaction', 'reject_transaction', 'cancel_transaction', 'execute_transaction', 'execute_instruction', 'add_member', 'remove_member', 'change_threshold', 'add_member_and_change_threshold', 'remove_member_and_change_threshold', 'add_authority', 'set_external_execute'].map(n => [disc('global', n).toString('hex'), n]));
const STATUS3 = ['draft', 'active', 'approved', 'executed', 'rejected', 'cancelled'];
export function decodeTransaction3(d) { const r = new Reader(d, 40), multisig = r.key(), index = r.u32(); r.u32(); r.u8(); const status = STATUS3[r.u8()], count = r.u8(); r.u8(); if (!status) throw Error('Unknown proposal status'); return {multisig, index, status, count, approvals: r.u32()}; }
export const instruction3 = (tx, i) => pda([S('squad'), base58(tx), Buffer.from([i]), S('instruction')], SQUADS3);
export const realmsTransaction = (proposal, option, i, program = REALMS) => pda([S('governance'), base58(proposal), Buffer.from([option]), Buffer.from([i & 255, i >> 8])], program);

export async function expandOther(rpc, tx, keys, known) {
  const out = {keys: [], proposals: [], problems: [], votes: false}, called = new Set(tx.instructions.map(i => keys[i.program])), first = keys.length ? (await many(rpc, keys, {offset: 0, length: 1})).accounts : new Map();
  // Many DAOs run their own copy of the governance program. It is recognised by its accounts: a realm (1 or 16) next to a proposal (5 or 14).
  const owns = (p, types) => keys.some(k => first.get(k)?.owner === p && first.get(k).space > 60 && types.includes(first.get(k).data[0])), daos = [...new Set([REALMS, ...(known ? [known] : []), ...called])].filter(p => keys.includes(p) && (p === REALMS || p === known || (p !== SQUADS3 && owns(p, [1, 16]) && owns(p, [5, 14]))));
  const ours = [...new Set([SQUADS3, ...daos, ...Object.keys(UNREAD)])].filter(p => keys.includes(p)); if (!ours.length) return out;
  const fail = (name, reason) => out.problems.push({address: null, name, reason}), top = tx.instructions.filter(i => ours.includes(keys[i.program])), {accounts} = await many(rpc, keys);
  for (const p of ours) if (UNREAD[p]) fail(UNREAD[p], 'It stores what a vote will run, and that is not read here');
  const add = (p, items) => { out.keys.push(...items.flatMap(i => i.keys)); out.proposals.push({kind: 'vault', timelockSeconds: null, configAuthority: null, threshold: null, voters: null, ...p, calls: [...new Set(items.map(i => i.program))], steps: items.map(i => ({program: i.program, accounts: i.keys.slice(1), data: i.data}))}); };

  if (ours.includes(SQUADS3)) {
    const drafted = new Map(), running = new Set(), at = (ix, i) => keys[ix.accounts[i]];
    for (const ix of top) {
      if (keys[ix.program] !== SQUADS3) continue; const name = IX3[ix.data.subarray(0, 8).toString('hex')];
      if (!name) fail('Squads v3', 'One of its instructions is not recognised');
      else if (name === 'create_transaction') drafted.set(at(ix, 1), {multisig: at(ix, 0), items: []});
      else if (name === 'add_instruction') { try { const i = stored(new Reader(ix.data, 8)), t = at(ix, 1); if (!drafted.has(t)) drafted.set(t, {multisig: at(ix, 0), items: []}); drafted.get(t).items.push(i); } catch (e) { fail('Squads v3', e.message); } }
      else if (name.startsWith('execute_')) ix.accounts.forEach(i => running.add(keys[i]));
      else if (/^(approve|activate|reject|cancel)_/.test(name)) { out.votes = true; if (!is3(accounts.get(at(ix, 1)), 'MsTransaction') && !drafted.has(at(ix, 1))) fail('Squads v3', 'The proposal it votes on is no longer stored, so what that would run could not be read'); }
    }
    for (const k of keys) {
      if (!is3(accounts.get(k), 'MsTransaction')) continue;
      try {
        const t = decodeTransaction3(accounts.get(k).data), where = Array.from({length: t.count}, (_, i) => instruction3(k, i + 1)), got = (await many(rpc, [t.multisig, ...where])).accounts, items = [], team = got.get(t.multisig) && decodeSquads3(got.get(t.multisig).data);
        for (const w of where) if (is3(got.get(w), 'MsInstruction')) items.push(stored(new Reader(got.get(w).data, 8))); else if (!running.has(k)) fail('Squads v3', `Part of proposal ${t.index} could not be read`);
        for (const d of drafted.get(k)?.items || []) if (!items.some(i => i.program === d.program && i.keys.join() === d.keys.join())) items.push(d);
        drafted.delete(k); add({multisig: t.multisig, index: String(t.index), proposal: k, status: t.status, approvals: t.approvals, threshold: team?.threshold ?? null, voters: team?.voters ?? null}, items);
      } catch (e) { fail('Squads v3', e.message); }
    }
    for (const [k, d] of drafted) add({multisig: d.multisig, index: null, proposal: k, status: 'being created', approvals: 0}, d.items);
  }
  for (const REALMS of daos) {
    const found = keys.filter(k => { const a = accounts.get(k); return a?.owner === REALMS && [5, 14].includes(a.data[0]); }), voting = top.some(i => keys[i.program] === REALMS && [13, 14, 15].includes(i.data[0])), running = top.some(i => keys[i.program] === REALMS && i.data[0] === 16); // cast, finalize, relinquish; execute
    if (voting) { out.votes = true; if (!found.length) fail('DAO governance', 'The proposal it votes on is no longer stored, so what that would run could not be read'); }
    if (top.some(i => keys[i.program] === REALMS && i.data[0] === 9)) fail('DAO governance', 'It adds instructions to a proposal. Read a vote on that proposal once it exists');
    for (const k of found) {
      if (accounts.get(k).data[0] === 5) { fail('DAO governance', 'This proposal uses an old format that is not read here'); continue; }
      try {
        const where = [0, 1, 2].flatMap(o => Array.from({length: 33}, (_, i) => realmsTransaction(k, o, i, REALMS))), got = (await many(rpc, where)).accounts, items = [];
        if ([32, 65, 98].some(i => got.get(where[i]))) fail('DAO governance', 'This proposal holds more transactions than are read here');
        for (const w of where) { const a = got.get(w); if (!a || a.owner !== REALMS) continue; if (a.data[0] !== 13) throw Error('A stored transaction uses a format that is not read here'); const r = new Reader(a.data, 40), n = r.u32(); if (n > 64) throw Error('Stored transaction is not valid'); for (let i = 0; i < n; i++) items.push(stored(r)); }
        add({multisig: encode58(accounts.get(k).data.subarray(1, 33)), governance: true, index: k.slice(0, 4), proposal: k, status: 'see the DAO', approvals: null}, items);
      } catch (e) { if (!running) fail('DAO governance', e.message); }
    }
  }
  out.keys = [...new Set(out.keys)]; return out;
}

/** Reads a Squads v3 multisig or proposal, or a DAO proposal, by address. Returns null for anything else. */
export async function readOtherAddress(rpc, key) {
  const a = (await many(rpc, [key])).accounts.get(key); if (!a) return null;
  if (is3(a, 'Ms')) return {multisig: key, version: 3};
  const nothing = {instructions: []};
  if (is3(a, 'MsTransaction')) return expandOther(rpc, nothing, [key, SQUADS3]);
  if (![5, 14].includes(a.data[0]) || a.data.length < 100) return null; const parent = encode58(a.data.subarray(1, 33)), g = (await many(rpc, [parent])).accounts.get(parent);
  return g?.owner === a.owner && [3, 4, 9, 10, 18, 19, 20, 21].includes(g.data[0]) ? expandOther(rpc, nothing, [key, a.owner], a.owner) : null; // its parent must be a governance account of the same program
}
export async function openProposals3(rpc, multisig, depth = 100) {
  const {slot, accounts} = await many(rpc, [multisig]), a = accounts.get(multisig), team = is3(a, 'Ms') && decodeSquads3(a.data); if (!team) throw Error('That address is not a Squads v3 multisig');
  const last = a.data.readUInt32LE(12), index = []; for (let i = last; i > 0 && index.length < depth; i--) index.push(i); const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const at = index.map(i => pda([S('squad'), base58(multisig), u32(i), S('transaction')], SQUADS3)), got = (await many(rpc, at)).accounts, changed = a.data.readUInt32LE(16), open = [];
  at.forEach((k, n) => { if (!is3(got.get(k), 'MsTransaction')) return; const t = decodeTransaction3(got.get(k).data); if (['draft', 'active', 'approved'].includes(t.status) && index[n] > changed) open.push({index: String(t.index), proposal: k, status: t.status, approvals: t.approvals}); }); // a rule change makes every older proposal unusable
  return {multisig, version: 3, slot, ...team, vault: squads3Vault(multisig, 1), total: String(last), looked: index.length, open};
}
