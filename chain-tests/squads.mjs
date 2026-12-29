// Runs Hold inside a real Squads v4 vault proposal on a local validator.
// The Squads program and its config account are cloned read-only from mainnet. All keys are throwaway and local.
import {spawn, execFileSync} from 'node:child_process';
import {createHash, generateKeyPairSync, sign as edSign, randomBytes} from 'node:crypto';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {encode58} from '../lib/util.mjs';
import {base58} from '../core.mjs';
import {instruction, decodeState, transition, onCurve} from '../lib/kernel.mjs';
import {readTransaction, readAddress, recheck, guard, squadsVault} from '../lib/radius.mjs';
import {parseTx, serializeTx} from '../lib/tx.mjs';
import {decodeVaultTransaction, decodeProposal} from '../lib/squads.mjs';
import {leaf, holdInstruction, CODE} from '../lib/hold.mjs';
import {SYSTEM} from '../lib/solana.mjs';

const SQUADS = 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf', URL_ = 'http://127.0.0.1:8899';
const root = dirname(dirname(fileURLToPath(import.meta.url))), dir = mkdtempSync(join(tmpdir(), 'sph-squads-'));
const so = n => join(root, 'artifacts', n), sleep = ms => new Promise(r => setTimeout(r, ms));
const K = s => Buffer.from(base58(s)), u8 = n => Buffer.from([n]), u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const newKey = () => { const {publicKey, privateKey} = generateKeyPairSync('ed25519'), pub = Buffer.from(publicKey.export({format: 'jwk'}).x, 'base64url'), seed = Buffer.from(privateKey.export({format: 'jwk'}).d, 'base64url'); return {address: encode58(pub), privateKey, file: [...seed, ...pub]}; };
function pda(...seeds) { for (let bump = 255; bump >= 0; bump--) { const h = createHash('sha256').update(Buffer.concat([...seeds.map(s => Buffer.from(s)), u8(bump), K(SQUADS), Buffer.from('ProgramDerivedAddress')])).digest(); if (!onCurve(h)) return encode58(h); } throw Error('No address'); }

const payer = newKey(), second = newKey(), third = newKey(), createKey = newKey(), hold = newKey(), kernel = newKey();
writeFileSync(join(dir, 'payer.json'), JSON.stringify(payer.file), {mode: 0o600}); writeFileSync(join(dir, 'kernel.json'), JSON.stringify(kernel.file), {mode: 0o600});
const config = pda('multisig', 'program_config'), multisig = pda('multisig', 'multisig', K(createKey.address)), vault = squadsVault(multisig, 0);
const txPda = i => pda('multisig', K(multisig), 'transaction', u64(i)), proposalPda = i => pda('multisig', K(multisig), 'transaction', u64(i), 'proposal');

let id = 0;
async function raw(method, params = []) { const r = await fetch(URL_, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id: ++id, method, params})}), j = await r.json(); if (j.error) throw Error(`${method}: ${j.error.message}`); return j.result; }
// A fresh validator has no timing history yet, so only that one answer is supplied here.
const rpc = async (m, p) => m === 'getRecentPerformanceSamples' ? [{numSlots: 150, samplePeriodSecs: 60}] : raw(m, p.map(x => x && typeof x === 'object' && !Array.isArray(x) && x.commitment ? {...x, commitment: 'confirmed'} : x));
const account = async a => { const v = (await raw('getAccountInfo', [a, {commitment: 'confirmed', encoding: 'base64'}])).value; return v && {owner: v.owner, data: Buffer.from(v.data[0], 'base64')}; };
const slotNow = () => raw('getSlot', [{commitment: 'confirmed'}]);

