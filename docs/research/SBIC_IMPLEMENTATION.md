# S-BIC experimental implementation — v0.3 (2026-12-28)

## What is implemented
A dependency-free CPU research model, not the full original S-BIC specification. 256-byte vocabulary, 16-dimensional embeddings, four-byte causal context, 16 depthwise causal filters, groups of four channels for trainable pointwise mixing with residual input, tanh, optional L2-normalized hidden states and a dense byte softmax. Embedding gradients are projected to the tangent plane and updated using the spherical exponential map; other weights use ordinary SGD. Manual backpropagation covers the complete network. Repeated token embeddings aggregate their gradients before update. Zero tangent gradient is a no-op. The model uses no tokenizer and no external AI service.

The exact longest-suffix cache (maximum depth 32) searches the already available prefix. Weight = hits/(hits+4). The hybrid is a convex mixture of cache and neural distributions; the weighting rule is heuristic, not learned. The cache is session-prefix only, not persistent historical induction. No structural masks yet. The hidden state is a real measured 16-dimensional vector, displayed using first coordinates, not a faithful rendering of all of S^15. The original histogram sphere remains separately labeled.

## Experimental method and results
Run `npm run benchmark -- core.mjs docs/research/SBIC_BENCHMARK.json`. Actual project source bytes (not Solana transactions), 2,605 bytes, contiguous 80/20 holdout, 4 epochs, seed 42, 8,576 parameters per model. Both neural variants use the same initial weights, context, optimizer learning rate and number of steps; spherical changes embedding updates AND hidden normalization, so it does not isolate each geometry contribution. Evaluation has frozen neural weights and online prefix-only unigram and cache. Smoothed cache uses 99% empirical cache and 1% unigram when a hit exists. No cache hit uses unigram. Six methods measured. The JSON is the real recorded experiment. Spherical hybrid attained 4.659806 bits/byte vs Euclidean hybrid 4.786410; standalone spherical 5.487972 vs Euclidean 5.563529. Smoothed cache achieved slightly greater top-1 accuracy than spherical hybrid but much worse log loss. This is one small single-seed source-code experiment, not evidence of general superiority, cryptographic prediction, Solana expertise or production latency. Evaluation is not family separated. Source can contain repetition across split. No claim of novelty.

## Product integration
`POST /api/sbic/train` accepts hex and integer epochs 1–8; 128–8192 bytes. One worker at a time, 120s timeout. Model commitment is SHA-256 of repository canonical JSON, stored locally as `<hash>.json`, plus active `sbic.json`. `POST /api/sbic/predict` accepts hex plus optional modelHash and returns full distributions and measured state; checkpoint hash is checked at read. Local agents created after v0.3 can execute neural tasks and record model commitment, input hash, result and result hash in journal. Existing genomes remain unchanged and do not gain permissions automatically. No proof of correct inference or on-chain anchoring. `POST /api/sbic/corpus` fetches finalized base64 transactions from configured real history RPC, checks mainnet identity, deduplicates exact bytes, and returns signature/slot/hash/offset records. Capture order is caller supplied. Training from pasted/captured bytes currently records the corpus digest but does not automatically bind transaction provenance into the checkpoint. Mainnet DNS failed in current environment.

## Follow-on research / gates
- Collect large actual finalized Solana corpora with transaction/program-family grouping, chronological separation, exact and near-duplicate detection, persistent corpus manifests, and signature/slot linkage. Test cross-format generalization. Avoid data leakage and claims about signatures/private keys.
- Factorial ablations: embedding geodesics vs normalization vs unconstrained; trainable cache gating vs heuristic; larger context and multiscale grouped convolutions; deterministic protocol masks with zero-valid-byte handling; persistent suffix indexes; compare PPM and stronger byte-transformer baselines. Multiple seeds and confidence intervals; compare wall time, memory, compute and accuracy.
- Add adaptive computation routing and per-byte surprisal. Investigate how real geometric states improve fingerprints and reusable theorem retrieval. Add interoperable model serialization, signed manifests, sandboxed reproducible inference and evidence-gated on-chain transitions.
- Connect agent receipts to original native kernel, not just a memo; verify policy and exact model/inputs. Build independent data availability and controlled evolution.

## Primary research checked this pass
- nGPT: https://arxiv.org/abs/2410.01131 — hyperspherical representations are prior art, not a Spherica novelty claim.
- Byte Latent Transformer: https://arxiv.org/abs/2412.09871 — entropy-adaptive byte-level computation is prior art.
- Solana getTransaction: https://solana.com/developers/docs/rpc/http/gettransaction — base64 serialized transactions, finalized commitment and explicit supported transaction version. Actual feature activation still requires chain verification.

## First result on Solana data, 2026-12-28
Run `node scripts/benchmark-sbic-solana.mjs`. Trained on 8,192 bytes from one mainnet block, tested on 4,096 byte samples from a block a day later, five seeds, signatures removed.

| Bits per byte, lower is better | Programs seen in training | Programs never seen |
|---|---|---|
| Three-byte n-gram | **5.079** | 7.385 |
| Euclidean model | 6.304 | 7.154 |
| Spherical model | 6.455 | **7.094** |
| Byte frequencies only | 7.225 | 7.524 |

On programs it has seen, a plain n-gram table is far better than either neural model, and the spherical version is worse than the Euclidean one. On unseen programs the spherical model has the lowest loss by a small margin, while the n-gram table still guesses the next byte right more often (19.3% against 14.6%). Blending in the suffix cache made every model's loss worse here.

This does not support the claim that S-BIC is a better way to read Solana data. It is one pair of blocks with 6 and 9 test transactions, so the unseen result in particular needs many more blocks before it means anything.
