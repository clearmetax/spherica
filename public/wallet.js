// Finds browser wallets through the Wallet Standard. The key never leaves the wallet; Spherica only hands over bytes to sign.
const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', list = [], heard = new Set();
const heardFrom = new Set(); let now = null;
export const encode58 = b => { let n = 0n, s = ''; for (const x of b) n = n * 256n + BigInt(x); while (n) { s = A[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = '1' + s; } return s; };
export const toBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), toBase64 = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const tell = () => heard.forEach(f => f(now)); export const onWallet = f => { heard.add(f); f(now); }; export const wallet = () => now;
const register = (...w) => { for (const x of w) if (!list.includes(x) && x.features?.['solana:signTransaction'] && x.features?.['standard:connect']) { list.push(x); setTimeout(() => again(x)); } return () => {}; };
// Remembers which wallet you used, and asks it quietly on the next page. It never opens a window by itself.
const KEY = 'spherica-wallet', last = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
async function again(w) { if (now || w.name !== last()) return; try { const {accounts} = await w.features['standard:connect'].connect({silent: true}); if (!now && accounts.length) use(w, accounts); } catch { /* it wants to be asked again */ } }
export function disconnect() { const w = now?.w; now = null; try { localStorage.removeItem(KEY); } catch { /* private window */ } tell(); w?.features['standard:disconnect']?.disconnect().catch(() => {}); }
addEventListener('wallet-standard:register-wallet', e => e.detail({register})); dispatchEvent(new CustomEvent('wallet-standard:app-ready', {detail: {register}}));
export const wallets = () => [...list];
const use = (w, accounts) => { const a = accounts.find(a => a.chains.some(c => c.startsWith('solana:'))) || accounts[0]; if (!a) throw Error('The wallet did not share an account'); now = {name: w.name, address: a.address, account: a, w}; try { localStorage.setItem(KEY, w.name); } catch { /* private window */ } if (!heardFrom.has(w)) { heardFrom.add(w); w.features['standard:events']?.on('change', c => { if (now?.w !== w || !c.accounts) return; if (c.accounts.length) use(w, c.accounts); else { now = null; tell(); } }); } tell(); return now; };
export async function connect(w) { const {accounts} = await w.features['standard:connect'].connect(); return use(w, accounts); }
export async function signMessage(text) { const f = now?.w.features['solana:signMessage']; if (!f) throw Error('This wallet cannot sign messages, which signing in needs'); const message = new TextEncoder().encode(text), [r] = await f.signMessage({account: now.account, message}); if (r.signedMessage && toBase64(r.signedMessage) !== toBase64(message)) throw Error('The wallet signed something else'); return toBase64(r.signature); }
let chain = 'solana:mainnet'; export const useChain = c => { chain = c; };
export async function sign(transaction) { if (!now) throw Error('Connect a wallet first'); const [r] = await now.w.features['solana:signTransaction'].signTransaction({account: now.account, transaction: toBytes(transaction), chain: now.practice ? 'solana:localnet' : chain}); return toBase64(r.signedTransaction); }

// Practice mode only: a throwaway wallet that lives in this tab and works only on the private test network.
export async function practiceWallet() {
  const k = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']), publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)), account = {address: encode58(publicKey), publicKey, chains: ['solana:localnet'], features: ['solana:signTransaction']};
  const signTransaction = async (...inputs) => Promise.all(inputs.map(async ({transaction: t}) => {
    const out = new Uint8Array(t); if (t[0] === 0x81) throw Error('The practice wallet cannot sign this format');
    let n = 0, o = 0; for (let i = 0; ; i++) { n |= (t[o] & 127) << (7 * i); if (!(t[o++] & 128)) break; }
    const msg = t.subarray(o + 64 * n), h = msg[0] & 128 ? 1 : 0; for (let i = 0; i < n; i++) if (msg.subarray(h + 4 + 32 * i, h + 36 + 32 * i).every((x, j) => x === publicKey[j])) out.set(new Uint8Array(await crypto.subtle.sign('Ed25519', k.privateKey, msg)), o + 64 * i);
    return {signedTransaction: out}; }));
  now = {name: 'Practice wallet', address: account.address, account, practice: true, w: {features: {'solana:signTransaction': {signTransaction}, 'solana:signMessage': {signMessage: async (...x) => Promise.all(x.map(async ({message}) => ({signedMessage: message, signature: new Uint8Array(await crypto.subtle.sign('Ed25519', k.privateKey, message))})))}}}}; tell(); return now;
}
