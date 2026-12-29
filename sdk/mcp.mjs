#!/usr/bin/env node
// Spherica for AI agents, over the Model Context Protocol (stdio). No dependencies. Read-only: it never signs or sends.
// Add to an MCP client as: node <this folder>/sdk/mcp.mjs   Optional: SOLANA_RPC_URL, SPHERICA_HOLD_PROGRAM.
import {createInterface} from 'node:readline';
import {base58} from '../core.mjs';
import {readTransaction, readAddress, recheck, guard} from '../lib/radius.mjs';
import {backing} from '../lib/backing.mjs';
import {checked} from '../lib/rpc.mjs';

const str = description => ({type: 'string', description}), evidence = {type: 'object', description: 'The evidence object from an earlier read'};
const bytes = s => { try { return s.length <= 90 ? base58(s).length : 0; } catch { return 0; } };
const TOOLS = {
  read: {description: 'Who can change what a Solana transaction does after it is approved. Accepts a base64 transaction, a transaction signature, or the address of a program, token, Squads multisig or Squads proposal. Votes on Squads proposals are read through to what the vault will run. If `unresolved` is not empty, the count is only a minimum.',
    input: {input: str('Base64 transaction, signature or address')}, required: ['input'],
    run: ({input}) => { const s = String(input || '').replace(/\s+/g, ''), n = bytes(s); return n === 64 ? readTransaction({signature: s}) : n === 32 ? readAddress(s) : readTransaction({transaction: s}); }},
  recheck: {description: 'Whether an earlier reading still holds on mainnet now. If `holds` is false, `moved` names what changed: read again before approving or sending.', input: {evidence}, required: ['evidence'], run: a => recheck(a.evidence)},
  proposals: {description: 'Squads proposals still waiting for votes or execution in a multisig.', input: {multisig: str('Squads multisig address')}, required: ['multisig'], run: async a => { const r = await readAddress(a.multisig); if (r.kind !== 'multisig') throw Error('That address is not a multisig'); return r; }},
  backing: {description: 'What stands behind a token, followed down through Spherica vaults and stake pools.', input: {mint: str('Token address')}, required: ['mint'], run: a => backing(a.mint)},
  guard: {description: 'Returns a new UNSIGNED transaction that fails if anything in the reading changes or the deadline passes. If the transaction creates a Squads proposal, the hold goes inside the proposal. Needs a deployed Hold program.',
    input: {transaction: str('The base64 transaction that was read'), evidence, deadlineSeconds: {type: 'integer', minimum: 5, maximum: 2592000}}, required: ['transaction', 'evidence', 'deadlineSeconds'], run: a => guard(a)},
};
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export async function handle(m) {
  const reply = result => ({jsonrpc: '2.0', id: m.id, result}), fail = (code, message) => ({jsonrpc: '2.0', id: m.id ?? null, error: {code, message}});
  if (m?.jsonrpc !== '2.0' || typeof m.method !== 'string') return fail(-32600, 'Invalid request');
  if (m.id === undefined) return null; // notifications need no answer
  if (m.method === 'initialize') return reply({protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: {tools: {}}, serverInfo: {name: 'spherica', version: '0.10.0'}});
  if (m.method === 'ping') return reply({});
  if (m.method === 'tools/list') return reply({tools: Object.entries(TOOLS).map(([name, t]) => ({name, description: t.description, inputSchema: {type: 'object', properties: t.input, required: t.required}, annotations: {readOnlyHint: true}}))});
  if (m.method !== 'tools/call') return fail(-32601, 'Method not found');
  const t = Object.hasOwn(TOOLS, m.params?.name) && TOOLS[m.params.name]; if (!t) return fail(-32602, 'Unknown tool');
  try { return reply({content: [{type: 'text', text: JSON.stringify(await t.run(m.params.arguments || {}))}]}); }
  catch (e) { return reply({content: [{type: 'text', text: e.message}], isError: true}); }
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('sdk/mcp.mjs')) createInterface({input: process.stdin}).on('line', async line => {
  if (!line.trim()) return;
  let m, r; try { m = JSON.parse(line); } catch { r = {jsonrpc: '2.0', id: null, error: {code: -32700, message: 'Parse error'}}; }
  r ??= await handle(m); if (r) process.stdout.write(JSON.stringify(r) + '\n');
});
