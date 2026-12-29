// Accounts for a hosted copy. A Solana wallet is the login: no passwords, no email addresses.
// Payments go straight to the owner's address and are checked on chain. Spherica never holds money.
import {createPublicKey, randomBytes, verify} from 'node:crypto';
import {mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync} from 'node:fs';
import {join} from 'node:path';
import {address, sha, sig, integer} from './util.mjs';
import {base58} from '../core.mjs';
import {checked, finalized, network} from './rpc.mjs';
import {many, squadsMembers, SQUADS} from './squads.mjs';
import {readAddress} from './radius.mjs';
import {WatchStore, webhook} from './watch.mjs';
import {R, S, W, unsigned, tokenAccount, createTokenAccount, u64} from './build.mjs';
import {parseTx} from './tx.mjs';
import {TOKEN, MEMO} from './solana.mjs';
const DAY = 864e5, SESSION = 14 * DAY, ID = /^[0-9a-f]{64}$/, USDC = {mainnet: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', devnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'};
const write = (file, o) => { const t = `${file}.${randomBytes(4).toString('hex')}.tmp`; writeFileSync(t, JSON.stringify(o), {mode: 0o600}); renameSync(t, file); };
/** Only these hosts, so nobody can make the server call an address inside its own network. */
export function alertUrl(v) { let u; try { u = new URL(String(v)); } catch { throw Error('That is not a web address'); } const ok = u.protocol === 'https:' && !u.port && !u.username && ((['discord.com', 'discordapp.com'].includes(u.hostname) && u.pathname.startsWith('/api/webhooks/')) || (u.hostname === 'hooks.slack.com' && u.pathname.startsWith('/services/'))); if (!ok) throw Error('Use a Discord or Slack webhook address'); return u.href; }

