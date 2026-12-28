// Swaps through Jupiter, which routes across Raydium, Orca, Meteora and others.
// Jupiter only proposes a transaction. It is read like any other before anyone signs it.
import {address, uint, integer} from './util.mjs';
import {fetchJSON, playMoney} from './rpc.mjs';
const API = process.env.JUPITER_API_URL || 'https://lite-api.jup.ag', headers = {'content-type': 'application/json', ...(process.env.JUPITER_API_KEY ? {'x-api-key': process.env.JUPITER_API_KEY} : {})};
const live = () => { if (playMoney) throw Error('Swaps need mainnet. This copy uses a test network.'); };
export async function findTokens(query) {
  live(); if (typeof query !== 'string' || !query.trim() || query.length > 60) throw Error('Enter a token name, symbol or address');
  const r = await fetchJSON(`${API}/tokens/v2/search?query=${encodeURIComponent(query.trim())}`, {headers}); if (!Array.isArray(r)) throw Error('Jupiter returned an unexpected answer');
  return r.slice(0, 8).map(t => ({address: address(t.id), name: String(t.name).slice(0, 60), symbol: String(t.symbol).slice(0, 20), decimals: integer(t.decimals, 'Decimals', 0, 18), verified: !!t.isVerified}));
}
export async function swapTransaction({from, to, amount, owner, slippageBps = 50}) {
  live(); address(from); address(to); address(owner); if (from === to) throw Error('Choose two different tokens'); if (!uint(amount)) throw Error('Enter an amount above zero'); integer(slippageBps, 'Slippage', 1, 2000);
  // Fewer accounts leaves room for a hold inside the 1,232 byte limit.
  const quote = await fetchJSON(`${API}/swap/v1/quote?inputMint=${from}&outputMint=${to}&amount=${amount}&slippageBps=${slippageBps}&maxAccounts=40`, {headers});
  if (quote.inputMint !== from || quote.outputMint !== to || String(quote.inAmount) !== amount) throw Error('Jupiter quoted something other than what was asked');
  const r = await fetchJSON(`${API}/swap/v1/swap`, {method: 'POST', headers, body: JSON.stringify({quoteResponse: quote, userPublicKey: owner, dynamicComputeUnitLimit: true})});
  if (typeof r.swapTransaction !== 'string') throw Error('Jupiter did not return a transaction');
  return {transaction: r.swapTransaction, receive: String(quote.outAmount), atLeast: String(quote.otherAmountThreshold), priceImpactPercent: (100 * Number(quote.priceImpactPct || 0)).toFixed(3), route: quote.routePlan.map(x => String(x.swapInfo.label)), warning: r.simulationError ? `Jupiter’s own trial run failed: ${String(r.simulationError.error).slice(0, 200)}` : null};
}
