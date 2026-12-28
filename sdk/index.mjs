// Use Spherica from your own agent, wallet or bot. Node 22+, no dependencies.
//   const s = createSpherica({rpcUrl, holdProgram});
//   const reading = await s.read({transaction});            // before you approve
//   if (!(await s.recheck(reading.evidence)).holds) stop(); // before you send, or tomorrow
//   const team = await s.proposals(multisig);                // what is waiting for signatures
//   const g = await s.guard({transaction, evidence: reading.evidence, deadlineSeconds: 60}); // g.transaction is unsigned
import {readTransaction, readAddress, recheck, guard, openProposals} from '../lib/radius.mjs';
import {fetchJSON, MAINNET} from '../lib/rpc.mjs';
export function createSpherica({rpcUrl, holdProgram, genesis = MAINNET}) {
  if (!rpcUrl) throw Error('rpcUrl is required');
  let id = 0, known = null;
  const call = async (method, params = []) => { const r = await fetchJSON(rpcUrl, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id: ++id, method, params})}); if (r.error) throw Error(`RPC ${method}: ${r.error.message}`); return r.result; };
  const rpc = async (method, params) => { known ??= call('getGenesisHash').then(g => { if (g !== genesis) throw Error('RPC is on a different Solana network'); }).catch(e => { known = null; throw e; }); await known; return call(method, params); };
  return {read: input => input.address ? readAddress(input.address, rpc) : readTransaction(input, rpc), proposals: multisig => openProposals(rpc, multisig), recheck: evidence => recheck(evidence, rpc), guard: input => guard(input, holdProgram, rpc)};
}
