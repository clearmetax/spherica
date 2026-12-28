// Optional paid API using x402 version 2 (exact scheme, USDC on Solana). Off unless SPHERICA_PAY_TO is set.
// The payer is checked first, the work is done, and only then is the payment taken: a failed request costs nothing.
import {address, uint, digest, safeError} from './util.mjs';
import {fetchJSON} from './rpc.mjs';
const NETS = {'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1': '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'};
const enc = o => Buffer.from(JSON.stringify(o)).toString('base64');
export class Paywall {
  constructor({payTo, price = '2000', network = Object.keys(NETS)[0], facilitator = 'https://facilitator.payai.network'}) { this.payTo = address(payTo); this.price = String(uint(price, 'Price')); if (!NETS[network]) throw Error('Unsupported payment network'); this.network = network; this.url = facilitator.replace(/\/$/, ''); this.used = new Map(); }
  async terms() {
    if (!this.feePayer) { const s = await fetchJSON(`${this.url}/supported`), k = s.kinds?.find(k => k.x402Version === 2 && k.scheme === 'exact' && k.network === this.network); if (!k?.extra?.feePayer) throw Error('The payment service does not support this network'); this.feePayer = address(k.extra.feePayer); }
    return {scheme: 'exact', network: this.network, amount: this.price, asset: NETS[this.network], payTo: this.payTo, maxTimeoutSeconds: 60, extra: {feePayer: this.feePayer}};
  }
  call(path, body) { return fetchJSON(`${this.url}/${path}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)}, 30000); }
  /** Returns {status, headers, body}. `work` runs only for a payment that checks out. */
  async serve(header, resource, work) {
    const terms = await this.terms(), ask = error => ({status: 402, headers: {'PAYMENT-REQUIRED': enc({x402Version: 2, error, resource, accepts: [terms]})}, body: {error}});
    if (!header) return ask('Payment is required'); let p; try { p = JSON.parse(Buffer.from(header, 'base64').toString()); } catch { return ask('The payment header could not be read'); }
    if (p?.x402Version !== 2 || !p.payload || !['scheme', 'network', 'amount', 'asset', 'payTo'].every(k => p.accepted?.[k] === terms[k])) return ask('The payment is not for these terms');
    const id = digest(p.payload), t = Date.now(); for (const [k, at] of this.used) if (t - at > 600000) this.used.delete(k); if (this.used.has(id)) return ask('That payment was already used'); this.used.set(id, t);
    const req = {x402Version: 2, paymentPayload: p, paymentRequirements: terms}; let body;
    try { const v = await this.call('verify', req); if (v.isValid !== true) { this.used.delete(id); return ask(`Payment refused: ${String(v.invalidReason || 'unknown reason').slice(0, 200)}`); } } catch (e) { this.used.delete(id); throw e; }
    try { body = await work(); } catch (e) { this.used.delete(id); return {status: 400, headers: {}, body: {error: safeError(e), charged: false}}; }
    const s = await this.call('settle', req); if (s.success !== true) return {...ask(`Payment was not taken: ${String(s.errorReason || 'unknown reason').slice(0, 200)}`)};
    return {status: 200, headers: {'PAYMENT-RESPONSE': enc(s)}, body};
  }
}
