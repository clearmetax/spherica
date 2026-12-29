import {header, health} from './review.js';
header(); for (const e of document.querySelectorAll('.site')) e.textContent = location.origin;
health.then(h => { const t = document.querySelector('#terms'); if (t && h.paid) t.textContent = 'Send JSON with POST. Each call is paid for in USDC with x402: the first answer has status 402 and says what to pay.'; });
