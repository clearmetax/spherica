import {$, post, cut, plural, header, health, signAndSend, note, el, review, flow, toUnits, fromUnits} from './review.js';
import {wallet} from './wallet.js';
header();
const NS = 'http://www.w3.org/2000/svg';
let hosted = false, source = null, ready = null, reading = null, moved = new Set(), run = 0, holdProgram = null, watchSeconds = 300, alerts = false;
const say = (t, tone, href) => note($('#status'), t, tone, href);
const ago = d => d === null || d === undefined ? 'at an unknown date' : d < 1 / 24 ? 'in the last hour' : d < 1 ? `${plural(Math.round(d * 24), 'hour')} ago` : `${plural(Math.round(d), 'day')} ago`;
const delay = s => !s ? 'no delay' : s >= 86400 ? `${plural(Math.round(s / 86400), 'day')} delay` : s >= 3600 ? `${plural(Math.round(s / 3600), 'hour')} delay` : `${plural(Math.round(s / 60), 'minute')} delay`;
const holder = c => c.type === 'key' ? 'One key' : c.type === 'multisig' ? (c.configAuthority ? `${c.threshold} of ${c.voters}, but one key can edit the group` : `${c.threshold} of ${c.voters} signers, ${delay(c.timelockSeconds)}`) : c.type === 'pending' ? 'Looking up who holds it' : 'A program we could not trace';
const add = (parent, tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; parent.append(e); return e; };
const isGone = c => c.controls.some(x => moved.has(x.address));

