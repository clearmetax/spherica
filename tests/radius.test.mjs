import test from 'node:test'; import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; import {request} from 'node:http';
import {parseTx, serializeTx, appendReadonly, LIMIT} from '../lib/tx.mjs';
import {leaf, seal, holdInstruction, CODE, RULES, LOADER3} from '../lib/hold.mjs';
import {readTransaction, recheck, guard, squadsVault} from '../lib/radius.mjs';
import {encode58} from '../lib/util.mjs'; import {TOKEN22} from '../lib/solana.mjs';
const real = JSON.parse(readFileSync(new URL('./fixtures/mainnet-transactions.json', import.meta.url))).transactions;
const K = n => encode58(Buffer.alloc(32, n)), program = K(77);
const header = (slot, auth) => { const b = Buffer.alloc(45); b[0] = 3; b.writeBigUInt64LE(BigInt(slot), 4); if (auth) { b[12] = 1; Buffer.alloc(32, auth).copy(b, 13); } return b; };

test('real legacy, v0 and v1 transactions survive a decode and encode byte for byte', () => {
  assert.deepEqual([...new Set(real.map(t => t.version))].sort(), ['0', '1', 'legacy']);
  for (const t of real) { const b = Buffer.from(t.transaction, 'base64'); assert.ok(serializeTx(parseTx(b)).equals(b), t.signature); assert.throws(() => parseTx(b.subarray(0, -1))); assert.throws(() => parseTx(Buffer.concat([b, Buffer.from([0])]))); }
});
test('adding a hold leaves every original instruction pointing at the same accounts', () => {
  let built = 0;
  for (const t of real) {
    const p = parseTx(Buffer.from(t.transaction, 'base64')), before = [...p.keys, ...t.loaded]; let wire;
    try { wire = appendReadonly(p, t.loaded, {program, accounts: [K(78), before[1]], data: Buffer.alloc(43)}); } catch (e) { assert.match(e.message, /limit/); continue; }
    built++; const q = parseTx(wire), after = [...q.keys, ...t.loaded], signerCount = p.header[0];
    p.instructions.forEach((ix, i) => { assert.equal(after[q.instructions[i].program], before[ix.program]); assert.deepEqual(q.instructions[i].accounts.map(a => after[a]), ix.accounts.map(a => before[a])); assert.ok(q.instructions[i].data.equals(ix.data)); });
    assert.deepEqual(q.instructions.at(-1).accounts.map(a => after[a]), [K(78), before[1]]); assert.equal(after[q.instructions.at(-1).program], program);
    const writable = (x, i) => i < x.header[0] - x.header[1] || (i >= x.header[0] && i < x.keys.length - x.header[2]); // new accounts must be read-only and old rights unchanged
    p.keys.forEach((k, i) => assert.equal(writable(q, q.keys.indexOf(k)), writable(p, i))); for (const k of [program, K(78)]) assert.equal(writable(q, q.keys.indexOf(k)), false);
    assert.equal(q.header[0], signerCount); assert.ok(q.signatures.every(s => s.every(x => x === 0))); assert.ok(wire.length <= LIMIT[q.version]);
  }
  assert.ok(built >= 4);
});
test('token rules ignore supply and withheld fees but notice authorities and fee changes', () => {
  const d = Buffer.alloc(166 + 4 + 108); d[45] = 1; d[165] = 1; d.writeUInt16LE(1, 166); d.writeUInt16LE(108, 168);
  const at = f => { const c = Buffer.from(d); f(c); return leaf({kind: RULES, address: K(5), owner: TOKEN22, data: c}).toString('hex'); }, base = at(() => {});
  assert.equal(at(c => c.writeBigUInt64LE(9n, 36)), base); assert.equal(at(c => c.writeBigUInt64LE(9n, 170 + 64)), base);
  assert.notEqual(at(c => { c[46] = 1; }), base); assert.notEqual(at(c => c.writeUInt16LE(500, 170 + 106)), base);
  const other = Buffer.from(d); other.writeUInt16LE(99, 166); assert.notEqual(leaf({kind: RULES, address: K(5), owner: TOKEN22, data: other}).toString('hex'), base);
});
test('hold instruction layout', () => {
  const items = [{kind: CODE, address: K(9), owner: LOADER3, data: header(10, 4)}], ix = holdInstruction(program, 500, items);
  assert.equal(ix.data.length, 42); assert.equal(ix.data[0], 1); assert.equal(ix.data.readBigUInt64LE(1), 500n); assert.ok(ix.data.subarray(9, 41).equals(seal(items.map(leaf)))); assert.equal(ix.data[41], CODE);
  assert.throws(() => leaf({kind: CODE, address: K(9), owner: TOKEN22, data: header(1, 4)})); assert.throws(() => leaf({kind: 7, address: K(9), owner: LOADER3, data: header(1, 4)}));
});
test('vault derivation matches the live Kamino multisig', () => assert.equal(squadsVault('6hhBGCtmg7tPWUSgp3LG6X2rsmYWAc4tNsA6G4CnfQbM', 0), 'GzFgdRJXmawPhGeBsyRCDLx4jAKPsvbUqoqitzppkzkW'));
test('reading, rechecking and guarding against a scripted ledger', async () => {
  const p = K(20), pd = K(21), fixedP = K(22), fixedPd = K(23), payer = K(24); let slot = 100;
  const prog = d => { const b = Buffer.alloc(36); b[0] = 2; Buffer.alloc(32, d).copy(b, 4); return {owner: LOADER3, executable: true, data: b}; };
  const ledger = {[p]: prog(21), [fixedP]: prog(23), [pd]: {owner: LOADER3, data: header(10, 3)}, [fixedPd]: {owner: LOADER3, data: header(10, 0)}};
  const rpc = async (m, a) => { if (m === 'getSlot') return slot; if (m === 'getBlockTime') return Date.now() / 1000 - 86400; if (m === 'getRecentPerformanceSamples') return [{numSlots: 300, samplePeriodSecs: 60}]; if (m === 'getSignaturesForAddress') return [];
    if (m === 'getMultipleAccounts') return {context: {slot}, value: a[0].map(k => { const v = ledger[k]; if (!v) return null; const s = a[1].dataSlice, d = s ? v.data.subarray(s.offset, s.offset + s.length) : v.data; return {owner: v.owner, executable: !!v.executable, space: v.data.length, data: [d.toString('base64'), 'base64']}; })}; throw Error(m); };
  const transaction = serializeTx({version: 'legacy', header: [1, 0, 2], keys: [payer, p, fixedP], lifetime: Buffer.alloc(32, 1), instructions: [{program: 1, accounts: [0, 2], data: Buffer.from([1])}], lookups: [], signatures: [Buffer.alloc(64)]}).toString('base64');
  const r = await readTransaction({transaction}, rpc); assert.equal(r.radius, 1); assert.equal(r.fixed.length, 1); assert.equal(r.evidence.items.length, 1); assert.ok(Math.abs(r.newestCodeDays - 1) < .01); assert.equal((await recheck(r.evidence, rpc)).holds, true);
  const g = await guard({transaction, evidence: r.evidence, deadlineSeconds: 60}, program, rpc); assert.equal(g.deadlineSlot, 400);
  await assert.rejects(guard({transaction, evidence: r.evidence}, undefined, rpc), /No hold program/);
  await assert.rejects(recheck({...r.evidence, seal: '0'.repeat(64)}, rpc), /does not match/);
  await assert.rejects(guard({transaction, evidence: {seal: seal([]).toString('hex'), items: []}}, program, rpc), /different transaction/);
  ledger[pd] = {owner: LOADER3, data: header(200, 3)}; const c = await recheck(r.evidence, rpc); assert.equal(c.holds, false); assert.equal(c.moved[0].subject, p);
  await assert.rejects(guard({transaction, evidence: r.evidence}, program, rpc), /no longer holds/);
  delete ledger[pd]; assert.equal((await recheck(r.evidence, rpc)).holds, false); assert.equal((await readTransaction({transaction}, rpc)).unresolved.length, 1);
});
test('server refuses unknown hosts and cross-origin posts, and serves both pages', async () => {
  process.env.NODE_ENV = 'test'; const {server} = await import('../server.mjs'); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  const get = (path, headers = {}, method = 'GET') => new Promise((ok, no) => request({port, host: '127.0.0.1', path, method, headers}, r => { r.resume(); ok(r.statusCode); }).on('error', no).end(method === 'POST' ? '{}' : undefined));
  try { assert.equal(await get('/'), 200); assert.equal(await get('/lab'), 200); assert.equal(await get('/familjen.woff2'), 200); assert.equal(await get('/', {host: 'evil.example'}), 421); assert.equal(await get('/api/recheck', {origin: 'https://evil.example'}, 'POST'), 403); assert.equal(await get('/api/recheck', {}, 'POST'), 400); } finally { await new Promise(r => server.close(r)); }
});
