// Runs the compiled programs on a real local Solana validator and compares them with the client code.
// Needs solana-test-validator and solana on PATH. All keys are throwaway and local.
import {spawn, execFileSync} from 'node:child_process';
import {generateKeyPairSync, sign as edSign, randomBytes} from 'node:crypto';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {encode58} from '../lib/util.mjs';
import {base58} from '../core.mjs';
import {instruction, decodeState, transition, serializeUnsigned} from '../lib/kernel.mjs';
import {readTransaction, recheck, guard} from '../lib/radius.mjs';
import {parseTx, serializeTx, appendReadonly} from '../lib/tx.mjs';
import {leaf, holdInstruction, CODE, RULES} from '../lib/hold.mjs';
import {TOKEN, SYSTEM} from '../lib/solana.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url))), dir = mkdtempSync(join(tmpdir(), 'sph-chain-'));
const URL_ = 'http://127.0.0.1:8899', PYUSD = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const newKey = () => { const {publicKey, privateKey} = generateKeyPairSync('ed25519'); const pub = Buffer.from(publicKey.export({format: 'jwk'}).x, 'base64url'), seed = Buffer.from(privateKey.export({format: 'jwk'}).d, 'base64url'); return {address: encode58(pub), privateKey, file: [...seed, ...pub]}; };
const payer = newKey(), other = newKey(), hold = newKey(), kernel = newKey(), upgradeKey = join(dir, 'payer.json');
writeFileSync(upgradeKey, JSON.stringify(payer.file), {mode: 0o600}); writeFileSync(join(dir, 'kernel.json'), JSON.stringify(kernel.file), {mode: 0o600});
const so = n => join(root, 'artifacts', n);

let id = 0;
async function raw(method, params = []) { const r = await fetch(URL_, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id: ++id, method, params})}); const j = await r.json(); if (j.error) throw Object.assign(Error(`${method}: ${j.error.message}`), {data: j.error.data}); return j.result; }
// A fresh validator has no timing history yet, so only that one answer is supplied here.
const rpc = async (m, p) => m === 'getRecentPerformanceSamples' ? [{numSlots: 150, samplePeriodSecs: 60}] : raw(m, p.map(x => x && typeof x === 'object' && !Array.isArray(x) && x.commitment ? {...x, commitment: 'confirmed'} : x));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const signWith = (wire, ...signers) => { const t = parseTx(wire); t.signatures = t.keys.slice(0, t.header[0]).map(() => Buffer.alloc(64)); const w = serializeTx(t), msg = t.version === 1 ? w.subarray(0, w.length - 64 * t.header[0]) : w.subarray(1 + 64 * t.header[0]); for (const s of signers) t.signatures[t.keys.indexOf(s.address)] = edSign(null, msg, s.privateKey); return serializeTx(t); };
const blockhash = async () => (await raw('getLatestBlockhash', [{commitment: 'confirmed'}])).value.blockhash;
async function send(wire, ...signers) {
  const tx = signWith(wire, ...signers), s = await raw('sendTransaction', [tx.toString('base64'), {encoding: 'base64', skipPreflight: true}]);
  for (let i = 0; i < 80; i++) { const r = await raw('getTransaction', [s, {commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 1}]); if (r) return {err: r.meta.err, cu: r.meta.computeUnitsConsumed, bytes: tx.length}; await sleep(250); }
  throw Error('Transaction never landed');
}
const custom = r => r.err?.InstructionError?.[1]?.Custom;
function build(version, keys, header, ixs, hash) { return serializeTx({version, header, keys, lifetime: Buffer.from(base58(hash)), instructions: ixs, lookups: [], signatures: Array.from({length: header[0]}, () => Buffer.alloc(64)), mask: version === 1 ? 4 | 8 : null, config: version === 1 ? Buffer.concat([u32(400000), u32(20000000)]) : null}); }
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const results = []; const check = (name, extra = '') => { results.push(name); console.log(`ok ${results.length} - ${name}${extra ? '  # ' + extra : ''}`); };

