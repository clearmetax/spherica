import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {base58, bytes, fingerprint, predict, economics} from './core.mjs';
import {address, safeError} from './lib/util.mjs';
import {status, checked, practice, network, cfg, finalized} from './lib/rpc.mjs';
import {readTransaction, readAddress, recheck, guard, resolveHolder, openProposals} from './lib/radius.mjs';
import {WatchStore, webhook} from './lib/watch.mjs';
import {Stream} from './lib/stream.mjs';
import {Issuer, verifyPassport} from './lib/passport.mjs';
import {submit, outcome} from './lib/send.mjs';
import {findTokens, swapTransaction} from './lib/jupiter.mjs';
import {readVault, vaultPosition, vaultTransaction} from './lib/vault.mjs';
import {trialRun} from './lib/trial.mjs';
import {actOnProposal, proposePayment, practiceMultisig} from './lib/act.mjs';
import {backing} from './lib/backing.mjs';
import {upgrades} from './lib/atlas.mjs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {Telegram} from './lib/telegram.mjs';
import {Accounts} from './lib/accounts.mjs';
import {Paywall} from './lib/pay.mjs';
import {unsigned} from './lib/build.mjs';
import {replay} from './lib/evidence.mjs';
import {instruction, inspectKernel, prepareKernel, localIdentity, derive, decodeState} from './lib/kernel.mjs';
import {many} from './lib/squads.mjs';
import {collectCorpus} from './lib/corpus.mjs';
import {train, predictModel} from './lib/model-store.mjs';
import {AgentStore} from './lib/agent.mjs';
import {analyzeAccount, analyzeTransaction, asset, portfolio, reserveAudit, history, simulate, featureStatus, captureTransaction} from './lib/solana.mjs';

const env = process.env, data = (name, own) => own || fileURLToPath(new URL(`./data/${name}`, import.meta.url));
const models = () => data('models/', env.SPHERICA_MODEL_DIR), agents = () => new AgentStore(data('agents/', env.SPHERICA_DATA_DIR), models());
const issuer = new Issuer(data('identity.pem', env.SPHERICA_IDENTITY_FILE));
const watch = new WatchStore(data('watch/', env.SPHERICA_WATCH_DIR), checked, env.SPHERICA_ALERT_WEBHOOK ? webhook(env.SPHERICA_ALERT_WEBHOOK) : undefined), watchEvery = Math.max(60, Number(env.SPHERICA_WATCH_SECONDS) || 300);
const stream = new Stream(env.SOLANA_WS_URL || cfg.account.replace(/^http/, 'ws'), finalized.commitment, () => checkNow());
const follow = r => { stream.set(watch.addresses()); return r; };
const paywall = env.SPHERICA_PAY_TO ? new Paywall({payTo: env.SPHERICA_PAY_TO, price: env.SPHERICA_PRICE || undefined, network: env.SPHERICA_PAY_NETWORK || undefined, facilitator: env.SPHERICA_FACILITATOR || undefined}) : null;

