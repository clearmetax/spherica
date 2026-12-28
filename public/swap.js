import {$, post, el, cut, header, flow, toUnits, fromUnits} from './review.js';
header();
const known = {SOL: {address: 'So11111111111111111111111111111111111111112', symbol: 'SOL', decimals: 9, verified: true}, USDC: {address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', decimals: 6, verified: true}}, chosen = {from: known.SOL, to: known.USDC};
for (const side of ['from', 'to']) { let t; $('#' + side).oninput = e => { chosen[side] = null; clearTimeout(t); const q = e.target.value.trim(); if (q.length < 2) return; t = setTimeout(async () => { try {
  const found = await post('/api/tokens', {query: q}), box = $('#picks'); if (e.target.value.trim() !== q) return; box.replaceChildren(el('p', found.length ? `Which one do you want to ${side === 'from' ? 'pay with' : 'receive'}?` : 'No token matches that.'));
  for (const k of found) { const b = el('button', `${k.symbol}, ${k.name}, ${cut(k.address)}${k.verified ? '' : ' (not verified)'}`, {type: 'button', className: 'link', title: k.address}); b.onclick = () => { chosen[side] = k; e.target.value = k.symbol; box.replaceChildren(el('p', `Using ${k.symbol}: ${k.address}`, {className: 'hint'})); }; box.append(b); }
} catch (x) { $('#picks').replaceChildren(el('p', x.message, {className: 'bad'})); } }, 400); }; }
flow($('#swap'), $('#review'), async owner => {
  const {from, to} = chosen; if (!from || !to) throw Error('Choose both tokens from the list.'); const amount = toUnits($('#amount').value, from.decimals), s = await post('/api/swap', {from: from.address, to: to.address, amount, owner, slippageBps: Number($('#slip').value)});
  return {transaction: s.transaction, lines: [`Pay ${fromUnits(amount, from.decimals)} ${from.symbol}.`, `Receive about ${fromUnits(s.receive, to.decimals)} ${to.symbol}, and never less than ${fromUnits(s.atLeast, to.decimals)}.`, `Goes through ${s.route.join(', then ')}.`, Number(s.priceImpactPercent) > 1 && `Your own trade moves the price by ${s.priceImpactPercent}%.`, !to.verified && `${to.symbol} is not verified by Jupiter. Check its address: ${to.address}`, s.warning]};
});