const validator = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', join(dir, 'ledger'), '--mint', payer.address,
  '--bpf-program', hold.address, so('spherica_hold.so'), '--upgradeable-program', kernel.address, so('spherica_agent_kernel.so'), payer.address,
  ...(process.env.OFFLINE ? [] : ['--url', process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', '--clone', PYUSD, '--clone', USDC])], {stdio: ['ignore', 'ignore', 'inherit']});
try {
  for (let i = 0; ; i++) { try { if ((await raw('getSlot', [{commitment: 'confirmed'}])) > 3) break; } catch {} if (i > 120) throw Error('Validator did not start'); await sleep(500); }

  // ----- agent kernel: compiled Rust against the JavaScript reference -----
  const base = {program: kernel.address, authority: payer.address, id: randomBytes(32).toString('hex')}, genome = randomBytes(32).toString('hex'), z = '0'.repeat(64);
  const state = async () => decodeState(Buffer.from((await raw('getAccountInfo', [instruction({...base, operation: 'initialize', genome}).agent, {commitment: 'confirmed', encoding: 'base64'}])).value.data[0], 'base64'));
  const run = async (o, signer = payer) => send(serializeUnsigned(instruction({...base, ...o}), await blockhash()), signer);
  const pre = newKey(); // prefunded address must still initialize
  { const ix = instruction({...base, operation: 'initialize', genome}); const d = Buffer.concat([u32(2), u64(890880)]);
    assert.equal((await send(build('legacy', [payer.address, ix.agent, SYSTEM], [1, 0, 1], [{program: 2, accounts: [0, 1], data: d}], await blockhash()), payer)).err, null); }
  const init = await run({operation: 'initialize', genome}); assert.equal(init.err, null);
  let s = await state(); assert.deepEqual(s, {authority: payer.address, id: base.id, genome, root: z, sequence: '0', paused: false}); check('kernel initializes at the address the client derives, even when prefunded', `${init.cu} CU`);
  assert.ok((await run({operation: 'initialize', genome})).err); check('kernel refuses a second initialize');
  const step = async o => { const ix = instruction({...base, sequence: s.sequence, root: s.root, ...o}), want = transition(s, ix), r = await run({sequence: s.sequence, root: s.root, ...o}); assert.equal(r.err, null); s = await state(); assert.deepEqual(s, want); return r; };
  const ev = await step({operation: 'evidence', commitment: randomBytes(32).toString('hex')}); check('evidence: validator state equals the JavaScript reference', `${ev.cu} CU`);
  assert.ok((await run({operation: 'evidence', sequence: '0', root: z, commitment: genome})).err); check('kernel rejects a stale sequence and root');
  await step({operation: 'pause'}); assert.ok((await run({operation: 'evidence', sequence: s.sequence, root: s.root, commitment: genome})).err); check('paused agent records nothing');
  await step({operation: 'resume'}); await step({operation: 'evolve', commitment: randomBytes(32).toString('hex')}); check('resume and evolve match the reference');
  { // another signer naming this agent's account
    const ix = instruction({...base, operation: 'evidence', sequence: s.sequence, root: s.root, commitment: genome}); await raw('requestAirdrop', [other.address, 1e9]); await sleep(1500);
    const r = await send(serializeUnsigned({...ix, authority: other.address}, await blockhash()), other); assert.ok(r.err); assert.deepEqual(await state(), s); check('another signer cannot write to the agent'); }

  // ----- hold -----
  const victim = async version => { const ix = instruction({...base, operation: 'evidence', sequence: s.sequence, root: s.root, commitment: randomBytes(32).toString('hex')}); return build(version, [payer.address, ix.agent, kernel.address], [1, 0, 1], [{program: 2, accounts: [0, 1], data: Buffer.from(ix.data, 'hex')}], await blockhash()); };
  for (const version of ['legacy', 0, 1]) {
    const tx = (await victim(version)).toString('base64'), r = await readTransaction({transaction: tx}, rpc);
    assert.equal(r.radius, 1); assert.equal(r.controllers[0].address, payer.address); assert.equal(r.fewestSignatures, 1);
    const g = await guard({transaction: tx, evidence: r.evidence}, hold.address, rpc), res = await send(Buffer.from(g.transaction, 'base64'), payer);
    assert.equal(res.err, null, JSON.stringify(res)); s = await state(); check(`guarded ${version === 'legacy' ? 'legacy' : 'v' + version} transaction lands when nothing moved`, `+${g.addedBytes} bytes, ${res.cu} CU total`);
  }
  // The point of the whole thing: approve, then the program is upgraded, then the approved transaction is sent.
  const tx = (await victim('legacy')).toString('base64'), read = await readTransaction({transaction: tx}, rpc), g = await guard({transaction: tx, evidence: read.evidence}, hold.address, rpc);
  assert.equal((await recheck(read.evidence, rpc)).holds, true);
  execFileSync('solana', ['program', 'deploy', '--url', URL_, '--keypair', upgradeKey, '--program-id', join(dir, 'kernel.json'), so('spherica_agent_kernel.so')], {stdio: 'pipe'}); await sleep(1500);
  const re = await recheck(read.evidence, rpc); assert.equal(re.holds, false); assert.equal(re.moved[0].subject, kernel.address); check('recheck names the program that was upgraded');
  const hash = await blockhash(), swap = w => { const t = parseTx(Buffer.from(w, 'base64')); t.lifetime = Buffer.from(base58(hash)); return serializeTx(t); };
  const blocked = await send(swap(g.transaction), payer); assert.equal(custom(blocked), 2); assert.deepEqual(await state(), s); check('after an upgrade the guarded transaction fails and changes nothing', `${blocked.cu} CU`);
  const naked = await send(swap(tx), payer); assert.equal(naked.err, null); s = await state(); check('the same transaction without a hold still executes against the new code');
  await assert.rejects(guard({transaction: tx, evidence: read.evidence}, hold.address, rpc), /no longer holds/); check('stale evidence cannot be sealed into a new guard');

  const pd = read.evidence.items[0].address, item = async (kind, a) => { const v = (await raw('getAccountInfo', [a, {commitment: 'confirmed', encoding: 'base64'}])).value; return {kind, address: a, owner: v.owner, data: Buffer.from(v.data[0], 'base64')}; };
  const only = async (items, slot, mutate = x => x) => { const t = parseTx(build('legacy', [payer.address, SYSTEM], [1, 0, 1], [{program: 1, accounts: [0, 0], data: Buffer.concat([u32(2), u64(0)])}], await blockhash())); const ix = holdInstruction(hold.address, slot, items); ix.data = mutate(ix.data); return send(appendReadonly(t, [], ix), payer); };
  const slot = await raw('getSlot', [{commitment: 'confirmed'}]), later = slot + 5000;
  const one = await only([await item(CODE, pd)], later); assert.equal(one.err, null);
  assert.equal(custom(await only([await item(CODE, pd)], 1)), 1); check('a passed deadline fails with its own error');
  assert.equal(custom(await only([await item(CODE, pd)], later, d => { d[41] = 2; return d; })), 3); check('an account of the wrong kind is refused');
  assert.ok((await only([await item(CODE, pd)], later, d => d.subarray(0, 41))).err); assert.ok((await only([await item(CODE, pd)], later, d => { d[0] = 9; return d; })).err); check('malformed instructions are refused');
  if (!process.env.OFFLINE) { const r = await only([await item(RULES, PYUSD), await item(RULES, USDC), await item(CODE, pd)], later); assert.equal(r.err, null, JSON.stringify(r)); check('client and program agree on real PYUSD (Token-2022) and USDC mints', `${r.cu} CU for 3 items`); }

  // Approve now, land later: a durable nonce keeps a signed transaction valid indefinitely (the Drift pattern).
  { const nonce = newKey(), RBH = 'SysvarRecentB1ockHashes11111111111111111111', RENT = 'SysvarRent111111111111111111111111111111111', nr = await raw('getMinimumBalanceForRentExemption', [80]);
    const make = build('legacy', [payer.address, nonce.address, SYSTEM, RBH, RENT], [2, 0, 3], [{program: 2, accounts: [0, 1], data: Buffer.concat([u32(0), u64(nr), u64(80), Buffer.from(base58(SYSTEM))])}, {program: 2, accounts: [1, 3, 4], data: Buffer.concat([u32(6), Buffer.from(base58(payer.address))])}], await blockhash());
    assert.equal((await send(make, payer, nonce)).err, null);
    const value = async () => encode58(Buffer.from((await raw('getAccountInfo', [nonce.address, {commitment: 'confirmed', encoding: 'base64'}])).value.data[0], 'base64').subarray(40, 72));
    const waiting = async () => { const ix = instruction({...base, operation: 'evidence', sequence: s.sequence, root: s.root, commitment: randomBytes(32).toString('hex')}); return build('legacy', [payer.address, nonce.address, ix.agent, SYSTEM, RBH, kernel.address], [1, 0, 3], [{program: 3, accounts: [1, 4, 0], data: u32(4)}, {program: 5, accounts: [0, 2], data: Buffer.from(ix.data, 'hex')}], await value()); };
    const t = (await waiting()).toString('base64'), r = await readTransaction({transaction: t}, rpc); assert.equal(r.neverExpires, true);
    const g = await guard({transaction: t, evidence: r.evidence, deadlineSeconds: 5}, hold.address, rpc); assert.equal((await raw('getAccountInfo', [nonce.address, {commitment: 'confirmed', encoding: 'base64'}])).value !== null, true);
    while (await raw('getSlot', [{commitment: 'confirmed'}]) <= g.deadlineSlot + 2) await sleep(500);
    assert.equal(custom(await send(Buffer.from(g.transaction, 'base64'), payer)), 1); assert.deepEqual(await state(), s);
    const later = await send(await waiting(), payer); assert.equal(later.err, null); s = await state();
    check('a signed transaction on a durable nonce is dead after its hold deadline'); }

  // A mint whose rules change
  const mint = newKey(), rent = await raw('getMinimumBalanceForRentExemption', [82]);
  const mk = build('legacy', [payer.address, mint.address, SYSTEM, TOKEN], [2, 0, 2], [{program: 2, accounts: [0, 1], data: Buffer.concat([u32(0), u64(rent), u64(82), Buffer.from(base58(TOKEN))])}, {program: 3, accounts: [1], data: Buffer.concat([Buffer.from([20, 6]), Buffer.from(base58(payer.address)), Buffer.from([1]), Buffer.from(base58(payer.address))])}], await blockhash());
  assert.equal((await send(mk, payer, mint)).err, null); const before = await item(RULES, mint.address); assert.equal((await only([before], later)).err, null);
  const setAuth = build('legacy', [payer.address, mint.address, TOKEN], [1, 0, 1], [{program: 2, accounts: [1, 0], data: Buffer.concat([Buffer.from([6, 1, 1]), Buffer.from(base58(other.address))])}], await blockhash());
  assert.equal((await send(setAuth, payer)).err, null); assert.equal(custom(await only([before], later)), 2); check('a changed freeze authority breaks the hold');
  assert.notDeepEqual(leaf(before), leaf(await item(RULES, mint.address)));
  console.log(`# hold alone, one item: ${one.cu - 150} CU, ${one.bytes} byte transaction`);
  console.log(`\n${results.length} chain checks passed on ${(await raw('getVersion'))['solana-core']}`);
} finally { validator.kill('SIGKILL'); await sleep(300); rmSync(dir, {recursive: true, force: true}); }
