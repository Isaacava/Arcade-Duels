# Arcade Duels — Solana Blitz v11 Submission

## Project

**Arcade Duels** is a skill-based 1v1 arcade competition on Solana Devnet. Players choose a game and stake, get randomly matched with another player at the same stake, play the same seeded challenge, and receive an automatic settlement based on the verified result. Winners receive 90% of the pot; ties refund both players.

The current game lineup is Drift Boss, Earth Defenders, Karate Kiddo, Neon Waves (Space Waves), and Versus 2048. The four imported Telegram Mini App games retain their original game markup, styles, canvas renderers, and gameplay engines. Versus 2048 uses server-authoritative move validation.

## Links

- **Live app:** https://arcade-duels.vercel.app/
- **Source code:** https://github.com/Isaacava/Arcade-Duels
- **Demo video:** Record and add the public video URL here before submitting.
- **MagicBlock proof:** Add the project-specific Devnet VRF request transaction after the program is deployed and a real duel receives its callback. Do not use the shared MagicBlock VRF program address as proof of this project's deployment.

## Pitch

Arcade Duels turns familiar arcade games into competitive, head-to-head matches. Instead of relying on a centralized tournament operator, players connect a Solana wallet, select a game and stake, and enter random matchmaking. Both players fund the same escrowed match. The game challenge is seeded once, scores are checked by the backend, and the result triggers settlement. Winners receive 90% of the combined pot, while ties refund both players.

The project includes five playable games, random matchmaking, wallet-signed match actions, stake verification, match history, profiles, a leaderboard, payout retry handling, and a MagicBlock VRF integration path for verifiable match seeds.

## Live demo recording plan

Record the real app in a browser or Phantom mobile browser. Use two Devnet wallets that you control.

1. Open the live app and connect Wallet A.
2. Select a game and stake, then enter random matchmaking.
3. Connect Wallet B in a separate browser profile/device and choose the same game and stake.
4. Show both wallets funding the same match and the match moving to the live state.
5. Play a short round and show both scores being submitted.
6. Show the result and the payout transaction in Solana Explorer.
7. If MagicBlock VRF is active, show the match's VRF request transaction and the successful VRF seed indicator. If it is not active, do not imply that the match used VRF.

Keep the recording continuous where practical. Show the app, wallet approvals, match result, and Explorer evidence rather than using generated gameplay or mock transaction screens.

## 60-second spoken pitch for the real demo

> Arcade Duels brings competitive arcade gaming to Solana. Players choose from five skill-based games, select a stake, and get randomly matched with someone playing the same game for the same amount. Both players fund the match through their wallets, then compete on the same seeded challenge. The backend validates gameplay, prevents duplicate score submissions, and settles the result automatically. The winner receives 90 percent of the pot, and a tie returns both stakes. We built this with Solana escrow and wallet signatures, and integrated MagicBlock VRF for verifiable match seeds. Here is a real match from wallet funding through gameplay and settlement.

Only use the final sentence about MagicBlock VRF after the program is deployed and a real match shows a successful VRF callback. If the demo is recorded before that, replace it with: “The MagicBlock VRF program and callback flow are implemented, and Devnet deployment is in progress.”

## Suggested 60-second edit

- **0–8s:** Show the real app and all five game cards.
- **8–16s:** Connect Wallet A, choose a game and stake, and start random matchmaking.
- **16–26s:** Show Wallet B joining the same queue and both real stake approvals.
- **26–42s:** Play the match; keep enough of the game visible to demonstrate it is playable.
- **42–52s:** Show both submitted scores, the winner, and the settlement result.
- **52–60s:** Show the real Solana Explorer transaction for the payout and, if active, the project-specific MagicBlock VRF request/callback evidence.

Do not fabricate wallet approvals, scores, transaction signatures, VRF callbacks, or Explorer screens. If the full two-wallet match takes longer than one minute, record the continuous session first and make a clearly edited highlight cut.

## Technical architecture

- Frontend and API: JavaScript application deployed on Vercel.
- Persistence and matchmaking: MongoDB.
- Chain: Solana Devnet.
- Escrow and payouts: SOL transfers verified against the configured escrow wallet.
- Match authorization: Ed25519 wallet signatures for sensitive match actions.
- Game integrity: deterministic score replay for Drift Boss, Earth Defenders, Karate Kiddo, and Neon Waves; server-authoritative moves for Versus 2048.
- Randomness: Anchor program using MagicBlock's VRF request/callback flow.

## Verification status

The application has a production Vercel deployment. The random-match funding path has been hardened so a repeated callback with the exact same confirmed deposit signature is idempotent, and the browser now deduplicates simultaneous stake-approval attempts for the same duel. An automated regression assertion covers the repeated callback.

**Important:** The MagicBlock Anchor program must still pass its current GitHub Actions build, be deployed to Devnet, and be configured in the Vercel Production environment before the project can claim a live project-specific VRF result. A VRF request signature and successful callback from a real duel must be added above as proof. The app currently has a server-seed fallback if VRF is unavailable.

The gameplay simulation itself is currently backend-validated; it has not been migrated to an Ephemeral Rollup. Do not describe the game simulation as running inside an Ephemeral Rollup.
