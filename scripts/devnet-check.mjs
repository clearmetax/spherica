// Uses the live devnet programs through the app's own code: node scripts/devnet-check.mjs
// Pays with the throwaway key in data/devnet. Refuses every network but devnet.
import {readFileSync, mkdtempSync, rmSync} from 'node:fs'; import {createPrivateKey, sign} from 'node:crypto'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; import assert from 'node:assert/strict';
const file = n => new URL(`../data/devnet/${n}.json`, import.meta.url), secret = n => Buffer.from(JSON.parse(readFileSync(file(n)))), {encode58} = await import('../lib/util.mjs'), id = n => encode58(secret(n).subarray(32));
const temp = mkdtempSync(join(tmpdir(), 'sph-dev-')); Object.assign(process.env, {NODE_ENV: 'test', SPHERICA_NETWORK: 'devnet', SPHERICA_HOLD_PROGRAM: id('hold'), SPHERICA_VAULT_PROGRAM: id('vault'), SPHERICA_KERNEL_PROGRAM: id('kernel'), SPHERICA_DATA_DIR: join(temp, 'a'), SPHERICA_WATCH_DIR: join(temp, 'w'), SPHERICA_IDENTITY_FILE: join(temp, 'i.pem')});
const {server} = await import('../server.mjs'), {parseTx, serializeTx} = await import('../lib/tx.mjs'), {WSOL} = await import('../lib/build.mjs'), k = secret('deployer'), me = id('deployer');
const key = createPrivateKey({key: {kty: 'OKP', crv: 'Ed25519', d: k.subarray(0, 32).toString('base64url'), x: k.subarray(32).toString('base64url')}, format: 'jwk'}), sleep = ms => new Promise(r => setTimeout(r, ms));
await new Promise(r => server.listen(0, '127.0.0.1', r));
const call = async (p, d) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`, {method: 'POST', body: JSON.stringify(d)}), j = await r.json(); if (r.status !== 200) throw Error(`${p}: ${j.error}`); return j; };
const signed = t => { const x = parseTx(Buffer.from(t, 'base64')); x.signatures[0] = sign(null, serializeTx(x).subarray(65), key); return serializeTx(x).toString('base64'); };
const send = async (t, evidence) => { const r = await call('/api/send', {transaction: signed(t), reviewed: t, evidence}); if (r.status !== 'sent') return r; for (let i = 0; i < 60; i++) { const o = await call('/api/outcome', {signature: r.signature}); if (o.found && o.state !== 'processed') { assert.equal(o.error, null); return r; } await sleep(1000); } throw Error('It did not land'); };
const held = async (t, seconds) => { const r = await call('/api/radius', {input: t}); assert.equal(r.unresolved.length, 0); return {r, g: await call('/api/guard', {transaction: t, evidence: r.evidence, deadlineSeconds: seconds})}; };
const ok = (what, r) => { assert.equal(r.status, 'sent', JSON.stringify(r)); console.log(`ok - ${what}\n     https://explorer.solana.com/tx/${r.signature}?cluster=devnet`); }, pick = {underlying: WSOL, entryBps: 50, exitBps: 50, owner: me};
try {
  const a = await call('/api/vault', pick), d = await call('/api/vault/build', {...pick, action: 'deposit', amount: '10000000'}), h = await held(d.transaction, 120); assert.ok(h.r.radius >= 1);
  ok(`vault deposit with a hold (radius ${h.r.radius})`, await send(h.g.transaction, h.r.evidence)); const b = await call('/api/vault', pick); assert.equal(BigInt(b.held) - BigInt(a.held), BigInt(d.receive));
  const q = await call('/api/vault/build', {...pick, action: 'redeem', amount: String(BigInt(b.held) / 2n)}); ok('vault redemption', await send(q.transaction, {items: [], seal: ''})); const c = await call('/api/vault', pick); assert.equal(BigInt(b.reserveAmount) - BigInt(c.reserveAmount), BigInt(q.receive));
  const late = await held((await call('/api/vault/build', {...pick, action: 'deposit', amount: '1000000'})).transaction, 5); await sleep(12000); const x = await send(late.g.transaction, late.r.evidence); assert.equal(x.status, 'would fail', JSON.stringify(x)); assert.match(x.error, /"Custom":1\b/); console.log('ok - a deposit whose hold ran out is refused');
  const g = await call('/api/agents/create', {name: 'Devnet check'}); for (const step of ['create', 'record']) { const t = await call('/api/agents/anchor', {id: g.id, authority: me}); assert.equal(t.step, step); ok(`agent journal: ${step}`, await send(t.transaction, {items: [], seal: ''})); }
  console.log('\nAll devnet checks passed');
} catch (e) { console.error('FAILED', e.message); process.exitCode = 1; } finally { server.close(); rmSync(temp, {recursive: true, force: true}); }
setTimeout(() => process.exit(), 500);