// Orders accounts the way Solana and Squads both require: writable signers, signers, writable, readonly.
function compile(feePayer, ixs) {
  const m = new Map([[feePayer, {s: true, w: true}]]);
  for (const ix of ixs) { for (const a of ix.accounts) { const e = m.get(a.address) || {s: false, w: false}; m.set(a.address, {s: e.s || !!a.signer, w: e.w || !!a.writable}); } if (!m.has(ix.program)) m.set(ix.program, {s: false, w: false}); }
  const e = [...m], pick = (s, w) => e.filter(([, v]) => v.s === s && v.w === w).map(([k]) => k), g = [pick(true, true), pick(true, false), pick(false, true), pick(false, false)], keys = g.flat();
  return {keys, ws: g[0].length, rs: g[1].length, wn: g[2].length, rn: g[3].length, ixs: ixs.map(ix => ({program: keys.indexOf(ix.program), accounts: ix.accounts.map(a => keys.indexOf(a.address)), data: ix.data}))};
}
const wireTx = (feePayer, ixs, hash) => { const c = compile(feePayer, ixs); return serializeTx({version: 'legacy', header: [c.ws + c.rs, c.rs, c.rn], keys: c.keys, lifetime: K(hash), instructions: c.ixs, lookups: [], signatures: Array.from({length: c.ws + c.rs}, () => Buffer.alloc(64)), mask: null, config: null}); };
async function send(ixs, ...signers) {
  const t = parseTx(wireTx(signers[0].address, ixs, (await raw('getLatestBlockhash', [{commitment: 'confirmed'}])).value.blockhash)), msg = serializeTx(t).subarray(1 + 64 * t.header[0]);
  for (const s of signers) t.signatures[t.keys.indexOf(s.address)] = edSign(null, msg, s.privateKey);
  const tx = serializeTx(t); assert.ok(tx.length <= 1232, `transaction is ${tx.length} bytes`);
  const s = await raw('sendTransaction', [tx.toString('base64'), {encoding: 'base64', skipPreflight: true}]);
  for (let i = 0; i < 80; i++) { const r = await raw('getTransaction', [s, {commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 1}]); if (r) return {err: r.meta.err, cu: r.meta.computeUnitsConsumed, bytes: tx.length, logs: r.meta.logMessages}; await sleep(250); }
  throw Error('Transaction never landed');
}
const custom = r => r.err?.InstructionError?.[1]?.Custom, fine = r => { assert.equal(r.err, null, JSON.stringify([r.err, r.logs], null, 1)); return r; };
const R = address => ({address}), W = address => ({address, writable: true}), S = address => ({address, signer: true}), SW = address => ({address, signer: true, writable: true});
const anchor = name => createHash('sha256').update('global:' + name).digest().subarray(0, 8), squads = (name, accounts, ...args) => ({program: SQUADS, accounts, data: Buffer.concat([anchor(name), ...args])}), NONE = u8(0);

// ----- what a multisig team would build -----
const inner = ixs => { const c = compile(vault, ixs); return {c, bytes: Buffer.concat([u8(c.ws + c.rs), u8(c.ws), u8(c.wn), u8(c.keys.length), ...c.keys.map(K), u8(c.ixs.length), ...c.ixs.flatMap(i => [u8(i.program), u8(i.accounts.length), Buffer.from(i.accounts), u16(i.data.length), i.data]), u8(0)])}; };
const createIxs = (i, ixs, who) => { const {bytes} = inner(ixs); return [
  squads('vault_transaction_create', [W(multisig), W(txPda(i)), S(who), SW(who), R(SYSTEM)], u8(0), u8(0), u32(bytes.length), bytes, NONE),
  squads('proposal_create', [R(multisig), W(proposalPda(i)), S(who), SW(who), R(SYSTEM)], u64(i), u8(0))]; };
const approveIx = (i, who) => squads('proposal_approve', [R(multisig), SW(who), W(proposalPda(i))], NONE);
const executeIx = (i, ixs, who, swap = a => a) => { const {c} = inner(ixs); return squads('vault_transaction_execute', [R(multisig), W(proposalPda(i)), R(txPda(i)), S(who), ...c.keys.map((k, j) => ({address: swap(k), writable: j < c.ws || (j >= c.ws + c.rs && j < c.ws + c.rs + c.wn)}))]); };
let index = 0;
async function propose(ixs) { const i = ++index, created = fine(await send(createIxs(i, ixs, payer.address), payer)); fine(await send([approveIx(i, payer.address)], payer)); fine(await send([approveIx(i, second.address)], second)); return {i, ixs, bytes: created.bytes}; }
const execute = (p, swap) => send([executeIx(p.i, p.ixs, third.address, swap)], third);

