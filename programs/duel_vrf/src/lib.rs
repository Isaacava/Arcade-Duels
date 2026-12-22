use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::{vrf, vrf_callback},
    vrf::{
        self,
        consts::program_identity_pubkey,
        instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
        types::SerializableAccountMeta,
    },
};

declare_id!("8NiK49XqvjobsKHyuUSA682W9ynJNNSKXshd3Spf7Jpb"); // generated and synchronized by the sBPFv3 deployment workflow
const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

#[program]
pub mod duel_vrf {
    use super::*;

    /// Creates the per-match account (id = match code parsed as hex u32).
    pub fn init_duel(ctx: Context<InitDuelCtx>, id: u32) -> Result<()> {
        ctx.accounts.duel.id = id;
        Ok(())
    }

    /// Asks the MagicBlock VRF oracle for randomness; result arrives in callback_seed.
    pub fn request_seed(ctx: Context<RequestSeedCtx>, id: u32) -> Result<()> {
        let mut caller_seed = [0u8; 32];
        caller_seed[..4].copy_from_slice(&id.to_le_bytes());
        let params = RequestRandomnessParams {
            payer: ctx.accounts.payer.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: ID,
            callback_discriminator: instruction::CallbackSeed::DISCRIMINATOR.to_vec(),
            caller_seed,
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: ctx.accounts.duel.key(),
                is_signer: false,
                is_writable: true,
            }]),
            callback_args: None,
            ..Default::default()
        };
        let ix = create_request_randomness_ix_const(params, PROGRAM_IDENTITY);
        ctx.accounts.invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
        Ok(())
    }

    /// Called only by the VRF program (checked by #[vrf_callback]); stores the verified seed.
    pub fn callback_seed(ctx: Context<CallbackSeedCtx>, randomness: [u8; 32]) -> Result<()> {
        let d = &mut ctx.accounts.duel;
        require!(!d.fulfilled, DuelErr::AlreadySeeded);
        d.seed = u32::from_le_bytes(randomness[..4].try_into().unwrap()) & 0x7fff_ffff;
        d.fulfilled = true;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(id: u32)]
pub struct InitDuelCtx<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init_if_needed, payer = payer, space = 8 + 9, seeds = [b"duel", &id.to_le_bytes()], bump)]
    pub duel: Account<'info, Duel>,
    pub system_program: Program<'info, System>,
}

#[vrf]
#[derive(Accounts)]
#[instruction(id: u32)]
pub struct RequestSeedCtx<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [b"duel", &id.to_le_bytes()], bump)]
    pub duel: Account<'info, Duel>,
    /// CHECK: VRF oracle queue (base-layer devnet/mainnet queue)
    #[account(mut, constraint = oracle_queue.key() == vrf::consts::DEFAULT_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct CallbackSeedCtx<'info> {
    #[account(mut)]
    pub duel: Account<'info, Duel>,
}

#[account]
pub struct Duel {
    pub id: u32,
    pub seed: u32,
    pub fulfilled: bool,
}

#[error_code]
pub enum DuelErr {
    #[msg("seed already set")]
    AlreadySeeded,
}
