// Watch: keeps readings and tells you when something they depended on changes.
// Runs inside the local server. Stores only public chain data, one JSON file per watch.
import {mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {address, now, safeError, sha} from './util.mjs';
import {recheck, openProposals, many, decodeSquads, readAddress, changedItems} from './radius.mjs';
import {proposalStatus} from './squads.mjs';

const MAX = 100, KEEP = 50, DEEP = 30; // proposals followed closely in one multisig, newest first
const and = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`, short = a => `${a.slice(0, 4)}…${a.slice(-4)}`;
const rules = q => ({threshold: q.threshold, voters: q.voters, timelockSeconds: q.timelockSeconds, configAuthority: q.configAuthority});
const words = q => `${q.threshold} of ${q.voters}${q.timelockSeconds ? `, ${q.timelockSeconds} second delay` : ''}${q.configAuthority ? ', one key can edit the group' : ''}`;
const text = (v, what, max) => { if (typeof v !== 'string' || !v.trim() || v.length > max) throw Error(`${what} must contain 1 to ${max} characters`); return v.trim(); };

export class WatchStore {
  constructor(dir, rpc, alert = async () => {}) { this.dir = dir; this.rpc = rpc; this.alert = alert; this.busy = null; mkdirSync(dir, {recursive: true}); }
  path(id) { if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid watch ID'); return join(this.dir, id + '.json'); }
  list() { return readdirSync(this.dir).filter(f => /^[a-f0-9-]{36}\.json$/.test(f)).flatMap(f => { try { return [JSON.parse(readFileSync(join(this.dir, f), 'utf8'))]; } catch (e) { console.error(`Watch: skipped a damaged file, ${f}: ${e.message}`); return []; } }).sort((a, b) => b.addedAt.localeCompare(a.addedAt)); }
  save(w) { const p = this.path(w.id), t = p + '.tmp'; writeFileSync(t, JSON.stringify(w, null, 2), {mode: 0o600}); renameSync(t, p); return w; }
  remove(id) { unlinkSync(this.path(id)); return {removed: id}; }
  async add({name, reading}) {
    if (this.list().length >= MAX) throw Error(`This copy watches at most ${MAX} things`);
    const w = {id: randomUUID(), name: text(name, 'Name', 80), addedAt: now(), checkedAt: null, error: null, events: [], moved: []};
    if (reading?.kind === 'multisig') { if (reading.version === 3) throw Error('Watching a whole Squads v3 multisig is not supported. Watch one of its proposals instead.'); address(reading.multisig); const q = await openProposals(this.rpc, reading.multisig); Object.assign(w, {kind: 'multisig', multisig: reading.multisig, rules: rules(q), open: q.open.map(p => p.index), total: q.total, proposals: {}}); for (const p of q.open.slice(0, DEEP)) w.proposals[p.index] = await this.follow(p); }
    else if (reading?.kind === 'radius') {
      const {seal, slot, items} = reading.evidence || {}; if (!Array.isArray(items) || !items.length) throw Error('Nothing in that reading can change, so there is nothing to watch');
      const teams = [...new Set((reading.controllers || []).filter(c => c.type === 'multisig' && c.version === 4).map(c => address(c.multisig)))].slice(0, 48);
      Object.assign(w, {kind: 'reading', evidence: {seal, slot, items}, teams: await this.teams(teams)});
      w.moved = (await recheck(w.evidence, this.rpc)).moved; // also validates the evidence
    } else if (reading?.kind === 'account') Object.assign(w, {kind: 'account', address: address(reading.address), print: await this.print(reading.address)});
    else throw Error('That is not a Spherica reading');
    w.checkedAt = now(); return this.save(w);
  }
  /** Reads what one waiting proposal would run, so later changes under it can be noticed. */
  async follow(p) {
    const r = await readAddress(p.proposal, this.rpc, {holders: false}), days = (Date.now() / 1000 - p.since) / 86400, code = r.controllers.flatMap(c => c.controls).filter(x => x.kind === 'code');
    return {proposal: p.proposal, status: p.status, runs: r.proposals[0].kind === 'config' ? ['the multisig’s own settings'] : r.proposals[0].calls.map(x => x.name || short(x.address)), radius: r.radius, does: (r.proposals[0].steps || []).slice(0, 3), unread: r.unresolved.length > 0, items: r.evidence.items, moved: [], replacedBefore: code.filter(x => x.ageDays !== null && x.ageDays < days).map(x => x.name || short(x.address))};
  }
  async proposals(w, q) {
    const say = [], open = new Map(q.open.slice(0, DEEP).map(p => [p.index, p])), first = !w.proposals, was = w.proposals || {}, next = {}, gone = Object.keys(was).filter(i => !open.has(i) && !q.open.some(p => p.index === i));
    if (gone.length) { const end = await proposalStatus(this.rpc, gone.map(i => was[i].proposal)); for (const i of gone) { const s = end.get(was[i].proposal); say.push(['executed', 'rejected', 'cancelled'].includes(s) ? `Proposal ${i} was ${s}.` : `Proposal ${i} can no longer run.`); } }
    for (const [i, p] of open) {
      if (was[i]) { next[i] = was[i]; if (was[i].status !== p.status) { if (p.status === 'approved') say.push(`Proposal ${i} has enough approvals${q.timelockSeconds ? ' and can run after the delay' : ' and can run now'}.`); next[i].status = p.status; } continue; }
      const f = next[i] = await this.follow(p); if (first) continue;
      say.push(`Proposal ${i} was opened. It runs ${and(f.runs) || 'something that could not be read'}.${f.does?.length ? ' ' + f.does.join(' ') : ''}${f.unread ? ' Part of it could not be read, so do not treat it as safe.' : f.radius ? ` ${f.radius} ${f.radius === 1 ? 'party' : 'parties'} can change what it does.` : ''}`);
    }
    const moved = await changedItems(Object.values(next).flatMap(p => p.items), this.rpc);
    for (const [i, p] of Object.entries(next)) { const now = p.items.filter(moved), fresh = now.filter(m => !p.moved.includes(m.address)); if (fresh.length) say.push(`${and(fresh.map(m => m.name || short(m.subject)))} changed while proposal ${i} is waiting. Read it again before anyone signs or runs it.`); p.moved = now.map(m => m.address); }
    w.proposals = next; return say;
  }
  // For settings a protocol keeps in its own account. Balance changes are ignored.
  async print(k) { const a = (await many(this.rpc, [k])).accounts.get(k); return a ? sha(Buffer.concat([Buffer.from(a.owner), a.data])) : null; }
  /** Every account whose change matters, for live updates. */
  addresses() { return this.list().flatMap(w => w.kind === 'account' ? [w.address] : w.kind === 'multisig' ? [w.multisig, ...Object.values(w.proposals || {}).flatMap(p => [p.proposal, ...p.items.map(i => i.address)])] : [...w.evidence.items.map(i => i.address), ...Object.keys(w.teams)]); }
  async teams(keys) { if (!keys.length) return {}; const {accounts} = await many(this.rpc, keys); return Object.fromEntries(keys.map(k => { const q = accounts.get(k) && decodeSquads(accounts.get(k).data); return [k, q ? rules(q) : null]; })); }
  async check(w) {
    const say = [];
    if (w.kind === 'multisig') {
      const q = await openProposals(this.rpc, w.multisig), next = rules(q);
      if (JSON.stringify(next) !== JSON.stringify(w.rules)) say.push(`The multisig changed from ${words(w.rules)} to ${words(next)}.`);
      say.push(...await this.proposals(w, q));
      Object.assign(w, {rules: next, open: q.open.map(p => p.index), total: q.total});
    } else if (w.kind === 'account') { const p = await this.print(w.address); if (p !== w.print) { say.push(p ? 'The account’s contents changed.' : 'The account was closed.'); w.print = p; w.changed = true; } }
    else {
      const r = await recheck(w.evidence, this.rpc), before = new Set(w.moved.map(m => m.address)), after = new Set(r.moved.map(m => m.address));
      for (const m of r.moved) if (!before.has(m.address)) say.push(`${m.name || m.subject} changed: ${m.kind === 'code' ? 'its code or its upgrade key is not what you read' : 'its token rules are not what you read'}.`);
      for (const m of w.moved) if (!after.has(m.address)) say.push(`${m.name || m.subject} is back to what you read.`);
      w.moved = r.moved; const teams = await this.teams(Object.keys(w.teams));
      for (const [k, q] of Object.entries(teams)) { const old = w.teams[k]; if (JSON.stringify(old) !== JSON.stringify(q)) say.push(q && old ? `Multisig ${k} changed from ${words(old)} to ${words(q)}.` : `Multisig ${k} can no longer be read.`); }
      w.teams = teams;
    }
    w.checkedAt = now(); w.error = null; w.events = [...say.map(message => ({at: w.checkedAt, message})), ...w.events].slice(0, KEEP);
    return say;
  }
  // One pass at a time. A failed check is recorded as failed; it never counts as "nothing changed".
  checkAll(limit = Infinity) { return this.busy ??= this.pass(limit).finally(() => { this.busy = null; }); }
  async pass(limit) {
    const alerts = [];
    for (const {id} of this.list().reverse().slice(0, limit)) { // oldest first
      let w; try { w = JSON.parse(readFileSync(this.path(id), 'utf8')); } catch { continue; } // removed meanwhile
      let say = []; try { say = await this.check(w); } catch (e) { w.error = safeError(e); }
      try { readFileSync(this.path(id)); } catch { continue; }
      if (say.length) alerts.push({id, name: w.name, messages: say});
      const owed = [...(w.unsent || []), ...say]; w.unsent = []; // an alert that could not be delivered is kept and tried again next time
      if (owed.length) try { await this.alert({name: w.name, messages: owed}); } catch (e) { w.unsent = owed.slice(-KEEP); w.error = 'An alert could not be delivered and will be tried again: ' + safeError(e); }
      this.save(w);
    }
    return {checked: this.list().length, alerts};
  }
}
// Slack reads `text`, Discord reads `content`. The address comes only from the operator's own settings.
export const webhook = url => async ({name, messages}) => {
  const text = `Spherica: ${name}\n${messages.join('\n')}`.slice(0, 1900);
  const r = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({text, content: text}), redirect: 'error', signal: AbortSignal.timeout(10000)});
  if (!r.ok) throw Error(`HTTP ${r.status}`);
};
