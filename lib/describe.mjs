// Says in plain words what common instructions do. Anything not recognised is named, never guessed at.
import {encode58} from './util.mjs';
import {SYSTEM, TOKEN, TOKEN22, MEMO, LOADER} from './solana.mjs';
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', BUDGET = 'ComputeBudget111111111111111111111111111111';
const units = (n, d) => { const s = String(n).padStart(d + 1, '0'), a = s.slice(0, s.length - d), b = d ? s.slice(-d).replace(/0+$/, '') : ''; return a.replace(/\B(?=(\d{3})+$)/g, ',') + (b ? '.' + b : ''); };
const AUTHORITY = ['create more of', 'freeze', 'own', 'close'];

/** One instruction as a sentence, or null when it only sets limits. `name` turns an address into a known name. */
export function describe({program, accounts: a, data}, name = () => null) {
  const d = Buffer.from(data), who = k => name(k) || k, tag = d[0], u64 = o => d.readBigUInt64LE(o), other = `Calls ${who(program)}. Spherica does not know what this step does.`;
  try {
    if (program === BUDGET) return null;
    if (program === MEMO) { const text = d.toString('utf8').replace(/[^\x20-\x7e]/g, '?').slice(0, 120); return `Writes a note: “${text}”`; }
    if (program === SYSTEM && d.length >= 4) {
      const t = d.readUInt32LE(0); if (t === 2 && d.length >= 12 && a.length >= 2) return `Pays ${units(u64(4), 9)} SOL to ${a[1]}.`;
      if (t === 0 && a.length >= 2) return `Creates the account ${a[1]}.`; if (t === 1) return `Hands control of ${a[0]} to the program ${who(encode58(d.subarray(4, 36)))}.`; return other;
    }
    if (program === ATA) return `Opens a token account for ${a[2]}.`;
    if (program === TOKEN || program === TOKEN22) {
      if (tag === 12 && d.length >= 10) return `Sends ${units(u64(1), d[9])} of token ${who(a[1])} to token account ${a[2]}.`;
      if (tag === 3 && d.length >= 9) return `Sends ${u64(1)} of the smallest units of a token from ${a[0]} to token account ${a[1]}.`;
      if (tag === 4 || tag === 13) return `Lets ${a[tag === 4 ? 1 : 2]} spend tokens from ${a[0]}.`;
      if (tag === 5) return `Stops anyone else spending from ${a[0]}.`;
      if (tag === 6) { const to = d[2] === 1 && d.length >= 35 ? encode58(d.subarray(3, 35)) : null, what = AUTHORITY[d[1]]; return what ? `${to ? `Lets ${to}` : 'Lets nobody'} ${what} ${who(a[0])} from now on.` : other; }
      if (tag === 7 || tag === 14) return `Creates more of token ${who(a[0])}.`; if (tag === 8 || tag === 15) return `Destroys tokens held in ${a[0]}.`;
      if (tag === 9) return `Closes the token account ${a[0]}.`; if (tag === 10) return `Freezes the token account ${a[0]}.`; if (tag === 11) return `Unfreezes the token account ${a[0]}.`; if (tag === 17) return null; return other;
    }
    if (program === LOADER && d.length >= 4) {
      const t = d.readUInt32LE(0); if (t === 3) return `Replaces the code of ${who(a[1])} with the code uploaded at ${a[2]}.`;
      if (t === 4 || t === 7) return a[2] ? `Lets ${a[2]} replace the code at ${a[0]} from now on.` : `Makes the code at ${a[0]} permanent.`; if (t === 5) return `Closes ${a[0]}. If it is a program, it stops working for good.`; if (t === 6) return `Makes room for a bigger version of ${who(a[1])}.`;
    }
  } catch { /* shorter than expected: say so below */ }
  return other;
}
/** Same steps are grouped, so a long batch cannot bury an unusual one. If the list is still too long, it says so first. */
export function describeAll(list, name, most = 60) {
  const seen = new Map(); for (const i of list) { const t = describe(i, name); if (t) seen.set(t, (seen.get(t) || 0) + 1); }
  const s = [...seen].map(([t, n]) => n > 1 ? `${t} (${n} times)` : t); return s.length > most ? [`This has ${s.length} different steps and only ${most} are shown. Do not approve it from here.`, ...s.slice(0, most)] : s;
}
