// Proof Passport: a reading anyone can check later. It is signed by this copy of Spherica, and it says when it stopped being true.
// The signature proves who read it and that it was not edited. It does not prove the reading was right.
import {createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {canonical, encode58, address, now} from './util.mjs';
import {base58} from '../core.mjs';
import {seal} from './hold.mjs';
import {recheck} from './radius.mjs';
import {checked} from './rpc.mjs';
const bytes = body => Buffer.from('SPHERICA-PASSPORT-V1\n' + canonical(body)), jwk = a => ({key: {kty: 'OKP', crv: 'Ed25519', x: Buffer.from(base58(address(a))).toString('base64url')}, format: 'jwk'});
export class Issuer {
  constructor(file) { this.file = file; }
  get key() { if (this.k) return this.k; let pem; try { pem = readFileSync(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; pem = generateKeyPairSync('ed25519').privateKey.export({type: 'pkcs8', format: 'pem'}); mkdirSync(dirname(this.file), {recursive: true}); writeFileSync(this.file, pem, {mode: 0o600, flag: 'wx'}); } return this.k = createPrivateKey(pem); }
  get address() { return encode58(Buffer.from(createPublicKey(this.key).export({format: 'jwk'}).x, 'base64url')); }
  /** Only ever call this with a reading this copy just made itself. */
  issue(reading) {
    if (reading?.kind !== 'radius' || !Array.isArray(reading.evidence?.items)) throw Error('That is not a Spherica reading');
    const body = {standard: 'SPCO/1', issuer: this.address, issuedAt: now(), claim: 'observed', reading: JSON.parse(JSON.stringify(reading))}; return {...body, signature: sign(null, bytes(body), this.key).toString('base64')};
  }
}
export async function verifyPassport(p, rpc = checked) {
  if (p?.standard !== 'SPCO/1') throw Error('That is not a Spherica passport'); const {signature, ...body} = p;
  if (typeof signature !== 'string' || !verify(null, bytes(body), createPublicKey(jwk(p.issuer)), Buffer.from(signature, 'base64'))) throw Error('This passport was edited or its signature is wrong');
  const e = body.reading.evidence; if (seal(e.items.map(i => Buffer.from(i.leaf, 'hex'))).toString('hex') !== e.seal) throw Error('This passport’s evidence does not match its seal');
  const r = e.items.length ? await recheck(e, rpc) : {holds: true, moved: [], slot: null}; return {valid: true, issuer: p.issuer, issuedAt: p.issuedAt, holds: r.holds, moved: r.moved, slot: r.slot, reading: body.reading};
}
