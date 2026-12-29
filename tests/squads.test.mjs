import test from 'node:test'; import assert from 'node:assert/strict'; import {readFileSync, mkdtempSync, rmSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path';
import {SQUADS, parseMessage, serializeMessage, decodeVaultTransaction, decodeProposal, instructionName, proposalAddress, transactionAddress} from '../lib/squads.mjs';
import {readTransaction, readAddress, guard} from '../lib/radius.mjs'; import {parseTx, serializeTx} from '../lib/tx.mjs'; import {LOADER3} from '../lib/hold.mjs'; import {encode58} from '../lib/util.mjs';
import {WatchStore} from '../lib/watch.mjs'; import {handle} from '../sdk/mcp.mjs';
const fx = JSON.parse(readFileSync(new URL('./fixtures/squads.json', import.meta.url))), M = fx.multisig, P = proposalAddress(M, 66), T = transactionAddress(M, 66), K = n => encode58(Buffer.alloc(32, n));
const named = part => Object.entries(fx.transactions).find(([n]) => n.includes(part))[1], create = named('vault_transaction_create'), vote = Object.entries(fx.transactions).find(([n]) => n === 'proposal_approve')[1];
const embedded = t => { const tx = parseTx(Buffer.from(t.transaction, 'base64')), ix = tx.instructions.find(i => instructionName(i.data) === 'vault_transaction_create'); return ix.data.subarray(14, 14 + ix.data.readUInt32LE(10)); };
const PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'; // called by the real proposal; given an upgrade key here so there is something to count
function ledger() {
  const program = Buffer.alloc(36); program[0] = 2; Buffer.alloc(32, 9).copy(program, 4); const head = Buffer.alloc(45); head[0] = 3; head.writeBigUInt64LE(10n, 4); head[12] = 1; Buffer.alloc(32, 7).copy(head, 13);
  const a = {...Object.fromEntries(Object.entries(fx.accounts).map(([k, v]) => [k, {owner: v.owner, data: Buffer.from(v.data, 'base64')}])), [PROGRAM]: {owner: LOADER3, executable: true, data: program}, [K(9)]: {owner: LOADER3, data: head}};
  const rpc = async (m, p) => { if (m === 'getSlot') return 100; if (m === 'getBlockTime') return 1; if (m === 'getRecentPerformanceSamples') return [{numSlots: 300, samplePeriodSecs: 60}]; if (m === 'getSignaturesForAddress') return [];
    if (m === 'getMultipleAccounts') return {context: {slot: 100}, value: p[0].map(k => { const v = a[k]; if (!v) return null; const s = p[1].dataSlice, d = s ? v.data.subarray(s.offset, s.offset + s.length) : v.data; return {owner: v.owner, executable: !!v.executable, space: v.data.length, data: [d.toString('base64'), 'base64']}; })}; throw Error(m); };
  return {a, rpc, head};
}
test('a real proposal message survives a round trip and equals what Squads stored', () => {
  const b = embedded(create), m = parseMessage(b); assert.ok(serializeMessage(m).equals(b)); const v = decodeVaultTransaction(Buffer.from(fx.accounts[T].data, 'base64'));
  assert.deepEqual(v.message, m); assert.equal(v.multisig, M); assert.equal(v.index, '66'); assert.equal(decodeProposal(Buffer.from(fx.accounts[P].data, 'base64')).index, '66'); assert.throws(() => parseMessage(b.subarray(0, -1)));
});
test('a vote is read through to what the vault will run', async () => {
  const {a, rpc} = ledger(), r = await readTransaction({transaction: vote.transaction}, rpc);
  assert.equal(r.radius, 1); assert.equal(r.controllers[0].address, K(7)); assert.equal(r.proposals[0].index, '66'); assert.equal(r.proposals[0].calls[0].name, 'Associated Token'); assert.equal(r.unresolved.length, 0);
  assert.deepEqual((await readAddress(P, rpc)).evidence, r.evidence); const team = await readAddress(M, rpc); assert.equal(team.kind, 'multisig'); assert.ok(team.open.some(p => p.index === '66'));
  delete a[T]; assert.match((await readTransaction({transaction: vote.transaction}, rpc)).unresolved[0].reason, /no longer stored/);
  delete a[Object.keys(fx.accounts).find(k => fx.accounts[k].owner.startsWith('AddressLookup'))]; await assert.rejects(guard({transaction: create.transaction, evidence: r.evidence}, K(77), rpc), /could not be read/);
  delete a[P]; assert.ok((await readTransaction({transaction: vote.transaction}, rpc)).unresolved.length, 'a vote on a missing proposal must never look safe');
});
test('unknown Squads instructions are reported, not skipped', async () => {
  const {rpc} = ledger(), t = parseTx(Buffer.from(vote.transaction, 'base64')); t.instructions.find(i => t.keys[i.program] === SQUADS).data = Buffer.alloc(8, 1);
  assert.match((await readTransaction({transaction: serializeTx(t).toString('base64')}, rpc)).unresolved.map(u => u.reason).join(), /not recognised/);
});
test('a hold goes first inside a new proposal and leaves the rest alone', async () => {
  const {a, rpc, head} = ledger(); delete a[T]; delete a[P]; const r = await readTransaction({transaction: create.transaction}, rpc); assert.equal(r.createsProposal, true); assert.equal(r.unresolved.length, 0);
  const g = await guard({transaction: create.transaction, evidence: r.evidence, deadlineSeconds: 86400}, K(77), rpc), was = parseMessage(embedded(create)), is = parseMessage(embedded(g)); assert.equal(g.insideProposal, true);
  assert.equal(is.keys[is.instructions[0].program], K(77)); assert.deepEqual(is.instructions[0].accounts.map(i => is.keys[i]), [K(9)]); 
  const at = m => { const l = m.lookups[0], d = Buffer.from(fx.accounts[l.table].data, 'base64'), ks = [...m.keys, ...[...l.writable, ...l.readonly].map(i => encode58(d.subarray(56 + 32 * i, 88 + 32 * i)))]; return m.instructions.map(i => ({program: ks[i.program], accounts: i.accounts.map(a => ks[a]), data: i.data})); }; // indexes shift, addresses must not
  assert.deepEqual(at(is).slice(1), at(was)); assert.deepEqual(is.lookups, was.lookups); assert.deepEqual([is.signers, is.writableSigners, is.writableOthers], [was.signers, was.writableSigners, was.writableOthers]);
  const x = parseTx(Buffer.from(create.transaction, 'base64')), y = parseTx(Buffer.from(g.transaction, 'base64')); assert.deepEqual(y.keys, x.keys); assert.ok(y.signatures.every(s => s.every(b => b === 0)));
  head.writeBigUInt64LE(11n, 4); await assert.rejects(guard({transaction: create.transaction, evidence: r.evidence}, K(77), rpc), /no longer holds/);
});
test('a hold on a vote is refused', async () => { const {rpc} = ledger(), r = await readTransaction({transaction: vote.transaction}, rpc); await assert.rejects(guard({transaction: vote.transaction, evidence: r.evidence}, K(77), rpc), /already exists/); });
test('watch reports a change once, records failures as failures, and spots new proposals and weaker rules', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sph-watch-')), {a, rpc, head} = ledger(), sent = []; let down = false;
  const store = new WatchStore(dir, (...x) => down ? Promise.reject(Error('offline')) : rpc(...x), async x => sent.push(x));
  try {
    await store.add({name: 'vote', reading: await readTransaction({transaction: vote.transaction}, rpc)}); const team = await store.add({name: 'team', reading: await readAddress(M, rpc)});
    assert.equal((await store.checkAll()).alerts.length, 0); head.writeBigUInt64LE(11n, 4); assert.match((await store.checkAll()).alerts[0].messages[0], /Associated Token changed/); assert.equal((await store.checkAll()).alerts.length, 0); assert.equal(sent.length, 2); assert.match(sent.find(x => x.name === 'team').messages[0], /changed while proposal 66 is waiting/);
    down = true; await store.checkAll(); assert.ok(store.list().every(w => w.error)); down = false;
    a[M].data = Buffer.from(a[M].data); a[M].data.writeUInt16LE(1, 72); assert.match((await store.checkAll()).alerts[0].messages[0], /to 1 of/); assert.ok(store.list().every(w => !w.error));
    store.remove(team.id); assert.equal(store.list().length, 1); assert.throws(() => store.remove('../../x')); await assert.rejects(store.add({name: 'x', reading: {kind: 'radius', evidence: {items: []}}}), /nothing to watch/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
test('MCP: handshake, tool list and errors', async () => {
  const ask = (method, params, id = 1) => handle({jsonrpc: '2.0', id, method, params}); assert.equal((await ask('initialize', {protocolVersion: '2025-06-18'})).result.protocolVersion, '2025-06-18');
  assert.deepEqual((await ask('tools/list')).result.tools.map(t => t.name), ['read', 'recheck', 'proposals', 'backing', 'guard']); assert.equal(await handle({jsonrpc: '2.0', method: 'notifications/initialized'}), null);
  assert.equal((await ask('tools/call', {name: 'constructor'})).error.code, -32602); assert.equal((await ask('tools/call', {name: 'read', arguments: {input: '!!'}})).result.isError, true); assert.equal((await ask('nope')).error.code, -32601);
});
test('the alert webhook posts Slack and Discord fields, and a refusal is an error', async () => {
  const {createServer} = await import('node:http'), {webhook} = await import('../lib/watch.mjs'); let got, code = 204;
  const s = createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; got = JSON.parse(b); r.writeHead(code).end(); }); await new Promise(r => s.listen(0, '127.0.0.1', r));
  try { const send = webhook(`http://127.0.0.1:${s.address().port}/`); await send({name: 'team', messages: ['A changed.']}); assert.equal(got.text, 'Spherica: team\nA changed.'); assert.equal(got.content, got.text); code = 500; await assert.rejects(send({name: 'x', messages: ['y']}), /HTTP 500/); } finally { await new Promise(r => s.close(r)); }
});
test('a transaction too big for the old format uses lookup tables without changing what it does', async () => {
  const {fit} = await import('../lib/act.mjs'), {R, W, S, key} = await import('../lib/build.mjs'), many = Array.from({length: 40}, (_, i) => K(100 + i)), T = K(60), table = Buffer.concat([Buffer.alloc(56), ...many.map(key)]), rpc = async (m, p) => ({context: {slot: 1}, value: p[0].map(() => ({owner: 'AddressLookupTab1e1111111111111111111111111', executable: false, space: table.length, data: [table.toString('base64'), 'base64']}))});
  const ix = {program: K(90), accounts: [S(K(1)), R(T), ...many.map((k, i) => i % 3 ? R(k) : W(k)), W(K(61))], data: Buffer.from([7, 7])}; await assert.rejects(fit(rpc, K(1), [ix], K(2)), /limit is/); const t = parseTx(await fit(rpc, K(1), [ix], K(2), [T])); assert.equal(t.version, 0); assert.equal(t.lookups.length, 1);
  const l = t.lookups[0], order = [...t.keys, ...l.writable.map(i => many[i]), ...l.readonly.map(i => many[i])], [s, rs, ro] = t.header, w = i => i < s ? i < s - rs : i < t.keys.length ? i < t.keys.length - ro : i < t.keys.length + l.writable.length; assert.deepEqual(t.instructions[0].accounts.map(i => order[i]), ix.accounts.map(a => a.address)); ix.accounts.forEach((a, n) => { if (a.writable) assert.ok(w(t.instructions[0].accounts[n])); else if (!a.signer) assert.ok(!w(t.instructions[0].accounts[n])); }); assert.equal(order[t.instructions[0].program], K(90)); assert.ok(t.keys.includes(K(90)));
});
test('steps are said in plain words, and unknown ones are never guessed at', async () => {
  const {describe} = await import('../lib/describe.mjs'), {SYSTEM, TOKEN, LOADER, MEMO} = await import('../lib/solana.mjs'), {u32, u64, key} = await import('../lib/build.mjs'), say = (program, accounts, ...data) => describe({program, accounts, data: Buffer.concat(data)}, k => k === K(5) ? 'USDC' : null), b = (...x) => Buffer.from(x);
  assert.equal(say(SYSTEM, [K(1), K(2)], u32(2), u64(1500000000)), `Pays 1.5 SOL to ${K(2)}.`); assert.equal(say(TOKEN, [K(1), K(5), K(3), K(4)], b(12), u64(1234567890), b(6)), `Sends 1,234.56789 of token USDC to token account ${K(3)}.`); assert.match(say(LOADER, [K(1), K(2), K(3)], u32(3)), /^Replaces the code of/); assert.match(say(TOKEN, [K(5)], b(6, 1, 0)), /^Lets nobody freeze USDC/); assert.match(say(TOKEN, [K(5)], b(6, 0, 1), key(K(9))), new RegExp(`^Lets ${K(9)} create more of USDC`));
  assert.equal(say(MEMO, [], Buffer.from('hi\u202e<b>')), 'Writes a note: “hi?<b>”'); for (const x of [say(K(8), [], b(1)), say(SYSTEM, [K(1)], b(2)), say(SYSTEM, [K(1), K(2)], u32(2), b(1)), say(TOKEN, [], b(12, 1)), say(TOKEN, [K(1)], b(200))]) assert.match(x, /does not know what this step does/);
  const {describeAll} = await import('../lib/describe.mjs'), pay = n => ({program: SYSTEM, accounts: [K(1), K(2)], data: Buffer.concat([u32(2), u64(n)])}), long = describeAll([...Array.from({length: 300}, () => pay(5)), pay(9e9)]); assert.equal(long.length, 2); assert.match(long[0], /300 times/); assert.match(long[1], /Pays 9 SOL/); assert.match(describeAll(Array.from({length: 80}, (_, i) => pay(i + 1)))[0], /Do not approve it from here/);
  const {rpc} = ledger(), r = await readAddress(P, rpc); assert.ok(r.proposals[0].steps.length); assert.ok(r.proposals[0].steps.every(x => typeof x === 'string'));
});