function globe() {
  const g = $('#globe'), was = g.querySelector('.seal')?.classList.contains('shut'); g.replaceChildren();
  const C = 360, rings = [[88, '1 signature'], [150, '2'], [205, '3'], [255, '4 or more'], [300, 'untraced']];
  for (const [r, n] of rings) { add(g, 'circle', {class: 'ring', cx: C, cy: C, r}); add(g, 'text', {class: 'ringname', x: C, y: C - r - 6, 'text-anchor': 'middle'}, n); }
  const seal = add(g, 'circle', {class: 'seal', cx: C, cy: C, r: 334, pathLength: 1, transform: `rotate(-90 ${C} ${C})`});
  const list = reading?.controllers || [];
  list.forEach((c, i) => {
    // Start on the right and leave the top clear for the ring labels.
    const a = (-60 + 300 * (i + .5) / list.length) * Math.PI / 180, r = rings[c.signatures ? Math.min(c.signatures, 4) - 1 : 4][0], x = C + r * Math.cos(a), y = C + r * Math.sin(a);
    const k = add(g, 'g', {class: (isGone(c) ? 'gone ' : '') + (c.signatures === 1 ? 'near' : '')});
    add(k, 'line', {class: 'tie', x1: C, y1: C, x2: x, y2: y}); add(k, 'circle', {class: 'dot', cx: x, cy: y, r: 9 + 3 * Math.min(4, c.controls.length - 1)});
    const left = Math.cos(a) < 0, name = c.controls[0].name || cut(c.controls[0].address), more = new Set(c.controls.map(x => x.address)).size - 1;
    add(k, 'text', r > 180 ? {class: 'who', x, y: y + (Math.sin(a) > .5 ? -22 : 36), 'text-anchor': 'middle'} : {class: 'who', x: x + (left ? -20 : 20), y: y + 6, 'text-anchor': left ? 'end' : 'start'}, name + (more ? ` +${more}` : ''));
  });
  add(g, 'circle', {class: 'core', cx: C, cy: C, r: 16});
  if (reading) { if (moved.size) seal.classList.add('broken'); else if (was) { seal.style.transition = 'none'; seal.classList.add('shut'); } else requestAnimationFrame(() => requestAnimationFrame(() => seal.classList.add('shut'))); }
}
function headline() {
  const n = reading.radius, landed = !!reading.landedSlot, what = reading.format === 'address' ? 'this' : reading.proposals?.length ? 'what this proposal does' : landed ? 'a transaction like this' : 'this transaction';
  $('#headline').textContent = reading.unresolved.length ? (n ? `At least ${n} ${n === 1 ? 'party' : 'parties'} can change ${what}.` : 'Part of this could not be read.') : n === 0 ? `Nobody can change ${what}.` : `${n} ${n === 1 ? 'party' : 'parties'} can change ${what}.`;
  const known = reading.controllers.map(c => c.signatures).filter(Boolean), few = known.length ? Math.min(...known) : null, parts = [];
  if (landed) parts.push('This one has already landed, so it is settled.');
  if (reading.unresolved.length) parts.push('Do not treat this as safe: see what is missing below.');
  if (reading.proposals?.some(p => p.kind === 'config')) parts.push('It changes the multisig’s own members or rules.');
  if (few) parts.push(few === 1 ? 'The easiest takes one signature.' : `The easiest takes ${few} signatures.`);
  if (reading.newestCodeDays !== null) parts.push(`The newest code in it went live ${ago(reading.newestCodeDays)}.`);
  if (reading.neverExpires) parts.push('It uses a durable nonce, so once signed it stays valid until someone sends it.');
  $('#lede').textContent = parts.join(' ') || 'Every program in it is permanent.';
}
function parties() {
  $('#list').replaceChildren(...reading.controllers.map(c => {
    const li = document.createElement('li'); if (isGone(c)) li.className = 'gone';
    const s = document.createElement('strong'); s.textContent = holder(c);
    const d = document.createElement('div');
    for (const x of c.controls) { const p = document.createElement('p'); const by = x.name || cut(x.address); p.textContent = x.kind === 'code' ? `Can replace ${by}. Last replaced ${ago(x.ageDays)}.` : `Can ${x.can} for ${by}.`; if (moved.has(x.address)) p.textContent += ' Changed since you read it.'; p.title = x.address; d.append(p); }
    const m = document.createElement('small'); if (c.multisig) m.append('Multisig ', el('a', c.multisig, {href: `/?q=${c.multisig}`})); else m.textContent = c.address; d.append(m); li.append(s, d); return li;
  }));
  $('#parties').hidden = !reading.controllers.length; $('#rest').hidden = false;
  const names = reading.fixed.map(x => x.name || cut(x.address)), net = reading.network.map(x => x.name || cut(x.address));
  $('#fixed').textContent = [names.length ? `${names.join(', ')}: ${names.length === 1 ? 'this program is' : 'these programs are'} permanent.` : 'No program here is permanent.', net.length ? `${net.join(', ')}: part of Solana itself, changed only by a network upgrade.` : ''].join(' ');
  $('#limits').replaceChildren(...[...reading.unresolved.map(u => `${u.name || cut(u.address)} could not be read: ${u.reason}.`), ...reading.limits].map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
}
const item = (title, lines, small, cls) => {
  const li = document.createElement('li'), s = document.createElement('strong'), d = document.createElement('div'); if (cls) li.className = cls; s.textContent = title;
  for (const l of lines) { const p = document.createElement('p'); p.textContent = l; d.append(p); } if (small) { const m = document.createElement('small'); m.textContent = small; d.append(m); } li.append(s, d); return li;
};
const button = (text, act) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = act; return b; };
const votes = p => p.threshold ? `${p.approvals} of the ${p.threshold} approvals it needs` : `${p.approvals} approvals so far`;
const oldRules = (p, need) => p.status === 'approved' && p.kind !== 'config' && need && p.approvals !== null && p.approvals < need ? `It was approved with ${p.approvals}, before the multisig required ${need}. Squads will still allow it to run. Cancel it if nobody wants it.` : null;
const trials = new Map();
async function tryOut(id) { // approved proposals only: would it still run today?
  for (const p of reading.proposals || []) { if (p.status !== 'approved' || p.kind !== 'vault' || p.governance || !p.timelockSeconds && p.timelockSeconds !== 0 || trials.has(p.proposal)) continue;
    try { const t = await post('/api/trial', {proposal: p.proposal}); trials.set(p.proposal, t.runs ? 'A trial run just now succeeded, so it would run today.' : t.runs === false ? 'A trial run just now failed, so it would not run today. That can change.' : null); } catch { /* the reading stands without it */ } if (id === run) inside(); }
}
function inside() {
  const list = reading.proposals || []; $('#inside').hidden = !list.length;
  $('#proposals').replaceChildren(...list.map(p => item(p.index ? `Proposal ${p.index}` : 'New proposal', [
    p.kind === 'config' ? 'Changes the multisig itself. Runs no other program.' : p.calls.length ? p.steps?.length ? p.steps[0] : `Runs ${p.calls.map(c => c.name || cut(c.address)).join(', ')}.` : p.governance ? 'It is a vote only. Nothing runs if it passes.' : 'Its contents could not be read.',
    p.governance ? 'This is a DAO vote. The DAO’s own page shows how it stands.' : p.index ? `Status: ${p.status}, ${votes(p)}${p.timelockSeconds ? `, then a ${delay(p.timelockSeconds)}` : ''}.` : 'It does not exist until this transaction lands.',
    ...(p.steps || []).slice(1),
    ...(trials.get(p.proposal) ? [trials.get(p.proposal)] : []),
    ...(oldRules(p, p.threshold) ? [oldRules(p, p.threshold)] : []),
    ...(p.configAuthority ? ['One key can change who is in this multisig.'] : [])], `${p.governance ? 'Governance' : 'Multisig'} ${p.multisig}`)));
  list.forEach((p, i) => { const can = !p.governance && p.timelockSeconds !== null && p.index && {active: ['approve', 'reject'], approved: p.kind === 'batch' ? ['cancel'] : ['run', 'cancel']}[p.status]; if (can) { const row = el('div', null, {className: 'row'}); for (const x of can) row.append(button({approve: 'Approve it', reject: 'Reject it', run: 'Run it', cancel: 'Vote to cancel it'}[x], () => vote(p, x))); $('#proposals').children[i].lastChild.append(row); } });
}
// Squads v4 members can act here. Approving or running is refused if anything changed since this page read it.
async function vote(p, action) {
  const box = $('#review'); box.hidden = false; box.replaceChildren(el('p', 'Preparing it.')); box.scrollIntoView({block: 'nearest'});
  try { if (!wallet()) throw Error('Connect a wallet that belongs to this multisig, at the top of the page.'); if (['approve', 'run'].includes(action) && reading.unresolved.length) throw Error('Part of this proposal could not be read, so Spherica will not help approve or run it.');
    const r = await post('/api/proposal/act', {proposal: p.proposal, member: wallet().address, action, evidence: reading.evidence}); await review(box, {transaction: r.transaction, lines: r.lines, after: async () => { trials.delete(p.proposal); await read(p.proposal); }}); }
  catch (e) { box.replaceChildren(el('p', e.message, {className: 'bad'})); }
}
function team(r) {
  reading = r; moved = new Set(); for (const id of ['parties', 'rest', 'inside']) $('#' + id).hidden = true;
  $('#headline').textContent = r.open.length ? `${plural(r.open.length, 'proposal')} waiting in this multisig.` : 'Nothing is waiting in this multisig.';
  $('#lede').textContent = `It takes ${r.threshold} of ${r.voters} signers, with ${delay(r.timelockSeconds)}.${r.configAuthority ? ' One key can change who is in it.' : ''}`;
  $('#teaminfo').textContent = `Checked the last ${r.looked} of ${r.total} proposals. Read one to see who can change what it does.`;
  $('#waiting').replaceChildren(...r.open.map(p => { const li = item(`Proposal ${p.index}`, [`${p.status[0].toUpperCase() + p.status.slice(1)}, ${p.approvals} of ${r.threshold} approvals.`, ...(r.version !== 3 && oldRules(p, r.threshold) ? [oldRules(p, r.threshold)] : [])], p.proposal); li.lastChild.append(document.createElement('br'), button('Read it', () => { $('#input').value = p.proposal; scrollTo({top: 0}); read(p.proposal); })); return li; }));
  $('#payment').hidden = r.version === 3; $('#review').hidden = true;
  $('#team').hidden = false; $('#actions').hidden = false; $('#again').hidden = true; $('#save').hidden = true; $('#guard').hidden = true; $('#sendbox').hidden = true; $('#nohold').hidden = true; $('#held').hidden = true;
  const shown = reading; reading = null; globe(); reading = shown;
}
async function watches() {
  const {watches: list} = await post('/api/watch'); $('#watching').hidden = false; $('#watchnow').hidden = !list.length; $('#watchinfo').textContent = list.length ? '' : 'Nothing yet. Read something above and choose “Watch it for me”, or add an account a protocol keeps its settings in.';
  $('#watches').replaceChildren(...list.map(w => {
    const bad = w.moved?.length || w.changed || w.error, state = w.error ? `Last check failed: ${w.error}` : w.kind === 'account' ? (w.changed ? 'Its contents changed.' : 'Nothing has changed.') : w.kind === 'multisig' ? `${plural(w.open.length, 'proposal')} waiting.${Object.entries(w.proposals || {}).filter(([, p]) => p.moved.length || p.replacedBefore.length).map(([i]) => ` Something changed under proposal ${i}.`).join('')}` : w.moved.length ? `Changed: ${w.moved.map(m => m.name || cut(m.subject)).join(', ')}.` : 'Nothing has changed.';
    const li = item(w.name, [state, ...w.events.slice(0, 5).map(e => `${new Date(e.at).toLocaleString()}: ${e.message}`)], `Last checked ${new Date(w.checkedAt).toLocaleString()}`, bad ? 'gone' : 'good');
    li.lastChild.append(document.createElement('br'), button('Stop watching', async () => { try { await post('/api/watch/remove', {id: w.id}); await watches(); } catch (e) { say(e.message, 'bad'); } })); return li;
  }));
}
const show = () => { headline(); inside(); parties(); globe(); $('#team').hidden = true; $('#actions').hidden = $('#again').hidden = $('#save').hidden = false;
  const vote = reading.proposals?.length && !reading.createsProposal; $('#guard').hidden = !reading.transaction || !holdProgram || !!vote; $('#sendbox').hidden = !reading.transaction; ready = reading.transaction;
  $('#nohold').hidden = !vote || reading.proposals.every(p => ['executed', 'rejected', 'cancelled'].includes(p.status)); $('#nohold').textContent = 'A hold can only go inside a proposal while it is being created. For this one, watch it and check again before you sign.'; };
