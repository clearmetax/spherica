// The last step: compare what came back from the wallet with what was reviewed, then send it.
import {createPublicKey, verify} from 'node:crypto';
import {b64, sig, encode58} from './util.mjs';
import {base58} from '../core.mjs';
import {checked} from './rpc.mjs';
import {parseTx, serializeTx} from './tx.mjs';
import {readTransaction, recheck, names} from './radius.mjs';
import {loadedAddresses} from './squads.mjs';
const messageOf = t => { const w = serializeTx(t), n = 64 * t.header[0]; return t.version === 1 ? w.subarray(0, w.length - n) : w.subarray(1 + n); };
const publicKey = a => createPublicKey({key: {kty: 'OKP', crv: 'Ed25519', x: Buffer.from(base58(a)).toString('base64url')}, format: 'jwk'});
async function flat(tx, rpc) {
  const loaded = await loadedAddresses(rpc, tx), keys = [...tx.keys, ...loaded], w = tx.lookups.reduce((n, l) => n + l.writable.length, 0), [s, rs, ru] = tx.header, n = tx.keys.length;
  const flag = i => i < n ? (i < s ? (i < s - rs ? 'sw' : 's') : i < n - ru ? 'w' : 'r') : i < n + w ? 'w' : 'r';
  return tx.instructions.map(i => ({program: keys[i.program], id: JSON.stringify([keys[i.program], i.accounts.map(a => keys[a] + flag(a)), i.data.toString('hex')])}));
}
/** What a wallet changed. Wallets may add safety checks or fees; removing or altering anything is never accepted. */
export async function compare(reviewed, signed, rpc = checked) {
  const a = parseTx(b64(reviewed, 8192)), b = parseTx(b64(signed, 8192)); if (messageOf(a).equals(messageOf(b))) return {same: true, added: [], altered: false};
  const x = await flat(a, rpc), y = await flat(b, rpc), added = []; let n = 0; const fees = 'ComputeBudget111111111111111111111111111111';
  for (const ix of y) { if (n < x.length && ix.id === x[n].id) n++; else { while (n < x.length && x[n].program === fees && ix.program === fees) { n++; break; } added.push(names[ix.program] || ix.program); } }
  while (n < x.length && x[n].program === fees) n++;
  return {same: false, added, altered: n < x.length || a.keys[0] !== b.keys[0]};
}
export async function submit({transaction, reviewed, evidence, acceptAdded = false}, rpc = checked) {
  const tx = parseTx(b64(transaction, 8192)), msg = messageOf(tx), signers = tx.keys.slice(0, tx.header[0]);
  const missing = signers.filter((k, i) => !verify(null, msg, publicKey(k), tx.signatures[i])); if (missing.length) throw Error(`Still needs a valid signature from ${missing.join(', ')}`);
  const diff = await compare(reviewed, transaction, rpc); if (diff.altered) throw Error('The wallet returned a different transaction from the one you reviewed. Nothing was sent.');
  if (evidence.items.length) { const now = await recheck(evidence, rpc); if (!now.holds) throw Error(`${now.moved.map(m => m.name || m.subject).join(', ')} changed since you read it. Nothing was sent. Read it again.`); }
  if (diff.added.length && !acceptAdded) { const r = await readTransaction({transaction, holders: false}, rpc); return {status: 'changed', added: [...new Set(diff.added)], radius: r.radius, note: 'Your wallet added instructions. Nothing was sent yet.'}; }
  const trial = await rpc('simulateTransaction', [transaction, {encoding: 'base64', commitment: 'confirmed', sigVerify: true}], 'execution');
  if (trial.value.err) return {status: 'would fail', error: explain(trial.value.err), logs: (trial.value.logs || []).slice(-6)};
  const id = await rpc('sendTransaction', [transaction, {encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 5}], 'execution');
  if (id !== encode58(tx.signatures[0])) throw Error('The RPC answered for a different transaction'); return {status: 'sent', signature: id};
}
const HOLD = {1: 'The hold’s deadline has passed.', 2: 'Something the hold covers changed since you read it.', 3: 'The hold covers an account of the wrong kind.'}, VAULT = {1: 'The price moved past your limit.', 2: 'The amount is too small.', 3: 'The fee is above 10%.', 4: 'Wrong token account.'};
function explain(err) { const [at, e] = err.InstructionError || []; return at === undefined ? JSON.stringify(err) : `Step ${at + 1} failed: ${typeof e === 'object' ? JSON.stringify(e) : e}`; }
export const codes = {hold: HOLD, vault: VAULT};
export async function outcome(signature, rpc = checked) { sig(signature); const s = (await rpc('getSignatureStatuses', [[signature], {searchTransactionHistory: true}], 'history')).value[0]; return s ? {found: true, slot: s.slot, state: s.confirmationStatus, error: s.err ? explain(s.err) : null} : {found: false}; }
