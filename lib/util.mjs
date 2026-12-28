import {createHash} from 'node:crypto';
import {base58} from '../core.mjs';
const ALPH='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const sha=b=>createHash('sha256').update(b).digest('hex');
export function encode58(b){b=Buffer.from(b);let n=0n;for(const x of b)n=n*256n+BigInt(x);let s='';while(n){s=ALPH[Number(n%58n)]+s;n/=58n}for(const x of b){if(x!==0)break;s='1'+s}return s}
export function address(s){if(typeof s!=='string'||base58(s).length!==32)throw Error('Expected a Solana public key');return s}
export function sig(s){if(typeof s!=='string'||base58(s).length!==64)throw Error('Expected a Solana transaction signature');return s}
export function uint(v,label='Amount',max=(1n<<64n)-1n){if(typeof v!=='string'||!/^\d{1,78}$/.test(v))throw Error(`${label} must be an unsigned integer string`);const n=BigInt(v);if(n>max)throw Error(`${label} exceeds supported integer range`);return n}
export function integer(v,label,min,max){const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw Error(`${label} must be an integer from ${min} to ${max}`);return n}
export function b64(s,max=4096){if(typeof s!=='string'||!s.length||s.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error('Invalid canonical base64');let b=Buffer.from(s,'base64');if(b.length>max||b.toString('base64')!==s)throw Error('Invalid or oversized base64');return b}
export function canonical(x){if(x===null||typeof x==='boolean'||typeof x==='string'||typeof x==='number'){if(typeof x==='number'&&!Number.isFinite(x))throw Error('Nonfinite number');return JSON.stringify(x)}if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object'){return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'}throw Error('Invalid canonical JSON value')}
export const digest=x=>sha(canonical(x));
export const now=()=>new Date().toISOString();
// Preserve unsafe integer literals received from RPC as decimal strings, using Node 22's JSON source context.
export function parseExact(text){return JSON.parse(text,(_k,v,ctx)=>{if(typeof v==='number'&&Number.isInteger(v)&&!Number.isSafeInteger(v)){if(!ctx||!/^[-]?\d+$/.test(ctx.source))throw Error('Unsafe numeric value in RPC');return ctx.source}return v})}
export function exact(v){if(typeof v==='string'&&/^\d+$/.test(v))return BigInt(v);if(typeof v==='number'&&Number.isSafeInteger(v)&&v>=0)return BigInt(v);throw Error('Missing or inexact unsigned RPC quantity')}
export function ratio(n,d,places=8){if(d<=0n)return null;let scale=10n**BigInt(places),v=n*scale/d;return `${v/scale}.${(v%scale).toString().padStart(places,'0')}`}
export function safeError(e){let msg=String(e?.message||e);return msg.replace(/https?:\/\/[^\s"']+/gi,'[provider URL]').slice(0,500)}
