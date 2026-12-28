# Mathematical specification
Current histogram embedding e = counts / L2 norm; empirical entropy = -sum p log2 p. This is descriptive entropy, not a cryptographic randomness test. Baseline p=(count+1)/(N+256); cache finds longest observed exact suffix up to 32 bytes and counts following bytes in the submitted prefix; mixture weight hits/(hits+4). It uses no external historical dataset. No learned weights.

Proposed S-BIC: spherical embeddings x in S^(d-1), tangent gradient gT=g-(x·g)x, exponential-map update x'=x cos(eta||gT||)-gT/||gT|| sin(eta||gT||) (zero gradient leaves x unchanged); causal grouped depthwise convolutions; adaptive cache mixture; deterministic mask with explicit empty-mask handling. Full original S-BIC specification is missing. Training geometry is distinct from inference trajectories. Benchmark against strong baselines before novelty or performance claims.

Economic model: R>0, S>0, 0<=B<S, R+Y-L>=0. New NAV ratio (R+Y-L)/(S-B) >= R/S iff S(Y-L)+RB>=0. Exact integer cross products avoid floating rounding. Deposit mint floor(aS/R); redeem floor(mR/S) are proposed rules requiring initialization, dust, donation, overflow and authorization analysis. No guaranteed market price or returns.

## v0.3 neural implementation
See research/SBIC_IMPLEMENTATION.md for actual forward/backpropagation design, embedding exponential-map update and cache mixture. Geometry is applied to embeddings and hidden state; remaining weights are Euclidean. No formal Lean proof of the neural model is claimed.

v0.4 agent transition: accept only authorized PDA state with expected sequence/root, valid opcode and pause state, and checked sequence increment. Root domain described in protocols/KERNEL_WIRE.md. Candidate Lean model in lean/AgentPolicy.lean addresses abstract authorization and pause; no proof checker run, no implementation correspondence established.