export class Accounts {
  constructor(dir, {rpc = checked, payTo = null, price = 99, mint = USDC[network], freeWatches = 2, paidWatches = 50} = {}) {
    Object.assign(this, {dir, rpc, payTo: payTo ? address(payTo) : null, price: integer(price, 'Price', 1, 100000), mint, freeWatches, paidWatches}); if (this.payTo && !mint) throw Error('Set SPHERICA_USDC_MINT for this network');
    this.challenges = new Map(); this.stores = new Map(); this.locks = new Map(); this.members = new Map(); mkdirSync(join(dir, 'people'), {recursive: true}); try { this.sessions = new Map(JSON.parse(readFileSync(join(dir, 'sessions.json'), 'utf8'))); } catch (e) { if (e.code !== 'ENOENT') throw e; this.sessions = new Map(); }
  }
  // ---------- sign in ----------
  challenge(who, host) {
    address(who); const now = Date.now(); for (const [k, c] of this.challenges) if (c.until < now) this.challenges.delete(k); if (this.challenges.size > 5000) throw Error('Too many people are signing in. Try again in a minute.');
    const nonce = randomBytes(16).toString('hex'), message = `${host} wants you to sign in with your Solana account:\n${who}\n\nThis only proves the wallet is yours. It moves nothing and costs nothing.\n\nNonce: ${nonce}\nIssued At: ${new Date(now).toISOString()}\nExpiration Time: ${new Date(now + 3e5).toISOString()}`;
    this.challenges.set(nonce, {who, message, until: now + 3e5}); return {nonce, message};
  }
  signIn({nonce, signature}) {
    const c = typeof nonce === 'string' && this.challenges.get(nonce); this.challenges.delete(nonce); if (!c || c.until < Date.now()) throw Error('That sign-in expired. Try again.');
    const key = createPublicKey({key: {kty: 'OKP', crv: 'Ed25519', x: Buffer.from(base58(c.who)).toString('base64url')}, format: 'jwk'}), s = Buffer.from(String(signature || ''), 'base64'); if (s.length !== 64 || !verify(null, Buffer.from(c.message), key, s)) throw Error('The signature does not match that wallet');
    const token = randomBytes(32).toString('hex'), now = Date.now(); for (const [k, v] of this.sessions) if (v.until < now) this.sessions.delete(k); this.sessions.set(sha(token), {who: c.who, until: now + SESSION}); this.saveSessions(); this.save(this.get(c.who)); return {token, seconds: SESSION / 1000};
  }
  saveSessions() { write(join(this.dir, 'sessions.json'), [...this.sessions]); }
  who(token) { const s = typeof token === 'string' && ID.test(token) && this.sessions.get(sha(token)); return s && s.until > Date.now() ? s.who : null; }
  signOut(token) { this.sessions.delete(sha(String(token))); this.saveSessions(); return {ok: true}; }
  // ---------- teams ----------
  // A team space belongs to a Squads multisig. Whoever is a member on chain may use it; removing them there removes them here.
  async isMember(who, multisig) {
    let m = this.members.get(multisig); if (!m || Date.now() - m.at > 60000) { const a = (await many(this.rpc, [address(multisig)])).accounts.get(multisig); m = {at: Date.now(), keys: a?.owner === SQUADS ? squadsMembers(a.data) : []}; if (this.members.size > 5000) this.members.clear(); this.members.set(multisig, m); }
    return m.keys.includes(who);
  }
  async space(who, team) { if (team === undefined || team === null || team === '' || team === who) return who; if (!await this.isMember(who, address(team))) throw Error('Your wallet is not a member of that Squads multisig'); return team; }
  async join(who, multisig) {
    if (await this.space(who, multisig) === who) throw Error('Enter the address of a Squads multisig'); const a = this.get(who); a.teams = [...new Set([...(a.teams || []), multisig])].slice(-20); this.save(a); this.save({...this.get(multisig), team: true});
    if (!this.store(multisig).list().some(w => w.multisig === multisig)) await this.store(multisig).add({name: 'This multisig', reading: await readAddress(multisig, this.rpc)}); return {ok: true};
  }
  leave(who, multisig) { const a = this.get(who); a.teams = (a.teams || []).filter(t => t !== multisig); this.save(a); return {ok: true}; }
  // ---------- people ----------
  file(who) { return join(this.dir, 'people', sha(address(who)) + '.json'); }
  get(who) { try { return JSON.parse(readFileSync(this.file(who), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; return {address: who, createdAt: Date.now(), paidUntil: 0, webhook: null, invoices: [], payments: []}; } }
  save(a) { write(this.file(a.address), a); return a; }
  paid(a) { return !this.payTo || a.paidUntil > Date.now(); }
  store(who) { const k = sha(who); if (!this.stores.has(k)) this.stores.set(k, new WatchStore(join(this.dir, 'watch', k), this.rpc, m => this.tell(who, m))); return this.stores.get(k); }
  /** Sends to every channel a space has. Fails only if none of them took it, so a retry does not repeat the ones that did. */
  async tell(space, m) { const a = this.get(space), jobs = [...(a.webhook ? [webhook(alertUrl(a.webhook))(m)] : []), ...(a.telegram && this.telegram ? [this.telegram.send(a.telegram.id, `${m.name}\n${m.messages.join('\n')}`)] : [])]; if (!jobs.length) return; const r = await Promise.allSettled(jobs); if (r.every(x => x.status === 'rejected')) throw r[0].reason; }
  linkTelegram(space, chat) { this.save({...this.get(space), telegram: chat}); }
  unlinkTelegram(id) { for (const a of this.everyone()) if (a.telegram?.id === id) this.save({...a, telegram: null}); }
  view(who) { const a = this.get(who), paid = this.paid(a); return {address: who, paid, charging: !!this.payTo, paidUntil: a.paidUntil || null, price: this.price, limit: paid ? this.paidWatches : this.freeWatches, freeLimit: this.freeWatches, paidLimit: this.paidWatches, alerts: a.webhook ? new URL(a.webhook).hostname : null, telegram: a.telegram?.title || null, canTelegram: !!this.telegram, watches: this.store(who).list()}; }
  async watch(who, d) { const v = this.view(who); if (v.watches.length >= v.limit) throw Error(v.paid ? `Your plan watches up to ${v.limit} things` : `The free plan watches ${v.limit} things. The Team plan watches ${this.paidWatches}.`); return this.store(who).add(d); }
  async alerts(who, url) { const a = this.get(who); if (!url) { a.webhook = null; this.save(a); return {ok: true}; } const u = alertUrl(url); await webhook(u)({name: 'Test', messages: ['Alerts will arrive here.']}).catch(() => { throw Error('That webhook did not accept a test message'); }); a.webhook = u; this.save(a); return {ok: true}; }
  forget(space, who = space) { const s = this.store(space); for (const w of s.list()) s.remove(w.id); const a = this.get(space); this.save({...a, webhook: null, telegram: null}); if (space !== who) return {ok: true}; for (const [k, v] of this.sessions) if (v.who === who) this.sessions.delete(k); this.saveSessions(); return {ok: true}; } // the payment record stays, so a paid plan is not lost
  // Lapsed accounts keep their watches, but only as many as the free plan allows are checked.
  everyone() { return readdirSync(join(this.dir, 'people')).filter(f => f.endsWith('.json')).flatMap(f => { try { return [JSON.parse(readFileSync(join(this.dir, 'people', f), 'utf8'))]; } catch (e) { console.error(`Accounts: skipped a damaged file, ${f}: ${e.message}`); return []; } }); }
  async checkAll() { for (const a of this.everyone()) { try { await this.remind(a); await this.store(a.address).checkAll(this.paid(a) ? this.paidWatches : this.freeWatches); } catch (e) { console.error('Watch: ' + e.message); } } }
  /** One message, three days before a paid plan ends. */
  async remind(a) { const left = a.paidUntil - Date.now(); if (!this.payTo || left < 0 || left > 3 * DAY || a.reminded === a.paidUntil) return; await this.tell(a.address, {name: 'Your plan', messages: [`Your Team plan ends on ${new Date(a.paidUntil).toUTCString().slice(0, 16)}. After that only your ${this.freeWatches} oldest watches are checked. It does not renew by itself.`]}); this.save({...this.get(a.address), reminded: a.paidUntil}); }
  addresses() { return this.everyone().flatMap(a => this.store(a.address).addresses()); }
  // ---------- paying ----------
  async invoice(space, who = space) {
    if (!this.payTo) throw Error('This copy of Spherica does not charge'); const a = this.get(space); const bill = {id: randomBytes(16).toString('hex'), units: String(BigInt(this.price) * 1000000n), at: Date.now()}; a.invoices = [...a.invoices, bill].slice(-10); this.save(a); // several, so asking twice never strands a payment
    const from = tokenAccount(who, this.mint), to = tokenAccount(this.payTo, this.mint);
    return {price: this.price, payTo: this.payTo, transaction: await unsigned(who, [createTokenAccount(who, this.payTo, this.mint), {program: TOKEN, accounts: [W(from), R(this.mint), W(to), S(who)], data: Buffer.concat([Buffer.from([12]), u64(bill.units), Buffer.from([6])])}, {program: MEMO, accounts: [S(who)], data: Buffer.from(`spherica:${bill.id}`)}], this.rpc)};
  }
  async settle(who, signature) {
    sig(signature); while (this.locks.get(who)) await this.locks.get(who); let done; this.locks.set(who, new Promise(r => { done = r; }));
    try {
      const a = this.get(who); if (a.payments.some(p => p.signature === signature)) return {paidUntil: a.paidUntil}; if (!a.invoices.length || !this.payTo) throw Error('There is no payment waiting');
      const t = await this.rpc('getTransaction', [signature, {...finalized, encoding: 'base64', maxSupportedTransactionVersion: 1}], 'history'); if (!t) throw Error('That payment is not final yet'); if (t.meta.err) throw Error('That payment failed on chain');
      const tx = parseTx(Buffer.from(t.transaction[0], 'base64')), notes = tx.instructions.filter(i => tx.keys[i.program] === MEMO).map(i => i.data.toString()), bill = a.invoices.find(b => notes.includes(`spherica:${b.id}`)); if (!bill) throw Error('That payment is not for this account');
      const total = list => (list || []).filter(b => b.owner === this.payTo && b.mint === this.mint).reduce((n, b) => n + BigInt(b.uiTokenAmount.amount), 0n), got = total(t.meta.postTokenBalances) - total(t.meta.preTokenBalances); if (got < BigInt(bill.units)) throw Error('That payment is too small');
      a.paidUntil = Math.max(Date.now(), a.paidUntil) + 30 * DAY; a.payments.push({signature, at: Date.now(), units: String(got)}); a.invoices = a.invoices.filter(b => b !== bill); this.save(a); return {paidUntil: a.paidUntil};
    } finally { this.locks.delete(who); done(); }
  }
}
