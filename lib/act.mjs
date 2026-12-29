// Lets a Squads v4 member vote on, cancel, run or create proposals. Everything returned is unsigned.
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {address, uint, now, encode58} from './util.mjs';
import {checked, finalized} from './rpc.mjs';
import {R, W, S, SW, ATA, compile, key, u32, u64, tokenAccount, transferSol} from './build.mjs';
import {parseTx, serializeTx, LIMIT} from './tx.mjs';
import {SQUADS, many, decodeProposal, decodeSquads, squadsPermissions, decodeVaultTransaction, loadedAddresses, transactionAddress, proposalAddress, squadsVault, serializeMessage, pub, pda} from './squads.mjs';
import {recheck, names} from './radius.mjs';
import {SYSTEM, TOKEN, TOKEN22, decodeAccount} from './solana.mjs';
const disc = (k, n) => createHash('sha256').update(`${k}:${n}`).digest().subarray(0, 8), call = (name, accounts, ...args) => ({program: SQUADS, accounts, data: Buffer.concat([disc('global', name), ...args])}), NONE = Buffer.from([0]);
const isKind = (a, n) => !!a && a.owner === SQUADS && a.data.subarray(0, 8).equals(disc('account', n)), BUDGET = 'ComputeBudget111111111111111111111111111111', units = n => ({program: BUDGET, accounts: [], data: Buffer.concat([Buffer.from([2]), u32(n)])});
const CAN = {start: 1, vote: 2, run: 4};

/** The instruction that runs an approved vault transaction, and the lookup tables that can make it smaller. */
export async function runInstruction(rpc, {multisig, proposal, transaction, data, member}) {
  const {message: m} = decodeVaultTransaction(data), loaded = await loadedAddresses(rpc, m), w = m.lookups.reduce((s, l) => s + l.writable.length, 0);
  const metas = [...m.lookups.map(l => R(l.table)), ...m.keys.map((k, j) => ({address: k, writable: j < m.writableSigners || (j >= m.signers && j < m.signers + m.writableOthers)})), ...loaded.map((k, j) => ({address: k, writable: j < w}))];
  return {ix: call('vault_transaction_execute', [R(multisig), W(proposal), R(transaction), S(member), ...metas]), tables: m.lookups.map(l => l.table), message: m, keys: [...m.keys, ...loaded]};
}
/** Legacy when it fits. Otherwise version 0, with addresses taken from lookup tables that already exist. */
export async function fit(rpc, payer, ixs, blockhash, tables = []) {
  try { return compile(payer, ixs, blockhash); } catch (e) { if (!tables.length || !/limit is/.test(e.message)) throw e; }
  const {accounts} = await many(rpc, tables), programs = new Set(ixs.map(i => i.program)), flags = new Map([[payer, {s: true, w: true}]]); for (const ix of ixs) for (const a of ix.accounts) { const f = flags.get(a.address) || {}; flags.set(a.address, {s: !!(f.s || a.signer), w: !!(f.w || a.writable)}); } for (const p of programs) if (!flags.has(p)) flags.set(p, {s: false, w: false});
  const found = new Map(); for (const t of tables) { const d = accounts.get(t).data; for (let i = 0; 88 + 32 * i <= d.length && i < 256; i++) { const k = pub(d, 56 + 32 * i); if (flags.has(k) && !found.has(k) && !flags.get(k).s && !programs.has(k)) found.set(k, {t, i}); } }
  const pick = (s, w) => [...flags].filter(([k, f]) => !found.has(k) && f.s === s && f.w === w).map(([k]) => k), g = [pick(true, true), pick(true, false), pick(false, true), pick(false, false)], keys = g.flat(), used = tables.map(t => { const of = w => [...found].filter(([k, x]) => x.t === t && flags.get(k).w === w); return {t, w: of(true), r: of(false)}; }).filter(x => x.w.length + x.r.length), order = [...keys, ...used.flatMap(x => x.w.map(([k]) => k)), ...used.flatMap(x => x.r.map(([k]) => k))], n = g[0].length + g[1].length;
  const wire = serializeTx({version: 0, header: [n, g[1].length, g[3].length], keys, lifetime: key(blockhash), instructions: ixs.map(ix => ({program: order.indexOf(ix.program), accounts: ix.accounts.map(a => order.indexOf(a.address)), data: ix.data})), lookups: used.map(x => ({table: x.t, writable: x.w.map(([, y]) => y.i), readonly: x.r.map(([, y]) => y.i)})), signatures: Array.from({length: n}, () => Buffer.alloc(64)), mask: null, config: null});
  if (wire.length > LIMIT[0]) throw Error(`That transaction would be ${wire.length} bytes; the limit is ${LIMIT[0]}. Run it in the Squads app instead.`); return wire;
}
const finish = async (rpc, payer, ixs, tables) => { const {value} = await rpc('getLatestBlockhash', [finalized], 'execution'), wire = await fit(rpc, payer, ixs, value.blockhash, tables); parseTx(wire); return wire.toString('base64'); };
async function team(rpc, multisig, member, need, what) { const a = (await many(rpc, [address(multisig)])).accounts.get(multisig); if (!isKind(a, 'Multisig')) throw Error('That address is not a Squads v4 multisig'); const can = squadsPermissions(a.data, address(member)); if (can === null) throw Error('The connected wallet is not a member of this multisig'); if (!(can & need)) throw Error(`The connected wallet is a member, but may not ${what}`); return {...decodeSquads(a.data), can, last: a.data.readBigUInt64LE(78), stale: a.data.readBigUInt64LE(86)}; }