async function accept(r, id) {
  if (r.kind === 'multisig') { team(r); say(''); return; }
  reading = r; moved = new Set(); $('#held').hidden = true; if (!$('#review .good')) $('#review').hidden = true; show(); say(''); tryOut(id);
  for (const c of r.controllers.filter(c => c.type === 'pending')) {
    let h; try { h = await post('/api/holder', {address: c.address, via: c.via}); } catch { h = {type: 'program', signatures: null}; }
    if (id !== run) return; Object.assign(c, h); show();
  }
}
async function read(input) {
  const id = ++run; $('#go').disabled = $('#example').disabled = true; say('Reading from Solana mainnet.');
  try { const r = await post('/api/radius', {input}); if (id === run) { source = input; history.replaceState(null, '', input.trim().length <= 90 ? `?q=${encodeURIComponent(input.trim())}` : location.pathname); $('#link').hidden = input.trim().length > 90; $('#go').disabled = $('#example').disabled = false; await accept(r, id); } }
  catch (e) { if (id === run) say(e.message, 'bad'); } finally { if (id === run) $('#go').disabled = $('#example').disabled = false; }
}
$('#form').onsubmit = e => { e.preventDefault(); read($('#input').value); };
$('#example').onclick = async () => { $('#example').disabled = true; say('Finding a recent swap.'); try { const {signature} = await post('/api/example'); $('#input').value = signature; await read(signature); } catch (e) { say(e.message, 'bad'); } finally { $('#example').disabled = false; } };
$('#again').onclick = async () => {
  $('#again').disabled = true; say('Checking against mainnet now.');
  try { const r = await post('/api/recheck', {evidence: reading.evidence}); moved = new Set(r.moved.map(m => m.subject)); globe(); parties();
    if (r.holds) say(`Still holds at slot ${r.slot.toLocaleString()}. Nothing you read has changed.`, 'good'); else say(`No longer holds. Changed since you read it: ${r.moved.map(m => m.name || cut(m.subject)).join(', ')}.`, 'bad'); }
  catch (e) { say(e.message, 'bad'); } finally { $('#again').disabled = false; }
};
$('#watch').onclick = async () => {
  $('#watch').disabled = true; say('Adding it.');
  try { const p = reading.proposals?.find(p => p.index), name = reading.kind === 'multisig' ? `Multisig ${cut(reading.multisig)}` : p ? `Proposal ${p.index} of ${cut(p.multisig)}` : reading.controllers.flatMap(c => c.controls.map(x => x.name)).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 3).join(', ') || `Reading ${reading.evidence.seal.slice(0, 8)}`;
    if (hosted) { try { await post('/api/account/watch', {name, reading}); say('Watching. See it on your Account page.', 'good'); } catch (e) { if (e.message !== 'Sign in first') throw e; say('Sign in on the Account page first, then choose this again.', 'bad'); } return; }
    await post('/api/watch/add', {name, reading}); await watches(); say(`Watching. You will hear within seconds of a change while Spherica is running, and it is also checked every ${Math.round(watchSeconds / 60)} minutes${alerts ? ', and alerts go to your webhook' : ''}.`, 'good'); }
  catch (e) { say(e.message, 'bad'); } finally { $('#watch').disabled = false; }
};
$('#account').onsubmit = async e => { e.preventDefault(); const k = $('#accountkey').value.trim(); try { await post('/api/watch/add', {name: `Account ${cut(k)}`, reading: {kind: 'account', address: k}}); $('#accountkey').value = ''; await watches(); } catch (x) { say(x.message, 'bad'); } };
$('#watchnow').onclick = async () => { $('#watchnow').disabled = true; try { await post('/api/watch/check', {}); await watches(); } catch (e) { say(e.message, 'bad'); } finally { $('#watchnow').disabled = false; } };
$('#save').onclick = async () => { try { if (!source) throw Error('This came from a file. Read the original again to make a new passport.'); say('Reading it once more, then signing.'); const p = await post('/api/passport/issue', {input: source}), u = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], {type: 'application/json'})), a = document.createElement('a'); a.href = u; a.download = `spherica-passport-${reading.evidence.seal.slice(0, 8)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); say('Saved.', 'good'); } catch (e) { say(e.message, 'bad'); } };
$('#open').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; source = null;
  try { const p = JSON.parse(await f.text()); if (p.kind === 'radius') { const id = ++run; await accept(p, id); if (id === run) $('#again').click(); return; } // saved before passports were signed
    const r = await post('/api/passport/verify', {passport: p}), id = ++run; await accept(r.reading, id); if (id !== run) return; moved = new Set(r.moved.map(m => m.subject)); globe(); parties();
    say(`${r.mine ? 'Signed by this copy of Spherica' : `Signed by ${r.issuer}, which is not this copy of Spherica`} on ${new Date(r.issuedAt).toLocaleString()}. ${r.holds ? 'It still holds.' : `It no longer holds: ${r.moved.map(m => m.name || cut(m.subject)).join(', ')} changed.`}`, r.holds ? 'good' : 'bad'); }
  catch (x) { say(x.message, 'bad'); }
};
$('#send').onclick = async () => { $('#send').disabled = true; try { await signAndSend({transaction: ready, evidence: reading.evidence, box: $('#sendbox'), say}); } catch (e) { say(e.message, 'bad'); } finally { $('#send').disabled = false; } };
$('#guard').onsubmit = async e => { e.preventDefault(); say('Building.'); try { const g = await post('/api/guard', {transaction: reading.transaction, evidence: reading.evidence, deadlineSeconds: Number($('#deadline').value)}); ready = g.transaction; $('#held').value = g.transaction; $('#held').hidden = false; $('#held').select(); say(`Built, ${g.addedBytes} bytes larger and unsigned.${g.insideProposal ? ' The hold is inside the proposal, so choose a deadline longer than voting takes.' : ''} Sign and send this one instead of the original.`, 'good'); } catch (x) { say(x.message, 'bad'); } };
health.then(h => { ({holdProgram, watchSeconds, alerts} = h); }).catch(() => {});
health.then(h => { if (h.public) { $('#watching').hidden = true; $('#watch').hidden = !h.hosted; hosted = h.hosted; return; } watches().catch(() => {}); setInterval(() => watches().catch(() => {}), 60000); });
globe();
$('#link').onclick = async () => { try { await navigator.clipboard.writeText(location.href); say('Link copied.', 'good'); } catch { say(`Copy this link: ${location.href}`); } };
const asked = new URLSearchParams(location.search).get('q'); if (asked && asked.length <= 90) { $('#input').value = asked; read(asked); }
$('#paytoken').onchange = e => { $('#othertoken').hidden = e.target.value !== 'other'; };
flow($('#pay'), $('#review'), async member => {
  const pick = $('#paytoken').value, net = (await health).network, usdc = {mainnet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', devnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'}[net], mint = pick === 'usdc' ? usdc : pick === 'other' ? $('#paymint').value.trim() : null; if (pick && !mint) throw Error('Enter the token’s address.');
  const d = mint ? pick === 'usdc' ? 6 : (await post('/api/token', {mint})).decimals : 9, amount = toUnits($('#payamount').value, d), to = $('#payto').value.trim(), r = await post('/api/proposal/pay', {multisig: reading.multisig, member, to, amount, ...(mint ? {mint} : {})}), team = reading.multisig;
  return {transaction: r.transaction, holdSeconds: 604800, holdText: ' Put a hold inside: it fails if anything changes first, or after 7 days', lines: [`Create proposal ${r.index}: pay ${fromUnits(amount, r.decimals)} ${r.symbol} to ${to}.`, `The money comes from the vault, ${r.vault}.`, r.approves ? `This also counts as your approval. ${r.needs > 1 ? `It then needs ${r.needs - 1} more.` : 'That is enough approvals, so it can run right away.'}` : `It needs ${r.needs} approvals.`], after: async () => { $('#pay').reset(); $('#input').value = r.proposal; await read(r.proposal); }};
});
health.then(h => { $('#practiceteam').hidden = !h.practice; if (h.practice) $('#example').hidden = true; });
$('#maketeam').onclick = async () => {
  const b = $('#maketeam'); b.disabled = true;
  try {
    if (!wallet()) throw Error('Make a practice wallet first, at the top of the page.'); say('Making it.');
    const m = await post('/api/practice/multisig', {owner: wallet().address});
    if (!await signAndSend({transaction: m.transaction, evidence: {items: [], seal: ''}, box: $('#practiceteam'), say})) return;
    $('#input').value = m.multisig; await read(m.multisig); say('Your practice multisig has 5 SOL of play money. Propose a payment below.', 'good');
  } catch (e) { say(e.message, 'bad'); } finally { b.disabled = false; }
};
