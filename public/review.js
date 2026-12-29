// Shared by every page: the header wallet button, and the one path from an unsigned transaction to a sent one.
import {wallets, connect, wallet, onWallet, sign, practiceWallet, useChain, disconnect} from './wallet.js';
export const $ = s => document.querySelector(s);
export const post = async (path, data) => { let r, j; try { r = await fetch(path, data ? {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(data)} : {}); } catch { throw Error('Spherica could not be reached. Check your connection, then try again.'); } try { j = await r.json(); } catch { throw Error('Spherica gave an answer that could not be read. Try again in a minute.'); } if (!r.ok) throw Error(j.error || 'Something went wrong. Try again.'); return j; };
export const cut = a => a.slice(0, 4) + '…' + a.slice(-4), plural = (n, a, b = a + 's') => `${n} ${n === 1 ? a : b}`;
export const el = (tag, text, props = {}) => { const e = Object.assign(document.createElement(tag), props); if (text !== undefined && text !== null) e.textContent = text; return e; };
export const health = post('/api/health');
export const toUnits = (s, d) => { s = s.trim().replace(/,/g, ''); if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) throw Error('Enter a number'); const [a, b = ''] = s.split('.'); if (b.length > d) throw Error(`Use at most ${d} decimal places`); return String(BigInt((a || '0') + b.padEnd(d, '0'))); };
export const fromUnits = (v, d) => { const s = String(v).padStart(d + 1, '0'), a = s.slice(0, s.length - d), b = d ? s.slice(-d).replace(/0+$/, '') : ''; return a.replace(/\B(?=(\d{3})+$)/g, ',') + (b ? '.' + b : ''); };