// Public mode is for hosting where strangers can visit. Nothing one visitor does may touch the owner's data or another visitor.
const hosted = env.SPHERICA_HOSTED === '1', open = hosted || env.SPHERICA_PUBLIC === '1', PRIVATE = /^\/api\/(watch|agents|evidence|kernel|sbic\/(train|predict))(\/|$)/, limit = Math.max(1, Number(env.SPHERICA_RATE_LIMIT) || 60), visits = new Map();
const visitor = req => (env.SPHERICA_TRUST_PROXY === '1' && String(req.headers[(env.SPHERICA_CLIENT_IP_HEADER || 'x-forwarded-for').toLowerCase()] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;
function tooMany(req) { const t = Date.now(), k = visitor(req), v = visits.get(k); if (!v || t - v.at > 60000) { if (visits.size > 10000) for (const [x, y] of visits) if (t - y.at > 60000) visits.delete(x); if (visits.size > 50000) return true; visits.set(k, {at: t, n: 1}); return false; } return ++v.n > limit; }
// A hosted copy gives each wallet its own watches, alerts and plan.
const accounts = hosted ? new Accounts(data('accounts/', env.SPHERICA_ACCOUNTS_DIR), {payTo: env.SPHERICA_PLAN_PAY_TO || null, price: Number(env.SPHERICA_PLAN_PRICE) || 99, ...(env.SPHERICA_USDC_MINT ? {mint: env.SPHERICA_USDC_MINT} : {})}) : null;
if (accounts && env.SPHERICA_TELEGRAM_TOKEN) accounts.telegram = new Telegram(env.SPHERICA_TELEGRAM_TOKEN, {...(env.SPHERICA_TELEGRAM_API ? {api: env.SPHERICA_TELEGRAM_API} : {}), link: (space, chat) => accounts.linkTelegram(space, chat), unlink: id => accounts.unlinkTelegram(id)});
let lastCheck = null; const checkNow = () => (accounts || watch).checkAll().then(() => { lastCheck = new Date().toISOString(); }, e => console.error('Watch: ' + safeError(e)));
const https = req => env.SPHERICA_TRUST_PROXY === '1' && req.headers['x-forwarded-proto'] === 'https', tokenOf = req => /(?:^|; )spherica=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
const cookie = (req, token, seconds) => ({'set-cookie': `spherica=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${https(req) ? '; Secure' : ''}`});
const MEMBER = {'/api/account/watch': (who, d) => refollow(accounts.watch(who, d)), '/api/account/unwatch': (who, d) => refollow(accounts.store(who).remove(d.id)), '/api/account/alerts': (who, d) => accounts.alerts(who, d.webhook), '/api/account/telegram': (space, d) => { if (!accounts.telegram) throw Error('Telegram is not set up on this site'); if (d.off) { accounts.linkTelegram(space, null); return {ok: true}; } return accounts.telegram.invite(space); }, '/api/account/invoice': (space, d, who) => accounts.invoice(space, who), '/api/account/paid': (who, d) => accounts.settle(who, d.signature), '/api/account/forget': (space, d, who) => refollow(accounts.forget(space, who))};
const refollow = async r => { r = await r; stream.set(accounts.addresses()); return r; };
async function account(req, res, path) {
  if (!accounts) return json(res, 404, {error: 'This copy of Spherica has no accounts'}); const token = tokenOf(req), who = accounts.who(token);
  if (req.method === 'GET') return path === '/api/account' ? json(res, 200, who ? {signedIn: true, wallet: who, teams: accounts.get(who).teams || [], ...accounts.view(await accounts.space(who, new URL(req.url, 'http://x').searchParams.get('team')))} : {signedIn: false}) : json(res, 404, {error: 'Not found'});
  const d = await body(req);
  if (path === '/api/account/challenge') return json(res, 200, accounts.challenge(d.address, req.headers.host));
  if (path === '/api/account/signin') { const s = accounts.signIn(d); return json(res, 200, {ok: true}, cookie(req, s.token, s.seconds)); }
  if (path === '/api/account/signout') { accounts.signOut(token); return json(res, 200, {ok: true}, cookie(req, '', 0)); }
  const act = own(MEMBER, path); if (!act && !['/api/account/join', '/api/account/leave'].includes(path)) return json(res, 404, {error: 'Not found'}); if (!who) return json(res, 401, {error: 'Sign in first'}); if (path === '/api/account/join') return json(res, 200, await refollow(accounts.join(who, d.team))); if (path === '/api/account/leave') return json(res, 200, accounts.leave(who, d.team)); return json(res, 200, await act(await accounts.space(who, d.team), d, who));
}
const files = {'/': ['index.html', 'text/html'], '/swap': ['swap.html', 'text/html'], '/vaults': ['vaults.html', 'text/html'], '/lab': ['lab.html', 'text/html'], '/account': ['account.html', 'text/html'], '/how': ['how.html', 'text/html'], '/developers': ['developers.html', 'text/html'], '/icon.svg': ['icon.svg', 'image/svg+xml'], '/robots.txt': ['robots.txt', 'text/plain'], '/familjen.woff2': ['fonts/familjen.woff2', 'font/woff2'],
  ...Object.fromEntries(['app.js', 'lab.js', 'wallet.js', 'review.js', 'swap.js', 'vaults.js', 'account.js', 'how.js'].map(f => ['/' + f, [f, 'text/javascript']])), '/style.css': ['style.css', 'text/css'], '/lab.css': ['lab.css', 'text/css']};
// Refuse unexpected Host headers so another website cannot reach this service by rebinding its DNS name.
const allowed = new Set(['localhost', '127.0.0.1', '[::1]', ...(env.SPHERICA_ALLOWED_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)]);
const hostOf = h => { try { return new URL('http://' + h).hostname; } catch { return ''; } }, sameOrigin = req => { try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };

// One input box: a base64 transaction, a signature, or the address of a program, token, multisig, vault or proposal.
function radius(input, holders = false) {
  input = String(input || '').replace(/\s+/g, ''); if (!input) throw Error('Paste a transaction, a signature or an address');
  let n = 0; try { n = input.length <= 90 ? base58(input).length : 0; } catch { /* not an address */ }
  return n === 64 ? readTransaction({signature: input, holders}) : n === 32 ? readAddress(input, checked, {holders}) : readTransaction({transaction: input, holders});
}
async function example() { const r = await checked('getSignaturesForAddress', ['JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', {commitment: 'finalized', limit: 25}], 'history'), s = r.find(x => !x.err); if (!s) throw Error('No recent Jupiter transaction was returned'); return {signature: s.signature}; }
// Puts an agent's journal on chain: creates its account the first time, then records the current journal root.
async function anchor({id, authority}) {
  const program = env.SPHERICA_KERNEL_PROGRAM; if (!program) throw Error('No agent kernel is configured. Deploy programs/agent-kernel, then set SPHERICA_KERNEL_PROGRAM.');
  address(authority); const me = localIdentity(agents().get(id)), at = derive(address(program), authority, me.id).agent, a = (await many(checked, [at])).accounts.get(at), s = a?.owner === program ? decodeState(a.data) : null;
  const ix = instruction(s ? {program, authority, id: me.id, operation: 'evidence', sequence: s.sequence, root: s.root, commitment: me.memoryRoot} : {program, authority, id: me.id, operation: 'initialize', genome: me.genome});
  return {step: s ? 'record' : 'create', account: at, recorded: s?.sequence ?? null, transaction: await unsigned(authority, [{program, accounts: ix.accounts, data: Buffer.from(ix.data, 'hex')}])};
}
async function airdrop(to) { if (!practice) throw Error('Only practice mode has free money'); return {signature: await checked('requestAirdrop', [address(to), 5e9])}; }

const health = () => ({ok: true, network, practice, holdProgram: env.SPHERICA_HOLD_PROGRAM || null, vaultProgram: env.SPHERICA_VAULT_PROGRAM || null, kernelProgram: env.SPHERICA_KERNEL_PROGRAM || null, watchSeconds: watchEvery, live: stream.live, lastCheck, alerts: !!env.SPHERICA_ALERT_WEBHOOK, public: open, hosted, paid: !!paywall});
const GET = {
  '/api/health': health, '/api/status': status, '/api/example': example, '/api/watch': () => ({watches: watch.list(), live: stream.live}), '/api/upgrades': () => upgrades(), '/api/agents': () => ({agents: agents().list()}),
  '/api/sbic/example': async () => ({hex: (await readFile(new URL('./core.mjs', import.meta.url))).toString('hex'), classification: 'Actual project source code; not blockchain data'}),
};
const POST = {
  '/api/radius': d => radius(d.input), '/api/holder': d => resolveHolder(checked, address(d.address), (Array.isArray(d.via) ? d.via : []).slice(0, 1).map(address)), '/api/recheck': d => recheck(d.evidence),
  '/api/guard': ({transaction, evidence, deadlineSeconds}) => guard({transaction, evidence, deadlineSeconds}), '/api/send': ({transaction, reviewed, evidence, acceptAdded}) => submit({transaction, reviewed, evidence, acceptAdded: acceptAdded === true}), '/api/outcome': d => outcome(d.signature),
  '/api/watch/add': async d => follow(await watch.add(d)), '/api/watch/remove': d => follow(watch.remove(d.id)), '/api/watch/check': () => watch.checkAll(),
  '/api/passport/issue': async d => issuer.issue(await radius(d.input, true)), '/api/passport/verify': async d => ({...await verifyPassport(d.passport), mine: d.passport.issuer === issuer.address}),
  '/api/tokens': d => findTokens(d.query), '/api/swap': d => swapTransaction(d), '/api/backing': d => backing(d.mint), '/api/token': async d => { const {decimals} = (await analyzeAccount(address(d.mint))).decoded; if (decimals === undefined) throw Error('That is not a token'); return {decimals}; }, '/api/proposal/act': ({proposal, member, action, evidence}) => actOnProposal({proposal, member, action, evidence}), '/api/proposal/pay': ({multisig, member, to, amount, mint}) => proposePayment({multisig, member, to, amount, mint}), '/api/trial': d => trialRun(d.proposal),
  '/api/vault': d => d.owner ? vaultPosition(d) : readVault(d), '/api/vault/build': d => vaultTransaction(d), '/api/practice/airdrop': d => airdrop(d.address), '/api/practice/multisig': async d => { if (!practice) throw Error('Only practice mode makes practice multisigs'); const m = await practiceMultisig(d.owner); await airdrop(m.treasury); await airdrop(m.vault); return m; },
  '/api/analyze': d => { const input = String(d.input || '').trim(), n = base58(input).length; if (n === 32) return analyzeAccount(input); if (n === 64) return analyzeTransaction(input); throw Error('Provide a Solana address or transaction signature'); },
  '/api/simulate': d => simulate(d.transaction), '/api/asset': d => asset(d.input), '/api/portfolio': d => portfolio(d.input), '/api/reserves': d => reserveAudit(d), '/api/history': d => history(d.input, d.limit), '/api/feature': d => featureStatus(d.input), '/api/capture': d => captureTransaction(d.input),
  '/api/lab': d => { const b = bytes(d.hex); return {fingerprint: fingerprint(b), prediction: predict(b)}; }, '/api/economics': d => economics(d),
  '/api/sbic/corpus': d => collectCorpus(d.signatures), '/api/sbic/train': d => train(models(), d), '/api/sbic/predict': d => predictModel(models(), d),
  '/api/agents/create': d => agents().create(d.name), '/api/agents/get': d => agents().get(d.id), '/api/agents/run': d => agents().run(d.id, d.task, d.input), '/api/agents/evolve': d => agents().evolve(d.id, d.modelHash), '/api/agents/delegate': d => agents().delegate(d.id, d.helper, d.task, d.input), '/api/agents/anchor': anchor,
  '/api/evidence/replay': d => replay(agents().get(d.id), d.sequence, d.input, models()), '/api/kernel/identity': d => localIdentity(agents().get(d.id)), '/api/kernel/instruction': d => instruction(d), '/api/kernel/inspect': d => inspectKernel(d), '/api/kernel/prepare': d => prepareKernel(d),
};
// For other people's software. Free unless SPHERICA_PAY_TO is set.
const PUBLIC = {'/v1/read': ['Who can change a Solana transaction', d => radius(d.input, true)], '/v1/recheck': ['Whether a reading still holds', d => recheck(d.evidence)], '/v1/proposals': ['Waiting Squads proposals', d => openProposals(checked, d.multisig)], '/v1/backing': ['What backs a token', d => backing(d.mint)]};

function json(res, code, obj, headers = {}) { res.writeHead(code, {'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers}); res.end(JSON.stringify(obj)); }
async function body(req) { const chunks = []; let size = 0; for await (const c of req) { size += c.length; if (size > 200000) throw Error('Request too large'); chunks.push(c); } const d = JSON.parse(Buffer.concat(chunks).toString()); if (!d || typeof d !== 'object' || Array.isArray(d)) throw Error('Send a JSON object'); return d; }
const own = (table, path) => Object.hasOwn(table, path) ? table[path] : null;
// Pages are checked for changes on every visit, but only sent again when they did change.
const seen = new Map();
async function page(req, res, f) {
  const [name, type] = f || ['missing.html', 'text/html'], raw = await readFile(new URL('./public/' + name, import.meta.url)), etag = `"${createHash('sha256').update(raw).digest('hex').slice(0, 20)}"`, zip = !type.startsWith('font') && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const head = {'content-type': type.startsWith('font') ? type : type + '; charset=utf-8', 'cache-control': 'no-cache', etag, vary: 'accept-encoding', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'", ...(https(req) ? {'strict-transport-security': 'max-age=31536000'} : {})};
  if (f && req.headers['if-none-match'] === etag) { res.writeHead(304, head); return res.end(); }
  if (zip && !seen.has(etag)) { if (seen.size > 60) seen.clear(); seen.set(etag, gzipSync(raw)); } const body = zip ? seen.get(etag) : raw;
  res.writeHead(f ? 200 : 404, {...head, ...(zip ? {'content-encoding': 'gzip'} : {}), 'content-length': body.length}); res.end(req.method === 'HEAD' ? undefined : body);
}
export const server = http.createServer(async (req, res) => {
  try {
    if (!allowed.has(hostOf(req.headers.host || ''))) return json(res, 421, {error: 'Unknown host'});
    const path = new URL(req.url, 'http://localhost').pathname;
    if (open && PRIVATE.test(path)) return json(res, 403, {error: 'This is turned off on a public site. Run your own copy of Spherica to use it.'});
    if (open && /^\/(api|v1)\//.test(path) && path !== '/api/health' && tooMany(req)) return json(res, 429, {error: 'Too many requests. Wait a minute and try again.'}, {'retry-after': '60'});
    if (path === '/api/account' || path.startsWith('/api/account/')) { if (req.method === 'POST' && req.headers.origin && !sameOrigin(req)) return json(res, 403, {error: 'Cross-origin operation denied'}); return await account(req, res, path); }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const g = own(GET, path); if (g) return json(res, 200, await g());
      return path.startsWith('/api/') || path.startsWith('/v1/') ? json(res, 404, {error: 'Not found'}) : await page(req, res, own(files, path));
    }
    if (req.method !== 'POST') return json(res, 405, {error: 'Not supported'});
    if (req.headers.origin && !sameOrigin(req)) return json(res, 403, {error: 'Cross-origin operation denied'});
    const p = own(PUBLIC, path), h = own(POST, path); if (!p && !h) return json(res, 404, {error: 'Not found'});
    const d = await body(req);
    if (p && paywall) { const r = await paywall.serve(req.headers['payment-signature'], {url: `${env.SPHERICA_TRUST_PROXY === '1' && req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}${path}`, description: p[0], mimeType: 'application/json'}, () => p[1](d)); return json(res, r.status, r.body, r.headers); }
    return json(res, 200, await (p ? p[1] : h)(d));
  } catch (e) { json(res, 400, {error: safeError(e)}); }
});
if (env.NODE_ENV !== 'test') {
  const port = Number(env.PORT || 8787);
  server.listen(port, env.HOST || '127.0.0.1', () => console.log(`Spherica: http://127.0.0.1:${port}${network === 'mainnet' ? '' : ` (${network})`}`));
  if (accounts) stream.set(accounts.addresses()); if (!open || accounts) setInterval(() => checkNow(), watchEvery * 1000); if (!open) follow();
  accounts?.telegram?.run();
  // Hosts stop a program by asking first. Finish what is being answered, then go.
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { accounts?.telegram?.stop(); stream.close(); server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
}
