import {header, flow, health, post} from './review.js';
header();
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], out = $('#output');
const el = (tag, text, props = {}) => { const e = Object.assign(document.createElement(tag), props); if (text !== undefined && text !== null) e.textContent = text; return e; };
let last = null;

// ---------- results a person can read ----------
const WORDS = {sha256: 'SHA-256', id: 'ID', genesis: 'Network ID', classification: 'What this is', observedAt: 'Read at', lamports: 'Lamports', bitsPerByte: 'Bits per byte'};
const label = k => WORDS[k] || k.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).replace(/ [A-Z][a-z]/g, s => s.toLowerCase());
const simple = v => v === null || typeof v !== 'object';
const say = v => v === null || v === undefined ? 'None' : v === true ? 'Yes' : v === false ? 'No' : typeof v === 'number' && !Number.isInteger(v) ? String(+v.toPrecision(6)) : v === '' ? 'Empty' : String(v);
const short = v => { const s = say(v), e = el('span', s.length > 180 ? s.slice(0, 90) + '… (' + s.length + ' characters)' : s); if (s.length > 180) e.title = 'Shown in full under Everything, as JSON'; return e; };
function view(v, depth = 0) {
  if (simple(v)) return short(v);
  if (Array.isArray(v)) {
    if (!v.length) return el('span', 'None');
    if (v.every(simple)) return short(v.length > 40 ? `${v.length} values` : v.map(say).join(', '));
    const cols = [...new Set(v.slice(0, 50).flatMap(r => simple(r) ? [] : Object.keys(r).filter(k => simple(r[k]))))].slice(0, 6);
    if (!cols.length || v.some(simple)) { const d = el('div'); v.slice(0, 20).forEach(x => d.append(view(x, depth + 1))); return d; }
    const wrap = el('div', null, {className: 'scroll'}), t = el('table'), h = t.insertRow(); cols.forEach(c => h.append(el('th', label(c))));
    v.slice(0, 50).forEach(r => { const row = t.insertRow(); cols.forEach(c => row.insertCell().append(r[c] === undefined ? '' : short(r[c]))); });
    wrap.append(t); if (v.length > 50) wrap.append(el('p', `Showing 50 of ${v.length}.`)); return wrap;
  }
  const entries = Object.entries(v), dl = el('dl'); if (!entries.length) return el('span', 'None');
  for (const [k, x] of entries) {
    const dd = el('dd');
    if (!simple(x) && depth > 0 && JSON.stringify(x).length > 160) { const d = el('details'); d.append(el('summary', 'Show')); d.append(view(x, depth + 1)); dd.append(d); } else dd.append(view(x, depth + 1));
    dl.append(el('dt', label(k)), dd);
  }
  return dl;
}
function show(j) { const d = el('details'), pre = el('pre', JSON.stringify(j, null, 2)); d.append(el('summary', 'Everything, as JSON'), pre); out.replaceChildren(view(j), d); }
const fail = m => out.replaceChildren(el('p', m, {className: 'bad'}));

async function run(path, data) {
  last = null; $('#export').disabled = true; out.replaceChildren(el('p', 'Working.'));
  try { const r = await fetch(path, data === undefined ? {} : {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(data)}), j = await r.json(); if (!r.ok) throw Error(j.error); last = j; show(j); $('#export').disabled = false; return j; }
  catch (e) { fail(e.message); return null; }
}
// ---------- forms ----------
const enable = (e, on) => { e.hidden = !on; [e, ...e.querySelectorAll('*')].forEach(x => { if ('disabled' in x) x.disabled = !on; }); };
function choose(form, op, step) { for (const e of form.querySelectorAll('[data-ops]')) enable(e, e.dataset.ops.split(' ').includes(op) && (!e.dataset.steps || e.dataset.steps.split(' ').includes(step))); }
function collect(form) {
  const o = {};
  for (const e of form.querySelectorAll('[name]')) { if (e.disabled || (e.value.trim() === '' && !e.required)) continue; const v = e.value.trim();
    if (e.dataset.type === 'json') { try { o[e.name] = JSON.parse(v); } catch { throw Error('The original input is not valid JSON'); } } else o[e.name] = e.dataset.type === 'list' ? v.split(/\s+/) : e.dataset.type === 'number' ? Number(v) : v; }
  return o;
}
const submit = (id, f) => { $(id).onsubmit = async e => { e.preventDefault(); const b = e.submitter || e.target.querySelector('button'); b.disabled = true; try { await f(e.target); } catch (x) { fail(x.message); } finally { b.disabled = false; } }; };

