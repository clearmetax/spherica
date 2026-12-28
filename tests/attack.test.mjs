// Tries to break things on purpose.
import test from 'node:test'; import assert from 'node:assert/strict'; import {spawn} from 'node:child_process'; import {mkdtempSync, rmSync, existsSync, readdirSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; import {fileURLToPath} from 'node:url'; import {randomBytes, randomInt} from 'node:crypto';
import {sharesFor, tokensFor} from '../lib/vault.mjs'; import {parseTx} from '../lib/tx.mjs'; import {parseMessage, decodeVaultTransaction, decodeProposal} from '../lib/squads.mjs'; import {decodeTransaction3} from '../lib/governance.mjs';
test('no group of people can take more out of a vault than they put in, whatever order they act in', () => {
  for (let g = 0; g < 3000; g++) {
    const e = randomInt(0, 1001), x = randomInt(0, 1001), big = 10 ** randomInt(1, 13); let r = 0n, s = 0n; const bad = {in: 0n, held: 0n}, good = {in: 0n, held: 0n};
    for (let i = 0; i < 12; i++) { const who = randomInt(2) ? bad : good, n = BigInt(randomInt(1, big + 1)), act = randomInt(5);
      if (act < 2) { const k = sharesFor(n, r, s, e); if (k > 0n) { who.in += n; who.held += k; r += n; s += k; } } else if (act === 2) { bad.in += n; r += n; } else if (act === 3 && who.held) { const q = who.held * BigInt(randomInt(1, 101)) / 100n, t = q ? tokensFor(q, r, s, x) : 0n; if (t > 0n) { assert.ok(t <= r); who.held -= q; who.in -= t; r -= t; s -= q; } } else if (bad.held) { const q = bad.held / 3n; bad.held -= q; s -= q; } }
    const out = bad.held ? tokensFor(bad.held, r, s, x) : 0n, mine = good.held ? tokensFor(good.held, r - out, s - bad.held, x) : 0n; assert.ok(out + mine <= r); // the attacker alone can gain only what others chose to leave behind as fees
    if (!good.in && !good.held) assert.ok(out <= bad.in, 'a lone attacker made money from nothing');
  }
});
test('the first-depositor trick loses money', () => { for (const gift of [10n ** 3n, 10n ** 6n, 10n ** 9n, 10n ** 12n]) for (const victim of [gift / 10n, gift, gift * 3n]) { let r = 1n, s = sharesFor(1n, 0n, 0n, 0); const mine = s; r += gift; const v = sharesFor(victim, r, s, 0); if (!v) continue; r += victim; s += v; assert.ok(tokensFor(mine, r, s, 0) < gift + 1n, 'the attacker came out ahead'); assert.ok(tokensFor(v, r, s, 0) * 1000n >= victim * 990n - gift, 'the victim lost too much'); } });
test('random and cut-off bytes never crash a decoder in an unexpected way', () => { for (let i = 0; i < 20000; i++) { const b = randomBytes(randomInt(0, 400)); if (i % 3 === 0 && b.length) b[0] = 0x81; if (i % 3 === 1 && b.length > 66) b[0] = 1; for (const f of [parseTx, parseMessage, decodeVaultTransaction, decodeProposal, decodeTransaction3]) try { f(b); } catch (e) { assert.ok(e instanceof Error && !(e instanceof RangeError) && !(e instanceof TypeError), `${f.name}: ${e.stack}`); } } });
test('a public site keeps the owner’s things private and slows down heavy visitors', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sph-pub-')), port = 20000 + randomInt(20000), p = spawn(process.execPath, ['server.mjs'], {cwd: fileURLToPath(new URL('..', import.meta.url)), env: {...process.env, NODE_ENV: '', PORT: String(port), HOST: '127.0.0.1', SPHERICA_PUBLIC: '1', SPHERICA_RATE_LIMIT: '20', SPHERICA_WATCH_DIR: join(dir, 'w'), SPHERICA_DATA_DIR: join(dir, 'a'), SPHERICA_MODEL_DIR: join(dir, 'm'), SPHERICA_IDENTITY_FILE: join(dir, 'i')}, stdio: 'ignore'}), u = `http://127.0.0.1:${port}`;
  const go = (path, body, headers) => fetch(u + path, body === undefined ? {headers} : {method: 'POST', body: JSON.stringify(body), headers}).then(r => r.status);
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(u + '/api/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    assert.equal(await go('/api/watch'), 403); for (const x of ['/api/watch/add', '/api/watch/remove', '/api/agents/create', '/api/agents/get', '/api/sbic/train', '/api/kernel/prepare', '/api/evidence/replay']) assert.equal(await go(x, {name: 'x'}), 403, x); assert.equal(await go('/api/agents'), 403); assert.equal(existsSync(join(dir, 'a')) ? readdirSync(join(dir, 'a')).length : 0, 0);
    let last; for (let i = 0; i < 25; i++) last = await go('/api/economics', {reserves: '1', supply: '1'}, {'x-forwarded-for': `9.9.9.${i}`}); assert.equal(last, 429); assert.equal(await go('/'), 200); assert.equal(await go('/api/health'), 200);
  } finally { p.kill(); await new Promise(r => p.once('exit', r)); rmSync(dir, {recursive: true, force: true}); }
});
