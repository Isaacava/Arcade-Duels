# Arcade Duels — Solana Blitz v11 Pitch & Demo

## 30-second pitch

Arcade Duels turns familiar mini-games into quick, skill-based 1v1 competitions on Solana. Players choose a game and SOL stake, get paired with a random opponent who chose the same game and stake, and compete on the same seeded challenge. The server independently replays gameplay inputs (and validates every Versus 2048 move) before settling the result. Winners receive 90% of the pot; ties refund both players.

The goal is to make competitive arcade gaming feel instant and accessible while keeping the money movement and verifiable randomness connected to Solana.

## What to demonstrate

1. Open the live Devnet app and connect a Phantom wallet set to **Devnet**.
2. Choose Drift Boss, Earth Defenders, Karate Kiddo, Neon Waves / Space Waves, or Versus 2048.
3. Select a stake (0.01, 0.05, or 0.10 SOL) and choose **Find random opponent**.
4. Connect a second Devnet wallet and select the same game and stake to complete matchmaking.
5. Show both players funding the match escrow, then start the same seeded game.
6. Finish both runs and show the server-replayed scores and payout/refund transaction links in Solana Explorer.
7. Open the MagicBlock VRF program link below and explain that the app's Anchor callback verifies the VRF proof before the backend accepts the random seed.

## MagicBlock integration

The repository contains an Anchor program in `programs/duel_vrf` and a backend VRF request/callback flow in `lib/vrf.js`. The integration targets MagicBlock's Devnet VRF program and the `DEFAULT_QUEUE`. The app stores the request signature on each match and exposes it in the match result.

**Important status note:** a MagicBlock VRF request from a live Arcade Duels match is the correct project-specific Explorer proof. A link to MagicBlock's shared VRF program only proves that the shared program exists; it does not prove that this app has successfully invoked it. Do not describe the integration as live until a real match returns `seedSource: "vrf"` and its `vrfRequestSig` opens successfully in Explorer.

## Submission links

- Live project: https://arcade-duels.vercel.app/
- Source code: https://github.com/Isaacava/Arcade-Duels
- MagicBlock VRF program (Devnet): https://explorer.solana.com/address/Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz?cluster=devnet

## Project details

- Network: Solana Devnet
- Games: Drift Boss, Earth Defenders, Karate Kiddo, Neon Waves / Space Waves, Versus 2048
- Matchmaking: random 1v1 by game and stake
- Settlement: 90% to winner; full refunds on ties
- Verification: server-side replay for score-based games; server-authoritative move validation for Versus 2048
- MagicBlock: VRF integration in Anchor + backend request/callback flow
