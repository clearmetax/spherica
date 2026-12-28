# Architecture
Current: browser HTML/CSS/JS → loopback Node HTTP service → configured mainnet JSON-RPC (separate optional history endpoint). Local core uses BigInt economic arithmetic, SHA-256, empirical byte entropy, normalized histograms, unigram and exact suffix cache. Canvas fixed spherical layout displays actual byte counts; rotation is presentation. No database or trained model. JSON export is evidence output, not a signed passport.

Target: TypeScript UI/SDK, Rust execution and parsing, Python/PyTorch research, Lean/mathlib verification, isolated proof workers, Postgres/ClickHouse/vector search and artifact storage as demand warrants. Ingest finalized state and bank-aware streams, version runtime contexts and invalidate evidence upon changed dependencies. Separate trust boundaries for inference, execution, proofs and payments.

SPCO target fields: schema version, chain identity, object ID, executable/source hashes, runtime version/features, state commitment, dependencies, fingerprints, theorem statements, proof artifact hash, assumptions, validity policy and provenance. Exact hashes are integrity commitments, not similarity scores. On-chain registry should commit to artifacts rather than store full proofs; an on-chain commitment does not independently verify a Lean theorem.

## v0.3 S-BIC vertical slice
UI -> HTTP training -> bounded Node worker -> model store -> inference -> optional new-agent decision journal. Solana capture uses existing history RPC and genesis guard. Learned-state visualization uses explicitly labeled coordinate projection. This is local experimental infrastructure, not a deployed Solana program.

v0.4: `/api/evidence/replay`, `/api/kernel/identity`, `/api/kernel/instruction`, `/api/kernel/inspect`, `/api/kernel/prepare` connect the ninth workspace to local replay and kernel client. Native program source has bounded 145-byte state; on-chain root and local journal root intentionally differ. Reference transition engine is executable JS, not a validator. See protocols/KERNEL_WIRE.md.
