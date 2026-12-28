// Would an approved Squads v4 proposal run today? Asks the RPC for a trial run. Nothing is signed or sent.
import {createHash} from 'node:crypto';
import {checked, finalized} from './rpc.mjs';
import {encode58, address} from './util.mjs';
import {compile, R, W, S} from './build.mjs';
import {SQUADS, many, decodeProposal, decodeVaultTransaction, loadedAddresses, transactionAddress} from './squads.mjs';
import {SYSTEM} from './solana.mjs';
const disc = (k, n) => createHash('sha256').update(`${k}:${n}`).digest().subarray(0, 8), LOADER = 'BPFLoaderUpgradeab1e11111111111111111111111';
export async function trialRun(proposal, rpc = checked) {
  address(proposal); const q = (await many(rpc, [proposal])).accounts.get(proposal); if (q?.owner !== SQUADS || !q.data.subarray(0, 8).equals(disc('account', 'Proposal'))) throw Error('That is not a Squads v4 proposal');
  const p = decodeProposal(q.data), unknown = why => ({proposal, runs: null, why}); if (p.status !== 'approved') return unknown(`It is ${p.status}, so it cannot run yet`);
  const at = transactionAddress(p.multisig, p.index), {accounts} = await many(rpc, [at, p.multisig]), a = accounts.get(at), d = accounts.get(p.multisig)?.data; if (!a || !d) return {proposal, runs: false, why: 'Its contents are gone'};
  if (!a.data.subarray(0, 8).equals(disc('account', 'VaultTransaction'))) return unknown('Only single vault transactions can be tried here');
  const {message: m} = decodeVaultTransaction(a.data), loaded = await loadedAddresses(rpc, m), keys = [...m.keys, ...loaded];
  // An upgrade needs its uploaded code. Say which program and whether that code is still there.
  const upgrades = m.instructions.filter(i => keys[i.program] === LOADER && i.data.length >= 4 && i.data.readUInt32LE(0) === 3).map(i => ({program: keys[i.accounts[1]], buffer: keys[i.accounts[2]]})); if (upgrades.length) { const b = (await many(rpc, upgrades.map(u => u.buffer), {offset: 0, length: 4})).accounts; for (const u of upgrades) u.codeStillThere = !!b.get(u.buffer); }
  let o = 94; o += 1 + (d[o] ? 32 : 0) + 1; const n = d.readUInt32LE(o), can = []; for (let i = 0; i < n; i++) if (d[o + 36 + 33 * i] & 4) can.push(encode58(d.subarray(o + 4 + 33 * i, o + 36 + 33 * i))); // members allowed to run proposals
  const money = (await rpc('getMultipleAccounts', [can.slice(0, 100), {...finalized, encoding: 'base64', dataSlice: {offset: 0, length: 0}}])).value, who = can.find((_, i) => money[i]?.owner === SYSTEM && Number(money[i].lamports) > 5e6); if (!who) return {...unknown('No member who may run it has SOL for fees'), upgrades};
  const w = m.lookups.reduce((s, l) => s + l.writable.length, 0), metas = [...m.lookups.map(l => R(l.table)), ...m.keys.map((k, j) => ({address: k, writable: j < m.writableSigners || (j >= m.signers && j < m.signers + m.writableOthers)})), ...loaded.map((k, j) => ({address: k, writable: j < w}))]; let wire;
  try { wire = compile(who, [{program: 'ComputeBudget111111111111111111111111111111', accounts: [], data: Buffer.from([2, 0xc0, 0x5c, 0x15, 0])}, {program: SQUADS, accounts: [R(p.multisig), W(proposal), R(at), S(who), ...metas], data: disc('global', 'vault_transaction_execute')}], SYSTEM); } catch { return {...unknown('It is too large for a trial run'), upgrades}; }
  const r = (await rpc('simulateTransaction', [wire.toString('base64'), {encoding: 'base64', commitment: 'confirmed', sigVerify: false, replaceRecentBlockhash: true}], 'execution')).value;
  return {proposal, runs: r.err === null, why: r.err === null ? 'A trial run on the current chain succeeded' : 'A trial run on the current chain failed', error: r.err, upgrades, lastLogs: (r.logs || []).slice(-3)};
}
