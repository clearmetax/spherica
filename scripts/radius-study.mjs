// Measures the radius of real mainnet transactions using the same engine as the app.
// Usage: node scripts/radius-study.mjs [blocks] [perBlock] [out.json]
import {writeFileSync} from 'node:fs';
import {rpc as live, chain, finalized} from '../lib/rpc.mjs';
import {parseTx} from '../lib/tx.mjs';
import {readDependencies, resolveHolder, names} from '../lib/radius.mjs';
const [blocks = 10, perBlock = 100, out = 'docs/research/RADIUS_STUDY.json'] = [Number(process.argv[2] || 10), Number(process.argv[3] || 100), process.argv[4]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let last = 0;
async function rpc(m, p, role) { for (let i = 0; ; i++) { const w = last + 280 - Date.now(); if (w > 0) await sleep(w); last = Date.now(); try { return await live(m, p, role); } catch (e) { if (i > 7 || !/429|connection|HTTP 5/.test(e.message)) throw e; await sleep(2500 * (i + 1)); } } }
await chain();
const tip = await rpc('getSlot', [finalized]), samples = await rpc('getRecentPerformanceSamples', [60]);
const perDay = Math.round(86400 / (samples.reduce((a, x) => a + x.samplePeriodSecs, 0) / samples.reduce((a, x) => a + x.numSlots, 0)));
const txs = [], used = [];
for (let i = 0; i < blocks; i++) {
  let b = null, s = tip - 100 - Math.floor(i * perDay / blocks);
  for (let k = 0; k < 6 && !b; k++, s--) { try { b = await rpc('getBlock', [s, {...finalized, encoding: 'base64', transactionDetails: 'full', rewards: false, maxSupportedTransactionVersion: 1}], 'history'); } catch (e) { if (!/-3200[79]|-32004/.test(e.message)) throw e; } }
  if (!b) continue;
  // Successful, moved a token, one per fee payer: keeps bots from dominating the sample.
  const seen = new Set(), pick = [];
  for (const t of b.transactions) {
    if (t.meta.err) continue;
    const pre = new Map((t.meta.preTokenBalances || []).map(x => [x.accountIndex, x.uiTokenAmount.amount]));
    if (!(t.meta.postTokenBalances || []).some(x => pre.get(x.accountIndex) !== x.uiTokenAmount.amount)) continue;
    const p = parseTx(Buffer.from(t.transaction[0], 'base64')); if (seen.has(p.keys[0])) continue; seen.add(p.keys[0]);
    pick.push([...p.keys, ...(t.meta.loadedAddresses?.writable || []), ...(t.meta.loadedAddresses?.readonly || [])]);
  }
  pick.sort(() => 0); const stride = Math.max(1, pick.length / perBlock); const took = []; for (let j = 0; j < pick.length && took.length < perBlock; j += stride) took.push(pick[Math.floor(j)]);
  txs.push(...took); used.push({slot: s + 1, blockTime: b.blockTime, eligible: pick.length, sampled: took.length}); console.error('block', used.at(-1));
}
// Serve the engine from a cache so shared accounts are fetched once.
const cache = new Map(), id = (k, sl) => k + (sl ? `:${sl.offset}:${sl.length}` : ''); let slot = Infinity;
async function cached(m, p, role) {
  if (m !== 'getMultipleAccounts') return rpc(m, p, role);
  const sl = p[1].dataSlice, miss = [...new Set(p[0].filter(k => !cache.has(id(k, sl))))];
  if (miss.length) { const r = await rpc(m, [miss, p[1]], role); slot = Math.min(slot, r.context.slot); r.value.forEach((v, i) => cache.set(id(miss[i], sl), v)); }
  return {context: {slot}, value: p[0].map(k => cache.get(id(k, sl)))};
}
const all = [...new Set(txs.flat())]; console.error('accounts', all.length);
for (let i = 0; i < all.length; i += 100) await cached('getMultipleAccounts', [all.slice(i, i + 100), {...finalized, encoding: 'base64', dataSlice: {offset: 0, length: 170}}]);
const read = []; for (const k of txs) read.push(await readDependencies(cached, k, {holders: false}));
const freq = new Map(); for (const r of read) for (const c of r.controllers) freq.set(c.address, {n: (freq.get(c.address)?.n || 0) + 1, c});
const holder = new Map(); for (const [k, {c}] of freq) { holder.set(k, await resolveHolder(cached, k, c.via || [])); }
const q = (a, p) => { a = a.filter(x => x !== null).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; }, pct = f => +(100 * read.filter(f).length / read.length).toFixed(1), dist = a => Object.fromEntries([...new Set(a)].sort((x, y) => x - y).map(v => [v, a.filter(x => x === v).length]));
const single = c => c.type === 'key' || holder.get(c.address)?.signatures === 1, code = r => r.controllers.filter(c => c.controls.some(x => x.kind === 'code'));
const programs = new Map(); for (const r of read) for (const c of r.controllers) for (const x of c.controls) if (x.kind === 'code') { const h = holder.get(c.address); programs.set(x.address, {program: x.address, name: names[x.address] || null, seen: (programs.get(x.address)?.seen || 0) + 1, ageDays: x.ageDays, holder: h.type, signatures: h.signatures}); }
const report = {measuredAt: new Date().toISOString(), network: 'solana-mainnet', stateSlot: slot, blocks: used, transactions: read.length, method: 'Successful token-moving transactions, at most one per fee payer per block, evenly strided. Account state read once at study time, not at each block.',
  radius: {median: q(read.map(r => r.radius), .5), p90: q(read.map(r => r.radius), .9), max: Math.max(...read.map(r => r.radius)), distribution: dist(read.map(r => r.radius))}, codeRadius: {median: q(read.map(r => r.codeRadius), .5), p90: q(read.map(r => r.codeRadius), .9), max: Math.max(...read.map(r => r.codeRadius)), distribution: dist(read.map(r => r.codeRadius))},
  percentOfTransactions: {zeroRadius: pct(r => r.radius === 0), oneSignatureCanReplaceCode: pct(r => code(r).some(single)), someCodeHolderUnresolved: pct(r => code(r).some(c => holder.get(c.address).type === 'program')), codeChangedWithin1Day: pct(r => r.newestCodeDays !== null && r.newestCodeDays <= 1), codeChangedWithin7Days: pct(r => r.newestCodeDays !== null && r.newestCodeDays <= 7), codeChangedWithin30Days: pct(r => r.newestCodeDays !== null && r.newestCodeDays <= 30), undatedCode: pct(r => r.items.some(i => i.kind === 1 && i.ageDays === null))},
  newestCodeDaysMedian: q(read.map(r => r.newestCodeDays), .5), sealItems: {median: q(read.map(r => r.items.length), .5), p90: q(read.map(r => r.items.length), .9), max: Math.max(...read.map(r => r.items.length))},
  distinctUpgradeablePrograms: programs.size, topPrograms: [...programs.values()].sort((a, b) => b.seen - a.seen).slice(0, 20).map(({program, ...p}) => ({...p, name: p.name || program, ageDays: p.ageDays === null ? null : +p.ageDays.toFixed(2)}))};
if (out !== '-') writeFileSync(out, JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 1));