const asIx = k => ({program: k.program, accounts: k.accounts, data: Buffer.from(k.data, 'hex')});
const holdIx = (items, deadline) => { const h = holdInstruction(hold.address, deadline, items); return {program: h.program, accounts: h.accounts.map(R), data: h.data}; };
const decodeSquadsStatus = a => decodeProposal(a.data).status;
const results = [], check = (name, extra = '') => { results.push(name); console.log(`ok ${results.length} - ${name}${extra ? '  # ' + extra : ''}`); };

const validator = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', join(dir, 'ledger'), '--mint', payer.address,
  '--bpf-program', hold.address, so('spherica_hold.so'), '--upgradeable-program', kernel.address, so('spherica_agent_kernel.so'), payer.address,
  '--url', process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', '--clone-upgradeable-program', SQUADS, '--clone', config], {stdio: ['ignore', 'ignore', 'inherit']});
try {
  for (let i = 0; ; i++) { try { if ((await slotNow()) > 3) break; } catch {} if (i > 180 || validator.exitCode !== null) throw Error('Validator did not start'); await sleep(500); }
  const cfg = (await account(config)).data, treasury = encode58(cfg.subarray(48, 80));
  for (const a of [second.address, third.address, vault, treasury]) await raw('requestAirdrop', [a, 10e9]); await sleep(1500);
  const members = [payer, second, third].map(m => Buffer.concat([K(m.address), u8(7)]));
  fine(await send([squads('multisig_create_v2', [R(config), W(treasury), W(multisig), S(createKey.address), SW(payer.address), R(SYSTEM)], NONE, u16(2), u32(3), ...members, u32(0), NONE, NONE)], payer, createKey));
  check('the real Squads program creates a 2-of-3 multisig');

  // The vault owns an agent on an upgradeable program, so every step below needs a proposal.
  const base = {program: kernel.address, authority: vault, id: randomBytes(32).toString('hex')}, agent = instruction({...base, operation: 'initialize', genome: '1'.repeat(64)}).agent;
  const state = async () => decodeState((await account(agent)).data), note = s => asIx(instruction({...base, operation: 'evidence', sequence: s.sequence, root: s.root, commitment: randomBytes(32).toString('hex')}));
  fine(await execute(await propose([asIx(instruction({...base, operation: 'initialize', genome: '1'.repeat(64)}))]))); let s = await state(); assert.equal(s.authority, vault);
  check('a proposal without a hold executes through the vault');

  // Read the vault's instructions as if they were a transaction, then seal that reading into the proposal.
  const reading = async ixs => readTransaction({transaction: wireTx(vault, ixs, SYSTEM).toString('base64')}, rpc);
  const sealed = async (ixs, slots) => { const r = await reading(ixs), items = []; for (const e of r.evidence.items) { const a = await account(e.address), it = {kind: e.kind, address: e.address, owner: a.owner, data: a.data}; assert.equal(leaf(it).toString('hex'), e.leaf); items.push(it); } return {r, items, ixs: [holdIx(items, (await slotNow()) + slots), ...ixs]}; };

  const plainIx = note(s), good = await sealed([plainIx], 5000); assert.equal(good.r.radius, 1); assert.equal(good.items[0].kind, CODE);
  const plainSize = wireTx(payer.address, createIxs(99, [plainIx], payer.address), SYSTEM).length, p1 = await propose(good.ixs), e1 = fine(await execute(p1)), want = transition(s, {...instruction({...base, operation: 'evidence', sequence: s.sequence, root: s.root, commitment: plainIx.data.subarray(41).toString('hex')})});
  s = await state(); assert.deepEqual(s, want); check('a proposal with a hold inside executes when nothing moved', `+${p1.bytes - plainSize} bytes, ${e1.cu} CU to execute`);

  // What a signer sees: a vote names only Squads, so the app must look inside the proposal.
  const vote = i => wireTx(second.address, [approveIx(i, second.address)], SYSTEM).toString('base64');
  const peek = async (i, ixs) => { const list = createIxs(i, ixs, payer.address); index = i; fine(await send(list, payer)); return readTransaction({transaction: vote(i)}, rpc); };
  const seen = await peek(index + 1, [note(s)]);
  assert.equal(seen.radius, 1); assert.equal(seen.controllers[0].controls[0].address, kernel.address); assert.equal(seen.unresolved.length, 0); assert.equal(seen.proposals[0].status, 'active'); assert.equal(seen.proposals[0].threshold, 2);
  check('reading a vote shows the program the vault will run, and who can replace it');
  const team = await readAddress(multisig, rpc); assert.equal(team.open[0].index, String(index)); assert.deepEqual((await readAddress(team.open[0].proposal, rpc)).evidence.items, seen.evidence.items); check('the multisig lists the waiting proposal, and reading it by address agrees');
  await assert.rejects(guard({transaction: vote(index), evidence: seen.evidence}, hold.address, rpc), /already exists/); check('a hold is refused on a vote, where it would protect nothing');

  // The app's own path: read a transaction that creates a proposal, hold it, sign, approve, run.
  { const i = ++index, unsigned = wireTx(payer.address, createIxs(i, [note(s)], payer.address), (await raw('getLatestBlockhash', [{commitment: 'confirmed'}])).value.blockhash).toString('base64');
    const r = await readTransaction({transaction: unsigned}, rpc); assert.equal(r.radius, 1); assert.equal(r.createsProposal, true);
    const g = await guard({transaction: unsigned, evidence: r.evidence, deadlineSeconds: 3600}, hold.address, rpc); assert.equal(g.insideProposal, true);
    const t = parseTx(Buffer.from(g.transaction, 'base64')), msg = serializeTx(t).subarray(65); t.signatures[0] = edSign(null, msg, payer.privateKey);
    await raw('sendTransaction', [serializeTx(t).toString('base64'), {encoding: 'base64', preflightCommitment: 'confirmed'}]); for (let n = 0; n < 60 && !(await account(proposalPda(i))); n++) await sleep(250);
    fine(await send([approveIx(i, payer.address)], payer)); fine(await send([approveIx(i, second.address)], second));
    const stored = decodeVaultTransaction((await account(txPda(i))).data).message, run = () => send([squads('vault_transaction_execute', [R(multisig), W(proposalPda(i)), R(txPda(i)), S(third.address), ...stored.keys.map((k, j) => ({address: k, writable: j < stored.writableSigners || (j >= stored.signers && j < stored.signers + stored.writableOthers)}))])], third);
    assert.equal(stored.instructions.length, 2); assert.equal(stored.keys[stored.instructions[0].program], hold.address);
    fine(await run()); s = await state(); check('a proposal held by the app itself lands, passes the vote and runs', `+${g.addedBytes} bytes`); }

  // Approve both, upgrade the program, then execute both. This is the case Hold exists for.
  const guarded = await sealed([note(s)], 5000), a = await propose(guarded.ixs), b = await propose([note(s)]);
  assert.equal((await recheck(guarded.r.evidence, rpc)).holds, true);
  execFileSync('solana', ['program', 'deploy', '--url', URL_, '--keypair', join(dir, 'payer.json'), '--program-id', join(dir, 'kernel.json'), so('spherica_agent_kernel.so')], {stdio: 'pipe'}); await sleep(1500);
  const blocked = await execute(a); assert.equal(custom(blocked), 2, JSON.stringify(blocked)); assert.deepEqual(await state(), s);
  check('approved, then upgraded: the held proposal fails and changes nothing', `${blocked.cu} CU`);
  assert.equal(custom(await execute(a)), 2); check('trying again does not help');
  fine(await execute(b)); s = await state(); check('the same proposal without a hold runs the replaced code');

  const late = await sealed([note(s)], 12), c = await propose(late.ixs); while (await slotNow() <= Number(late.ixs[0].data.readBigUInt64LE(1)) + 2) await sleep(400);
  assert.equal(custom(await execute(c)), 1); assert.deepEqual(await state(), s); check('an approved proposal is dead after its deadline');

  const d = await propose((await sealed([note(s)], 5000)).ixs), pd = good.items[0].address;
  const tampered = await execute(d, k => k === pd ? config : k); assert.ok(tampered.err); assert.notEqual(custom(tampered), 2); assert.deepEqual(await state(), s);
  fine(await execute(d)); s = await state(); check('whoever executes cannot swap what the hold looks at', `Squads refuses with error ${custom(tampered)}`);

  // A proposal uploaded first and created from the upload.
  { const i = ++index, me = payer.address, bytes = inner([note(s)]).bytes, buf = pda('multisig', K(multisig), 'transaction_buffer', K(me), u8(0)), cut = 60;
    fine(await send([squads('transaction_buffer_create', [R(multisig), W(buf), S(me), SW(me), R(SYSTEM)], u8(0), u8(0), createHash('sha256').update(bytes).digest(), u16(bytes.length), u32(cut), bytes.subarray(0, cut))], payer));
    const ix = squads('vault_transaction_create_from_buffer', [W(multisig), W(txPda(i)), S(me), SW(me), R(SYSTEM), W(buf), SW(me)], u8(0), u8(0), u32(6), Buffer.alloc(6), NONE), look = async () => readTransaction({transaction: wireTx(me, [ix], SYSTEM).toString('base64')}, rpc);
    assert.match((await look()).unresolved[0].reason, /not complete/); fine(await send([squads('transaction_buffer_extend', [R(multisig), W(buf), S(me)], u32(bytes.length - cut), bytes.subarray(cut))], payer));
    const r = await look(); assert.equal(r.unresolved.length, 0, JSON.stringify(r.unresolved)); assert.deepEqual(r.proposals[0].calls.map(c => c.address), [kernel.address]); fine(await send([ix], payer)); assert.ok(await account(txPda(i))); check('a proposal uploaded in pieces is read from the upload'); }

  // A batch: several vault transactions under one vote.
  { const i = ++index, item = n => pda('multisig', K(multisig), 'transaction', u64(i), 'batch_transaction', u32(n)), me = payer.address, one = [note(s)], two = [{program: SYSTEM, accounts: [SW(vault), W(third.address)], data: Buffer.concat([u32(2), u64(1000)])}];
    fine(await send([squads('batch_create', [W(multisig), W(txPda(i)), S(me), SW(me), R(SYSTEM)], u8(0), NONE), squads('proposal_create', [R(multisig), W(proposalPda(i)), S(me), SW(me), R(SYSTEM)], u64(i), u8(1))], payer));
    for (const [n, ixs] of [[1, one], [2, two]]) { const b = inner(ixs).bytes; fine(await send([squads('batch_add_transaction', [R(multisig), R(proposalPda(i)), W(txPda(i)), W(item(n)), S(me), SW(me), R(SYSTEM)], u8(0), u32(b.length), b)], payer)); }
    fine(await send([squads('proposal_activate', [R(multisig), SW(me), W(proposalPda(i))])], payer)); const r = await readTransaction({transaction: vote(i)}, rpc);
    assert.equal(r.unresolved.length, 0, JSON.stringify(r.unresolved)); assert.equal(r.proposals[0].kind, 'batch'); assert.deepEqual(r.proposals[0].calls.map(c => c.address), [kernel.address, SYSTEM]); assert.equal(r.radius, 1); check('a vote on a batch shows everything the batch would run'); }

  // Watching a whole multisig: opened, approved, code replaced underneath, run.
  { const {WatchStore} = await import('../lib/watch.mjs'), store = new WatchStore(join(dir, 'w'), rpc), hear = async () => (await store.checkAll()).alerts.flatMap(a => a.messages); await store.add({name: 'team', reading: await readAddress(multisig, rpc)}); assert.deepEqual(await hear(), []);
    const i = ++index, ixs = [note(s)]; fine(await send(createIxs(i, ixs, payer.address), payer)); const opened = await hear(); assert.equal(opened.length, 1); assert.match(opened[0], new RegExp(`Proposal ${i} was opened\\. It runs .*1 party can change`));
    fine(await send([approveIx(i, payer.address)], payer)); assert.deepEqual(await hear(), []); fine(await send([approveIx(i, second.address)], second)); assert.match((await hear()).join(), new RegExp(`Proposal ${i} has enough approvals and can run now`));
    execFileSync('solana', ['program', 'deploy', '--url', URL_, '--keypair', join(dir, 'payer.json'), '--program-id', join(dir, 'kernel.json'), so('spherica_agent_kernel.so')], {stdio: 'pipe'}); await sleep(1500); const warned = await hear(); assert.ok(warned.some(m => m.includes(`changed while proposal ${i} is waiting`)), JSON.stringify(warned)); assert.deepEqual(await hear(), []);
    fine(await execute({i, ixs})); s = await state(); assert.deepEqual(await hear(), [`Proposal ${i} was executed.`]); check('watching a multisig reports a proposal opened, approved, changed underneath and run, each once'); }

  // Members act from Spherica itself: propose a payment with a hold inside, vote, run, reject, cancel.
  { const {actOnProposal, proposePayment} = await import('../lib/act.mjs'), P = payer.address, Q = second.address , to = newKey().address, sol = async a => (await raw('getBalance', [a, {commitment: 'confirmed'}])).value;
    const push = async (b64, who) => { const t = parseTx(Buffer.from(b64, 'base64')), w = serializeTx(t).subarray(1 + 64 * t.header[0]); assert.deepEqual(t.keys.slice(0, t.header[0]), [who.address]); t.signatures[0] = edSign(null, w, who.privateKey); const id = await raw('sendTransaction', [serializeTx(t).toString('base64'), {encoding: 'base64', skipPreflight: true}]); for (let i = 0; i < 80; i++) { const r = await raw('getTransaction', [id, {commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 1}]); if (r) return {err: r.meta.err, logs: r.meta.logMessages}; await sleep(250); } throw Error('never landed'); };
    const act = (proposal, who, action, evidence) => actOnProposal({proposal, member: who.address, action, evidence}, rpc), go = async (...a) => fine(await push((await act(...a)).transaction, a[1]));
    const pay = await proposePayment({multisig, member: P, to, amount: '1500000000'}, rpc); index = Number(pay.index); const seen = await readTransaction({transaction: pay.transaction}, rpc); assert.equal(seen.createsProposal, true); assert.equal(seen.unresolved.length, 0);
    fine(await push(pay.transaction, payer)); await assert.rejects(act(pay.proposal, payer, 'approve'), /already chose/); await assert.rejects(act(pay.proposal, second, 'run'), /is active/); const last = await act(pay.proposal, second, 'approve'); assert.match(last.lines[0], /run right away/); fine(await push(last.transaction, second)); assert.equal(await sol(to), 0); await go(pay.proposal, third, 'run'); assert.equal(await sol(to), 1500000000); assert.equal(decodeSquadsStatus(await account(pay.proposal)), 'executed'); check('a payment is proposed, approved and run entirely from Spherica');
    const no = await proposePayment({multisig, member: P, to, amount: '1000'}, rpc); index = Number(no.index); fine(await push(no.transaction, payer)); await go(no.proposal, second, 'reject'); await go(no.proposal, third, 'reject'); assert.equal(decodeSquadsStatus(await account(no.proposal)), 'rejected'); await assert.rejects(act(no.proposal, third, 'approve'), /is rejected/);
    const off = await proposePayment({multisig, member: Q, to, amount: '1000'}, rpc); index = Number(off.index); fine(await push(off.transaction, second)); await go(off.proposal, payer, 'approve'); assert.match((await act(off.proposal, payer, 'cancel')).lines[0], /needs 1 more/); await go(off.proposal, payer, 'cancel'); await assert.rejects(act(off.proposal, payer, 'cancel'), /already voted/); await go(off.proposal, second, 'cancel'); assert.equal(decodeSquadsStatus(await account(off.proposal)), 'cancelled'); await assert.rejects(act(off.proposal, third, 'run'), /cancelled/); check('rejecting and cancelling from Spherica end a proposal');
    const stranger = newKey(); for (const f of [() => act(off.proposal, stranger, 'approve'), () => proposePayment({multisig, member: stranger.address, to, amount: '1'}, rpc)]) await assert.rejects(f(), /not a member/); await assert.rejects(proposePayment({multisig, member: P, to, amount: '99000000000000'}, rpc), /does not hold/); await assert.rejects(proposePayment({multisig, member: P, to: multisig, amount: '1'}, rpc), /money there is lost/); await assert.rejects(proposePayment({multisig, member: P, to: vault, amount: '1'}, rpc), /own vault/);
    const usd = newKey(), TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', {createTokenAccount, tokenAccount, token} = await import('../lib/build.mjs'), rent = await raw('getMinimumBalanceForRentExemption', [82]);
    fine(await send([{program: SYSTEM, accounts: [SW(P), SW(usd.address)], data: Buffer.concat([u32(0), u64(rent), u64(82), K(TOKEN)])}, {program: TOKEN, accounts: [W(usd.address)], data: Buffer.concat([Buffer.from([20, 6]), K(P), Buffer.from([1]), K(P)])}, createTokenAccount(P, vault, usd.address), token(7, [W(usd.address), W(tokenAccount(vault, usd.address)), S(P)], 5000000)], payer, usd));
    const coin = await proposePayment({multisig, member: P, to, amount: '2500000', mint: usd.address}, rpc), r = await readTransaction({transaction: coin.transaction}, rpc); assert.equal(r.radius, 1); assert.equal(r.controllers[0].controls[0].can, 'freeze accounts'); const g = await guard({transaction: coin.transaction, evidence: r.evidence, deadlineSeconds: 604800}, hold.address, rpc); assert.equal(g.insideProposal, true); index = Number(coin.index); fine(await push(g.transaction, payer)); const read = await readAddress(coin.proposal, rpc); await go(coin.proposal, second, 'approve', read.evidence);
    const setAuthority = to => send([{program: TOKEN, accounts: [W(usd.address), S(P)], data: Buffer.concat([Buffer.from([6, 1, 1]), K(to)])}], payer); fine(await setAuthority(Q)); await assert.rejects(act(coin.proposal, third, 'run', read.evidence), /changed since you read this/); const forced = await push((await act(coin.proposal, third, 'run')).transaction, third); assert.equal(custom(forced), 2, 'the hold itself must stop it'); assert.equal(await account(tokenAccount(to, usd.address)), null); check('a held token payment is stopped twice when a token rule changes: by Spherica, then by the hold'); }

  // Approve under 2 of 3, raise the bar to 3 of 3, then run the old approval. A second one is approved by nobody new and must not run.
  { const me = payer.address, old = await propose([note(s)]), half = ++index; fine(await send(createIxs(half, [note(s)], me), payer)); fine(await send([approveIx(half, me)], payer));
    const i = ++index; fine(await send([squads('config_transaction_create', [W(multisig), W(txPda(i)), S(me), SW(me), R(SYSTEM)], u32(1), u8(2), u16(3), NONE), squads('proposal_create', [R(multisig), W(proposalPda(i)), S(me), SW(me), R(SYSTEM)], u64(i), u8(0)), approveIx(i, me)], payer)); fine(await send([approveIx(i, second.address)], second));
    fine(await send([squads('config_transaction_execute', [W(multisig), S(me), W(proposalPda(i)), R(txPda(i)), SW(me), R(SYSTEM)])], payer));
    const team = await readAddress(multisig, rpc); assert.equal(team.threshold, 3); const waiting = team.open.find(p => p.index === String(old.i)); assert.equal(waiting.status, 'approved'); assert.equal(waiting.approvals, 2); assert.ok(!team.open.some(p => p.index === String(half)));
    assert.ok((await send([approveIx(half, second.address)], second)).err); fine(await execute(old)); s = await state(); check('a proposal approved by 2 still runs after the multisig starts requiring 3'); }

  // Room: how many separate programs can one hold cover before a legacy transaction is full?
  const fake = n => Array.from({length: n}, () => ({kind: CODE, address: newKey().address, owner: good.items[0].owner, data: good.items[0].data})), size = n => { const ixs = [holdIx(fake(n), 1), plainIx]; return {create: wireTx(payer.address, createIxs(99, ixs, payer.address), SYSTEM).length, execute: wireTx(third.address, [executeIx(99, ixs, third.address)], SYSTEM).length}; };
  let max = 1; while (max < 48 && Math.max(size(max + 1).create, size(max + 1).execute) <= 1232) max++;
  console.log(`# a hold in this proposal covers at most ${max} programs without lookup tables: ${size(max).create} bytes to create, ${size(max).execute} to execute`);
  console.log(`\n${results.length} Squads checks passed on ${(await raw('getVersion'))['solana-core']}`);
} finally { validator.kill('SIGKILL'); await sleep(300); rmSync(dir, {recursive: true, force: true}); }
