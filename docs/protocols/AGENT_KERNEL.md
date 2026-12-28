# SAIO / SGP / SMF / SPCI candidate protocol v0.1
Status: specification plus local journal implementation only. No Solana program deployed or compiled. Not an established standard.

## Original research direction: evidence-gated agent transitions
Rather than another identity registry, build a state machine in which versioned intelligence, economic constraints and evidence are part of the same authorized transition. Agent registry interoperability (ERC-8004/Metaplex) is useful but does not replace our kernel. Distinct claims: integrity of commitments, validity of policy checks, correctness of computation, and truth of external state; none imply the others.

State: agent identifier, authority, operator delegation, genome hash, policy hash, model hash, sequence, memory root, treasury PDA, status, runtime version. Domain-separate all commitments and include cluster genesis, program ID, agent PDA, version, sequence and canonical payload. Store actual artifacts off-chain with replicated content-addressed retrieval. On-chain account should contain only bounded state. Use deterministic PDA seeds per agent; validate owner, discriminator, seeds, signer, writable flags, account aliasing, rent, amount and checked arithmetic.

Candidate instruction set: initialize, propose capability, authorize genome upgrade, append evidence, pause/resume, rotate operator, settle bounded service request, withdraw via approved policy, revoke delegation. First release must not allow arbitrary CPI. Each state-changing request includes expected sequence and previous root; reject stale/replayed requests. For settlement bind job ID, payer, recipient, mint, amount, expiry, request/result hash and policy version; preserve idempotency. Explicit permission boundaries and governance of upgrade authority. Relayers/keepers submit transactions; no on-chain scheduling assumption.

Local implementation uses sorted-key JSON and SHA-256 (not yet RFC 8785 or cross-language canonical format), genesis event plus decisions. It records input hashes, result hashes and actual result, not full inputs; external reproducibility requires original input. Local journal is tamper-evident only against a trusted known root; an attacker able to rewrite all events and root can forge it. No signature, authentication, external anchor, transaction, proof or funds. Single-process trusted filesystem.

## Research gates
- Replay and concurrency: two competing workers submit same sequence, only one valid transition; stale genome cannot authorize spend.
- Policy proof: authorized, bounded, recipient-constrained settlement preserves reserve and budget; prove using Lean exact semantics then compare Rust/SVM traces.
- Evidence availability: retrieve artifact after original operator disappears; benchmark bytes and costs.
- Evolution: compare candidate vs incumbent on frozen benchmark; require explicit authority, capability compatibility, rollback plan and version lineage; never unrestricted self-modification.
- Collaboration: paid subjobs form a DAG with bounded depth/cost and cycle detection; each receipt links dependency commitments and settlement, not merely AI text.

## v0.3 off-chain prototype
New local agent genomes allow trained-model inference with model hash in the decision result and hash-linked journal. Checkpoint commitments are locally retrievable. This is not the on-chain kernel, and does not prove inference correctness. Existing agents retain original permissions.

## v0.4 implementation slice
Native Rust candidate plus JS client and replay path now exist. See KERNEL_WIRE.md for exact wire protocol and limits. The older broader candidate instruction set remains future work; no treasury or delegation implemented. No Rust compilation or deployment established.