for (const b of $$('[data-tab]')) b.onclick = () => { $$('.panel').forEach(p => { p.hidden = p.id !== b.dataset.tab; }); $$('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === b)); out.replaceChildren(el('p', 'Nothing yet.')); last = null; $('#export').disabled = true; if (b.dataset.tab === 'lab') draw(); };
$('#check').onclick = async () => { const j = await run('/api/status'); $('#network').textContent = j ? `Connected to mainnet at slot ${Number(j.slot).toLocaleString()}.` : 'Could not reach mainnet.'; };
$('#export').onclick = () => { if (!last) return; const u = URL.createObjectURL(new Blob([JSON.stringify(last, null, 2)], {type: 'application/json'})); el('a', null, {href: u, download: 'spherica-result.json'}).click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };

$('#example').onclick = () => { $('#address').value = 'So11111111111111111111111111111111111111112'; };
submit('#analyze', () => run('/api/analyze', {input: $('#address').value.trim()}));
submit('#econ', f => run('/api/economics', collect(f)));
submit('#sim', () => run('/api/simulate', {transaction: $('#tx').value.replace(/\s+/g, '')}));
submit('#feature', f => run('/api/feature', collect(f)));

let histogram = [];
function draw() {
  const c = $('#sphere').getContext('2d'), R = 150, max = Math.max(1, ...histogram); c.clearRect(0, 0, 500, 360); c.strokeStyle = '#a9b8cb'; c.beginPath(); c.arc(250, 180, R, 0, 7); c.stroke();
  Array.from({length: 256}, (_, i) => { const y = 1 - 2 * (i + .5) / 256, r = Math.sqrt(1 - y * y), a = i * 2.399963; return {x: r * Math.cos(a), y, z: r * Math.sin(a), n: histogram[i] || 0}; }).sort((a, b) => a.z - b.z)
    .forEach(p => { c.fillStyle = p.n ? `rgba(29,73,224,${.4 + .6 * p.n / max})` : `rgba(12,35,82,${.12 + .2 * (p.z + 1) / 2})`; c.beginPath(); c.arc(250 + R * p.x, 180 + R * p.y, p.n ? 3 + 8 * Math.sqrt(p.n / max) : 1.6, 0, 7); c.fill(); });
}
submit('#byteForm', async () => {
  const j = await run('/api/lab', {hex: $('#hex').value}); if (!j) return; histogram = j.fingerprint.histogram; draw();
  const t = el('table'), h = t.insertRow(); ['Best guesses', 'By frequency', 'By repetition', 'Both'].forEach(x => h.append(el('th', x)));
  for (let i = 0; i < 5; i++) { const r = t.insertRow(); r.insertCell().textContent = i + 1; for (const k of ['baseline', 'cache', 'hybrid']) { const p = j.prediction[k][i]; r.insertCell().textContent = p ? `${p.byte} (${(100 * p.p).toFixed(1)}%)` : 'None'; } }
  $('#predictions').replaceChildren(el('h3', 'What comes next'), t);
});

const task = () => choose($('#agentRun'), $('#agentTask').value); $('#agentTask').onchange = task; task();
submit('#agentCreate', async f => { const a = await run('/api/agents/create', collect(f)); if (a) $('#agentId').value = a.id; });
submit('#agentRun', async f => {
  const {id, task: t, ...input} = collect(f), a = await run('/api/agents/run', {id, task: t, input});
  if (a) { const k = $('#kernelForm'); k.querySelector('[data-ops~="kernel/identity"] input').value = id; k.querySelector('[data-ops="evidence/replay"] input').value = a.events.length - 1; k.querySelector('textarea').value = JSON.stringify(input); }
});
$('#agentRead').onclick = () => run('/api/agents/get', {id: $('#agentId').value.trim()});

const deep = () => { const op = $('#deepOp').value; choose($('#deepForm'), op); $('#deepLabel').textContent = {asset: 'Token address', portfolio: 'Wallet address', history: 'Any address', capture: 'Transaction signature'}[op] || ''; }; $('#deepOp').onchange = deep; deep();
submit('#deepForm', f => { const d = collect(f); return run('/api/' + $('#deepOp').value, d); });
const kern = () => choose($('#kernelForm'), $('#kernelOp').value, $('#kernelStep').value); $('#kernelOp').onchange = $('#kernelStep').onchange = kern; kern();
submit('#kernelForm', f => run('/api/' + $('#kernelOp').value, collect(f)));

$('#sbicExample').onclick = async () => { const j = await run('/api/sbic/example'); if (j) { $('#sbicCorpus').value = j.hex; $('#sbicProvenance').textContent = 'Loaded Spherica’s own source code. This is not blockchain data.'; } };
$('#sbicCapture').onclick = async () => { const j = await run('/api/sbic/corpus', {signatures: $('#sbicSignatures').value.trim().split(/\s+/)}); if (j) { $('#sbicCorpus').value = j.hex; $('#sbicProvenance').textContent = `Loaded ${j.transactions.length} transactions, ${j.bytes} bytes. Similar transactions may land in both the training and test parts, which flatters the scores.`; } };
submit('#sbicTrain', async () => { const j = await run('/api/sbic/train', {hex: $('#sbicCorpus').value, epochs: Number($('#sbicEpochs').value)}); if (j) out.prepend(el('h3', 'How well each method predicted the held-back bytes (lower bits per byte is better)'), view(Object.entries(j.scores).map(([method, s]) => ({method: label(method), bitsPerByte: s.bitsPerByte, correctFirstGuess: (100 * s.accuracy).toFixed(1) + '%'})))); });
submit('#sbicPredict', async () => {
  const j = await run('/api/sbic/predict', {hex: $('#sbicContext').value}); if (!j) return;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), dot = (x, y, r, fill) => { const c = document.createElementNS(NS, 'circle'); for (const [k, v] of Object.entries({cx: x, cy: y, r, fill})) c.setAttribute(k, v); svg.append(c); };
  for (const [k, v] of Object.entries({viewBox: '0 0 240 240', width: 240, role: 'img', 'aria-label': 'The model state, first three of its coordinates'})) svg.setAttribute(k, v);
  dot(120, 120, 100, '#f6f9fb'); dot(120 + 100 * j.state[0], 120 - 100 * j.state[1], 6 + 3 * j.state[2], '#1d49e0'); $('#sbicState').replaceChildren(el('h3', 'Model state'), svg, el('p', 'The dot shows three of the model’s 16 measured coordinates: two set its position and one its size.', {className: 'hint'}));
});
draw();
$('#upgrades').onclick = async () => { const j = await run('/api/upgrades'); if (j) $('#output').prepend(el('p', `${j.on} on, ${j.waiting} waiting to switch on, ${j.notStarted} not started.`)); };
$('#agentList').onclick = () => run('/api/agents');
submit('#agentHelp', async f => { const {id, task: t, ...input} = collect($('#agentRun')); await run('/api/agents/delegate', {id, helper: collect(f).helper, task: t, input}); });
submit('#agentEvolve', () => run('/api/agents/evolve', {id: $('#agentId').value.trim()}));
health.then(h => { if (!h.kernelProgram) { $('#agentAnchor button').disabled = true; $('#agentAnchor .status').textContent = 'The agent program is not live on mainnet yet. It works in practice mode.'; } });
flow($('#agentAnchor'), $('#review'), async authority => { const id = $('#agentId').value.trim(); if (!id) throw Error('Enter an agent ID above first.'); const r = await post('/api/agents/anchor', {id, authority}); return {transaction: r.transaction, lines: [r.step === 'create' ? 'Create this agent’s account on chain. Do this again afterwards to record its journal.' : `Record the current journal. ${r.recorded} recorded so far.`, `The account is ${r.account}.`]}; });
health.then(h => { if (h.public) for (const t of ['agents', 'sbic', 'kernel']) $(`[data-tab=${t}]`).hidden = true; });
