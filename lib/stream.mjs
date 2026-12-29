// Listens for account changes over WebSocket so Watch can react at once. The timed check still runs, so a dropped connection only delays news.
export class Stream {
  constructor(url, commitment, onChange) { Object.assign(this, {url, commitment, onChange, keys: [], ws: null, tries: 0, live: 0}); }
  set(keys) { const next = [...new Set(keys)].slice(0, 1000).sort(); if (next.join() === this.keys.join() && this.ws) return; this.keys = next; this.open(); }
  close() { clearTimeout(this.retry); clearTimeout(this.soon); clearInterval(this.beat); const w = this.ws; this.ws = null; this.live = 0; w?.close(); }
  open() {
    this.close(); if (!this.keys.length) return; const w = this.ws = new WebSocket(this.url), waiting = new Set();
    w.onopen = () => { this.keys.forEach((k, i) => { waiting.add(i + 1); w.send(JSON.stringify({jsonrpc: '2.0', id: i + 1, method: 'accountSubscribe', params: [k, {encoding: 'base64', commitment: this.commitment, dataSlice: {offset: 0, length: 0}}]})); }); this.beat = setInterval(() => { if (w.readyState === 1) w.send('{"jsonrpc":"2.0","id":0,"method":"getSlot"}'); }, 30000); };
    w.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (waiting.delete(m.id) && m.result !== undefined) { this.live++; this.tries = 0; } if (m.method === 'accountNotification') { clearTimeout(this.soon); this.soon = setTimeout(this.onChange, 1500); } };
    w.onerror = () => {}; w.onclose = () => { if (this.ws !== w) return; clearInterval(this.beat); this.live = 0; this.retry = setTimeout(() => this.open(), Math.min(60000, 1000 * 2 ** this.tries++)); };
  }
}
