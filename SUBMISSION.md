# Arcade Duels — Solana Blitz v11 Submission

## Project

**Arcade Duels** is a skill-based 1v1 arcade competition on Solana Devnet. Players choose a game and stake, get randomly matched with another player at the same stake, play the same seeded challenge, and receive an automatic settlement based on the verified result. Winners receive 90% of the pot; ties refund both players.

The current game lineup is Drift Boss, Earth Defenders, Karate Kiddo, Neon Waves (Space Waves), and Versus 2048. The four imported Telegram Mini App games retain their original game markup, styles, canvas renderers, and gameplay engines. Versus 2048 uses server-authoritative move validation.

## Links

- **Live app:** https://arcade-duels.vercel.app/
- **Source code:** https://github.com/Isaacava/Arcade-Duels
- **Demo video:** Record and add the public video URL here before submitting.
- **MagicBlock VRF program:** https://explorer.solana.com/address/8NiK49XqvjobsKHyuUSA682W9ynJNNSKXshd3Spf7Jpb?cluster=devnet
- **Program deployment transaction:** https://explorer.solana.com/tx/5VyJeGHtScaY2tZJampNAVegkMCZtvXmvhw3m1bNWL4JxfE1KssB3Xs7T95nBX2nAWaySQk4kdsB4HSrFvbDwCND?cluster=devnet
- **Project-specific VRF request and callback proof:** https://explorer.solana.com/tx/3wErGi5C3jxi1MaD5gr2Sa4mQBTbAvqQpKJdrgSpHWYAMfAHj2wXLhRQaxenbwDyjCZuS6DqFeJYtydZYwsxmbHG?cluster=devnet
- **Two-wallet payout transaction:** https://explorer.solana.com/tx/52r7UHaF3RrZe25W7HCTkjshYWbfpuTTZDmWA3i4CNPD2rGRWhwCzh2e9SJ8aKUGN6hBJpLifrBbKX6DWWpwjQ4M?cluster=devnet
- **Automated Devnet proof run:** https://github.com/Isaacava/Arcade-Duels/actions/runs/51019612375
- **Full integration test run:** https://github.com/Isaacava/Arcade-Duels/actions/runs/51020359976

## Pitch

Arcade Duels turns familiar arcade games into competitive, head-to-head matches. Instead of relying on a centralized tournament operator, players connect a Solana wallet, select a game and stake, and enter random matchmaking. Both players fund the same escrowed match. The game challenge is seeded once, scores are checked by the backend, and the result triggers settlement. Winners receive 90% of the combined pot, while ties refund both players.

The project includes five playable games, random matchmaking, wallet-signed match actions, stake verification, match history, profiles, a leaderboard, payout retry handling, and a deployed MagicBlock VRF program. A real two-wallet Devnet test confirmed that the match seed came from the VRF callback and that the payout transaction completed.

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

The final MagicBlock VRF claim is now backed by a real two-wallet Devnet test: both players funded a random match, the match reported `seedSource=vrf`, and the match settled with an on-chain payout. The public Vercel deployment still needs to be refreshed before claiming the live website is using this newly deployed program.

## Suggested 60-second edit

- **0–8s:** Show the real app and all five game cards.
- **8–16s:** Connect Wallet A, choose a game and stake, and start random matchmaking.
- **16–26s:** Show Wallet B joining the same queue and both real stake approvals.
- **26–42s:** Play the match; keep enough of the game visible to demonstrate it is playable.
- **42–52s:** Show both submitted scores, the winner, and the settlement result.
- **52–60s:** Show the real Solana Explorer transaction for the payout and, if active, the project-specific MagicBlock VRF request/callback evidence.

Do not fabricate wallet approvals, scores, transaction signatures, VRF callbacks, or Explorer screens. If the full two-wallet match takes longer than one minute, record the continuous session first and make a clearly edited highlight cut.

## Technical architecture

- Frontend and API: JavaScript application on Vercel; latest production redeployment is pending.
- Persistence and matchmaking: MongoDB.
- Chain: Solana Devnet.
- Escrow and payouts: SOL transfers verified against the configured escrow wallet.
- Match authorization: Ed25519 wallet signatures for sensitive match actions.
- Game integrity: deterministic score replay for Drift Boss, Earth Defenders, Karate Kiddo, and Neon Waves; server-authoritative moves for Versus 2048.
- Randomness: Anchor program using MagicBlock's VRF request/callback flow.

## Verification status

The MagicBlock Anchor program is deployed on Devnet at `8NiK49XqvjobsKHyuUSA682W9ynJNNSKXshd3Spf7Jpb`. The deployment transaction and a project-specific VRF request transaction are linked above. The automated two-wallet test created a random match, confirmed both deposits, observed `seedSource=vrf`, submitted both scores, and verified a completed payout. Its payout transaction is also linked above.

The random-match funding path is idempotent for repeated callbacks carrying the same confirmed deposit signature, and the browser deduplicates simultaneous stake-approval attempts for the same duel. The integration test suite and a real Devnet two-wallet VRF/payout smoke test are in GitHub Actions.

**Production deployment caveat:** `DUEL_PROGRAM_ID` has been added to Vercel Production, and the generated Anchor IDL is committed to the repository. However, Vercel rejected the production redeploy with HTTP 402 (`api-deployments-free-per-day`, retry after 24 hours). The current production deployment therefore has not yet been verified against the new IDL/program. The repository includes a Vercel CLI fallback workflow, but it needs a GitHub Actions secret named `VERCEL_TOKEN`; that secret is not currently configured.

The gameplay simulation itself is backend-validated; it has not been migrated to an Ephemeral Rollup. Do not describe the game simulation as running inside an Ephemeral Rollup.