/** approve, reject, cancel or run. `evidence` is what the member read; if any of it changed, approving and running are refused. */
export async function actOnProposal({proposal, member, action, evidence}, rpc = checked) {
  if (!['approve', 'reject', 'cancel', 'run'].includes(action)) throw Error('Unknown action'); const q = (await many(rpc, [address(proposal)])).accounts.get(proposal); if (!isKind(q, 'Proposal')) throw Error('That is not a Squads v4 proposal');
  const p = decodeProposal(q.data), t = await team(rpc, p.multisig, member, action === 'run' ? CAN.run : CAN.vote, action === 'run' ? 'run proposals' : 'vote'), at = transactionAddress(p.multisig, p.index), out = {action, proposal, index: p.index, multisig: p.multisig}, title = `Proposal ${p.index}`;
  if ((action === 'approve' || action === 'run') && evidence?.items?.length) { const r = await recheck(evidence, rpc); if (!r.holds) throw Error(`${r.moved.map(m => m.name || m.subject).join(', ')} changed since you read this. Read it again before you ${action} it.`); }
  if (action === 'approve' || action === 'reject') {
    if (p.status !== 'active') throw Error(`${title} is ${p.status}, so it is not open for votes`); if (BigInt(p.index) <= t.stale) throw Error('The multisig’s rules changed after this proposal, so it can no longer be voted on'); if ((action === 'approve' ? p.approved : p.rejected).includes(member)) throw Error(`You already chose to ${action} it`);
    const left = t.threshold - p.approved.length - 1; return {...out, transaction: await finish(rpc, member, [call(`proposal_${action}`, [R(p.multisig), SW(member), W(proposal)], NONE)]), lines: [action === 'approve' ? `Approve ${title}. ${left > 0 ? `It then needs ${left} more.` : t.timelockSeconds ? 'That is enough approvals. It can run after the delay.' : 'That is enough approvals, so it can run right away.'}` : `Reject ${title}.`]};
  }
  if (p.status !== 'approved') throw Error(`${title} is ${p.status}. Only an approved proposal can be ${action === 'run' ? 'run' : 'cancelled'}.`);
  if (action === 'cancel') { if (p.cancelled.includes(member)) throw Error('You already voted to cancel it'); const left = t.threshold - p.cancelled.length - 1; return {...out, transaction: await finish(rpc, member, [call('proposal_cancel', [R(p.multisig), SW(member), W(proposal)], NONE)]), lines: [`Vote to cancel ${title}. ${left > 0 ? `It then needs ${left} more to cancel.` : 'That is enough, so it can never run.'}`]}; }
  const wait = Number(q.data.readBigInt64LE(49)) + t.timelockSeconds - Date.now() / 1000; if (wait > 0) throw Error(`It cannot run yet. The delay ends in ${wait > 5400 ? `${Math.ceil(wait / 3600)} hours` : `${Math.ceil(wait / 60)} minutes`}.`);
  const a = (await many(rpc, [at])).accounts.get(at);
  if (isKind(a, 'ConfigTransaction')) { if (BigInt(p.index) <= t.stale) throw Error('The multisig’s rules changed after this proposal, so Squads will not run it'); return {...out, transaction: await finish(rpc, member, [call('config_transaction_execute', [W(p.multisig), S(member), W(proposal), R(at), SW(member), R(SYSTEM)])]), lines: [`Run ${title}. It changes the multisig itself.`]}; }
  if (!isKind(a, 'VaultTransaction')) throw Error('Spherica cannot run this kind of proposal. Use the Squads app.');
  const {ix, tables} = await runInstruction(rpc, {multisig: p.multisig, proposal, transaction: at, data: a.data, member}); return {...out, transaction: await finish(rpc, member, [units(1400000), ix], tables), lines: [`Run ${title} now. This cannot be undone.`]};
}