let cluster = ''; const explorer = s => cluster === null ? null : `https://explorer.solana.com/tx/${s}${cluster}`;
/** Sets a status line, with an optional link after the words. */
export const note = (e, text, tone = '', href) => { e.textContent = text; e.className = `${e.classList.contains('status') ? 'status ' : ''}${tone}`; if (href) e.append(' ', el('a', 'See it on Solana Explorer', {href, target: '_blank', rel: 'noreferrer'})); };
export async function header() {
  for (const a of document.querySelectorAll('header nav a')) if (a.getAttribute('href') === location.pathname) a.setAttribute('aria-current', 'page');
  const nav = $('header nav'), b = el('button', 'Connect wallet', {type: 'button', id: 'wallet'}), menu = el('div', null, {id: 'walletmenu', hidden: true}); nav.append(b, menu);
  health.then(h => { if (h.hosted) { const a = el('a', 'Account', {href: '/account'}); if (location.pathname === '/account') a.setAttribute('aria-current', 'page'); b.before(a); } }); if (!$('footer')) { const f = el('footer'); f.append(el('a', 'How it works', {href: '/how'}), el('a', 'For developers', {href: '/developers'}), el('a', 'Code', {href: 'https://github.com/clearmetax/spherica', rel: 'noreferrer'})); document.body.append(f); }
  onWallet(w => { b.textContent = w ? `${w.name} ${cut(w.address)}` : 'Connect wallet'; }); const h = await health; cluster = h.practice ? null : h.network === 'devnet' ? '?cluster=devnet' : '';
  b.setAttribute('aria-expanded', 'false'); const shut = () => { menu.hidden = true; b.setAttribute('aria-expanded', 'false'); }; document.addEventListener('click', e => { if (!menu.contains(e.target) && e.target !== b) shut(); }); document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { shut(); b.focus(); } });
  if (h.practice) document.body.prepend(el('p', 'Practice mode: a private test network with play money. Nothing here is real.', {id: 'practice'}));
  if (h.network === 'devnet') { useChain('solana:devnet'); document.body.prepend(el('p', 'Devnet: Solana’s public test network. The money here has no value. Set your wallet to devnet too.', {id: 'practice'})); }
  b.onclick = async () => {
    if (!menu.hidden) return shut(); menu.replaceChildren(); menu.hidden = false; b.setAttribute('aria-expanded', 'true'); const pick = (name, act) => { const x = el('button', name, {type: 'button'}); x.onclick = async () => { try { x.disabled = true; await act(); shut(); } catch (e) { x.disabled = false; menu.append(el('p', e.message)); } }; menu.append(x); };
    if (wallet()) return pick('Disconnect', async () => disconnect());
    if (h.practice) return pick('Make a practice wallet', async () => { const w = await practiceWallet(), {signature} = await post('/api/practice/airdrop', {address: w.address}); await landed(signature); onLanded.forEach(f => f()); });
    for (const w of wallets()) pick(w.name, () => connect(w)); if (!wallets().length) menu.append(el('p', 'No Solana wallet was found in this browser. Install one, then reload.'));
  };
}
export const onLanded = new Set();
export async function landed(signature) { for (let i = 0; i < 60; i++) { const r = await post('/api/outcome', {signature}); if (r.error) throw Error(`It landed but failed. ${r.error}`); if (r.found && r.state !== 'processed') return r; await new Promise(z => setTimeout(z, 1000)); } throw Error('It has not landed after a minute. It may still land, so check your wallet before trying again.'); }
const confirmed = (box, text, label) => new Promise(ok => { const p = el('p', text, {className: 'bad'}), y = el('button', label, {type: 'button'}), n = el('button', 'Do not send', {type: 'button', className: 'main'}), row = el('div', null, {className: 'row'}); row.append(n, y); const d = el('div'); d.append(p, row); box.append(d); y.onclick = () => { d.remove(); ok(true); }; n.onclick = () => { d.remove(); ok(false); }; });
/** Signs in the wallet, checks what came back, sends it, waits for the result. */
export async function signAndSend({transaction, evidence, box, say}) {
  say('Waiting for your wallet.'); const signed = await sign(transaction); say('Checking it once more.'); let r = await post('/api/send', {transaction: signed, reviewed: transaction, evidence});
  if (r.status === 'changed') { if (!await confirmed(box, `Your wallet added steps you did not review: ${r.added.join(', ')}. With them, ${plural(r.radius, 'party', 'parties')} can change it.`, 'Send it anyway')) { say('Not sent.'); return null; } r = await post('/api/send', {transaction: signed, reviewed: transaction, evidence, acceptAdded: true}); }
  if (r.status === 'would fail') throw Error(`Not sent, because it would fail. ${r.error}`); say('Sent. Waiting for it to land.'); await landed(r.signature); say('Done.', 'good', explorer(r.signature)); onLanded.forEach(f => f()); return r.signature;
}
/** Shows a built transaction: what it does, who can change it, then the button. */
export async function review(box, {transaction, lines, after, holdSeconds = 120, holdText}) {
  const status = el('p', 'Reading who can change it.', {className: 'status'}), say = (t, tone, href) => note(status, t, tone, href); const ul = el('ul'); lines.filter(Boolean).forEach(l => ul.append(el('li', l))); box.replaceChildren(el('h2', 'Check before you sign'), ul, status); box.hidden = false; box.scrollIntoView({block: 'nearest'});
  const h = await health, r = await post('/api/radius', {input: transaction}), who = el('p'), names = [...new Set(r.controllers.flatMap(c => c.controls.map(x => x.name || cut(x.address))))];
  who.textContent = r.unresolved.length ? `Part of it could not be read: ${r.unresolved[0].reason}. Do not treat it as safe.` : r.radius ? `${plural(r.radius, 'party', 'parties')} can change what this does, through ${names.slice(0, 5).join(', ')}${names.length > 5 ? ' and more' : ''}.` : 'Nobody can change what this does.'; if (r.unresolved.length) who.className = 'bad'; status.before(who);
  let hold; if (h.holdProgram && r.evidence.items.length && !r.unresolved.length && (!r.proposals?.length || r.createsProposal)) { const l = el('label', null, {className: 'tick'}); hold = el('input', null, {type: 'checkbox', checked: true}); l.append(hold, holdText || ' Make it fail if any of them changes something first'); status.before(l); }
  const go = el('button', 'Sign and send', {type: 'button', className: 'main'}); status.before(go); say('');
  go.onclick = async () => { go.disabled = true; try { let t = transaction; if (hold?.checked) { say('Adding the hold.'); t = (await post('/api/guard', {transaction, evidence: r.evidence, deadlineSeconds: holdSeconds})).transaction; } const id = await signAndSend({transaction: t, evidence: r.evidence, box, say}); if (!id) go.disabled = false; else if (after) await after(id, say); } catch (e) { say(e.message, 'bad'); go.disabled = false; } };
}
/** Wires a form that needs a wallet and ends in a review. */
export const flow = (form, box, build) => { form.onsubmit = async e => { e.preventDefault(); const b = e.submitter || form.querySelector('button'), s = form.querySelector('.status'); s.className = 'status'; b.disabled = true; box.hidden = true; try { if (!wallet()) throw Error('Connect a wallet first, at the top of the page.'); s.textContent = 'Preparing it.'; const r = await build(wallet().address, b.value); s.textContent = ''; await review(box, r); } catch (x) { s.textContent = x.message; s.className = 'status bad'; } finally { b.disabled = false; } }; };
