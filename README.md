# Arcade Duels (Solana Blitz v11)
Staked 1v1 skill duel with three games (Drift Boss-style, Neon Waves, Ninja Chop; creator picks). Players stake devnet SOL into an escrow wallet, both play the same seeded run, the server re-simulates the input log (public/games.js) and pays the winner 90% of the pot (tie = refund).

## Deploy
1. Push this folder to GitHub, import the repo in Vercel (framework: Other).
2. Create a MongoDB Atlas cluster (allow 0.0.0.0/0 for Vercel).
3. Generate an escrow keypair (`solana-keygen new --outfile escrow.json`), airdrop devnet SOL to it.
4. In Vercel env vars set `MONGODB_URI` and `ESCROW_SECRET` (the JSON array from escrow.json). See `.env.example`.

## Known gaps (next steps)
- Swap server-side seed for MagicBlock VRF and move gameplay to an Ephemeral Rollup.
- No wallet-signature auth on submit; no timeout refund if a player never plays.

## MagicBlock VRF (verifiable match seed)
`programs/duel_vrf` is an Anchor program that requests MagicBlock VRF randomness per match and stores the seed on-chain.
1. `anchor build` then `anchor keys sync`, put the new id in `declare_id!` + `Anchor.toml`, `anchor build && anchor deploy --provider.cluster devnet`.
2. Copy `target/idl/duel_vrf.json` to `lib/duel_vrf.json`.
3. Fund the escrow wallet with devnet SOL (it pays rent + VRF fee), set `DUEL_PROGRAM_ID` in Vercel.
With `DUEL_PROGRAM_ID` unset, or if VRF doesn't answer within 60s, the server seed is used and the match shows `seed: server`.
Not done yet: moving the gameplay itself onto an Ephemeral Rollup.

## Safety features
- Submit/cancel/claim require an ed25519 wallet signature (`duel:<code>:<action>`), so nobody can play or cancel for another player.
- `claim`: cancels an open match (refund), forfeits to the player who finished if the other never plays within 5 min (`LIVE_MS`), refunds both if nobody plays, and retries failed payouts without double-paying.

## Tests (123 checks)
`test/run-all.sh` boots MongoDB + a local `solana-test-validator`, then runs: API duels for all 3 games with real SOL transfers/payouts (`e2e.js`), timeouts/cancel/VRF fallback/payout retry (`e2e2.js`), and the real page in jsdom with a mock Phantom wallet (`ui.js`). Needs `mongod` and `solana-test-validator` on your machine; `npm i` first.