/** A payment from the multisig's vault, as a new proposal. Leave `mint` out for SOL. The creator's own approval is included if they may vote. */
export async function proposePayment({multisig, member, to, amount, mint}, rpc = checked) {
  const t = await team(rpc, multisig, member, CAN.start, 'create proposals'), vault = squadsVault(multisig, 0), n = uint(amount), i = t.last + 1n, at = transactionAddress(multisig, i), proposal = proposalAddress(multisig, i); address(to); if (!n) throw Error('Enter an amount above zero'); if (to === vault) throw Error('That is the multisig’s own vault'); if (to === multisig) throw Error('Do not pay the multisig’s own address: money there is lost. Its vault is ' + vault);
  let ixs, decimals = 9, symbol = 'SOL';
  if (!mint) { const has = BigInt((await rpc('getBalance', [vault, finalized])).value); if (has < n) throw Error('The vault does not hold that much SOL'); ixs = [transferSol(vault, to, n)]; }
  else {
    const m = (await many(rpc, [address(mint)])).accounts.get(mint), d = m && [TOKEN, TOKEN22].includes(m.owner) && decodeAccount({owner: m.owner, executable: false, lamports: 0, data: [m.data.toString('base64'), 'base64']}); if (d?.kind !== 'mint') throw Error('That is not a token'); if (d.extensions.some(e => [1, 4, 9, 14].includes(e.type))) throw Error('This token has special transfer rules. Create the payment in the Squads app.');
    const program = m.owner, from = tokenAccount(vault, mint, program), dest = tokenAccount(to, mint, program), {accounts} = await many(rpc, [from, dest, to]), held = accounts.get(from); decimals = d.decimals; symbol = names[mint] || mint; if (!held || held.data.readBigUInt64LE(64) < n) throw Error('The vault does not hold that much of this token'); if ([TOKEN, TOKEN22].includes(accounts.get(to)?.owner)) throw Error('Enter the receiver’s wallet address, not a token account');
    ixs = [...(accounts.get(dest) ? [] : [{program: ATA, accounts: [SW(vault), W(dest), R(to), R(mint), R(SYSTEM), R(program)], data: Buffer.from([1])}]), {program, accounts: [W(from), R(mint), W(dest), S(vault)], data: Buffer.concat([Buffer.from([12]), u64(n), Buffer.from([decimals])])}];
  }
  const c = parseTx(compile(vault, ixs, SYSTEM)), [s, rs, ro] = c.header, body = serializeMessage({signers: s, writableSigners: s - rs, writableOthers: c.keys.length - s - ro, keys: c.keys, instructions: c.instructions, lookups: []});
  return {proposal, index: String(i), multisig, vault, decimals, symbol, createdAt: now(), needs: t.threshold, transaction: await finish(rpc, member, [call('vault_transaction_create', [W(multisig), W(at), S(member), SW(member), R(SYSTEM)], Buffer.from([0, 0]), u32(body.length), body, NONE), call('proposal_create', [R(multisig), W(proposal), S(member), SW(member), R(SYSTEM)], u64(i), NONE), ...(t.can & CAN.vote ? [call('proposal_approve', [R(multisig), SW(member), W(proposal)], NONE)] : [])]), approves: !!(t.can & CAN.vote)};
}

/** Practice mode only: a 1-of-1 multisig, so one person can try every step. Signed by its one-time create key; the owner still has to sign. */
export async function practiceMultisig(owner, rpc = checked) {
  const {publicKey, privateKey} = generateKeyPairSync('ed25519'), create = encode58(Buffer.from(publicKey.export({format: 'jwk'}).x, 'base64url')), prefix = Buffer.from('multisig'), config = pda([prefix, Buffer.from('program_config')], SQUADS), multisig = pda([prefix, prefix, key(create)], SQUADS);
  const c = (await many(rpc, [config])).accounts.get(config); if (!c) throw Error('This practice network was started without Squads'); const treasury = pub(c.data, 48), {value} = await rpc('getLatestBlockhash', [finalized], 'execution');
  const t = parseTx(compile(address(owner), [call('multisig_create_v2', [R(config), W(treasury), W(multisig), S(create), SW(owner), R(SYSTEM)], NONE, Buffer.from([1, 0]), u32(1), key(owner), Buffer.from([7]), u32(0), NONE, NONE)], value.blockhash));
  t.signatures[t.keys.indexOf(create)] = sign(null, serializeTx(t).subarray(1 + 64 * t.header[0]), privateKey); return {multisig, vault: squadsVault(multisig, 0), treasury, transaction: serializeTx(t).toString('base64')};
}
