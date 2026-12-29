// Optional Telegram alerts. The operator makes a bot with @BotFather and sets SPHERICA_TELEGRAM_TOKEN.
// A chat is linked by opening the bot with a one-time code, so nobody can point alerts at a chat they are not in.
import {randomBytes} from 'node:crypto';
import {fetchJSON} from './rpc.mjs';
export class Telegram {
  constructor(token, {api = 'https://api.telegram.org', link, unlink}) { Object.assign(this, {base: `${api}/bot${token}`, link, unlink, codes: new Map(), offset: 0, running: false, name: null}); }
  async call(method, body, wait = 15000) { let r; try { r = await fetchJSON(`${this.base}/${method}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body || {})}, wait, 1 << 20, 0); } catch { throw Error('Telegram did not answer'); } if (!r.ok) throw Error('Telegram refused the request'); return r.result; } // never repeat the address: it holds the bot's token
  async invite(space) { this.name ??= (await this.call('getMe')).username; const now = Date.now(); for (const [k, c] of this.codes) if (c.until < now) this.codes.delete(k); if (this.codes.size > 5000) throw Error('Too many people are connecting. Try again soon.'); const code = randomBytes(16).toString('hex'); this.codes.set(code, {space, until: now + 9e5}); return {me: `https://t.me/${this.name}?start=${code}`, group: `https://t.me/${this.name}?startgroup=${code}`}; }
  send(chat, text) { return this.call('sendMessage', {chat_id: chat, text: text.slice(0, 4000), link_preview_options: {is_disabled: true}}); }
  async handle(u) {
    const m = u.message, chat = m?.chat, t = m?.text; if (!chat || typeof t !== 'string') return; const c = /^\/start(?:@\w+)? ([0-9a-f]{32})$/.exec(t)?.[1];
    if (c) { const k = this.codes.get(c); this.codes.delete(c); if (!k || k.until < Date.now()) return this.send(chat.id, 'That link has expired. Make a new one on your Spherica account page.'); await this.link(k.space, {id: chat.id, title: String(chat.title || chat.username || chat.first_name || 'chat').slice(0, 60)}); return this.send(chat.id, 'Connected. Spherica alerts will arrive here. Send /stop to end them.'); }
    if (/^\/stop(?:@\w+)?$/.test(t)) { await this.unlink(chat.id); return this.send(chat.id, 'Alerts are off.'); }
    if (/^\/start/.test(t)) return this.send(chat.id, 'Open the Telegram link on your Spherica account page to connect this chat.');
  }
  async run() { this.running = true; while (this.running) { try { for (const u of await this.call('getUpdates', {offset: this.offset, timeout: 50, allowed_updates: ['message']}, 65000)) { this.offset = u.update_id + 1; await this.handle(u).catch(e => console.error('Telegram: ' + e.message)); } } catch (e) { if (this.running) { console.error('Telegram: ' + e.message); await new Promise(r => setTimeout(r, 5000)); } } } }
  stop() { this.running = false; }
}
