//! Spherica Vault: a share token backed by one other token.
//!
//! Deposit the token, get shares. Redeem shares, get the token. Fees stay in the vault, so they
//! raise what every remaining share is worth. Anyone can add income by sending tokens to the
//! reserve, or raise the value of other shares by burning their own.
//!
//! Nobody runs it. There is no admin key, no pause, no fee change and no way to take the reserve
//! except by redeeming shares. There is exactly one vault for each token and pair of fees.
//! Only the original Token program is accepted: Token-2022 rules could take or freeze the reserve.
use solana_program::{
    account_info::AccountInfo,
    entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction},
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey,
    pubkey::Pubkey,
    rent::Rent,
    system_instruction, system_program,
    sysvar::Sysvar,
};
solana_program::entrypoint!(process);

pub const TOKEN: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const MAGIC: &[u8; 8] = b"SPHVLT01";
/// magic 8, underlying 32, shares 32, reserve 32, entry fee 2, exit fee 2, bump 1
pub const SIZE: usize = 109;
pub const MAX_FEE: u16 = 1000;
/// A share is worth 1/1000 of a token at the start. These phantom shares also make it pointless
/// to be first in and inflate the price against the next person.
pub const PHANTOM_SHARES: u128 = 1000;

/// The result is worse than the minimum the caller set.
pub const TOO_LITTLE: u32 = 1;
/// Too small to be worth one unit after rounding.
pub const TOO_SMALL: u32 = 2;
/// Fee above the limit of 10%.
pub const FEE_TOO_HIGH: u32 = 3;
/// Token accounts that this vault does not own.
pub const WRONG_ACCOUNT: u32 = 4;

fn custom(code: u32) -> ProgramError {
    ProgramError::Custom(code)
}
fn math() -> ProgramError {
    ProgramError::ArithmeticOverflow
}

/// Rounded up, so rounding always favours the vault.
pub fn fee(amount: u128, bps: u16) -> u128 {
    (amount * bps as u128).div_ceil(10_000)
}
/// Shares for a deposit, rounded down.
pub fn shares_for(amount: u64, reserve: u64, supply: u64, entry: u16) -> Option<u64> {
    let net = amount as u128 - fee(amount as u128, entry);
    let n = net.checked_mul(supply as u128 + PHANTOM_SHARES)? / (reserve as u128 + 1);
    u64::try_from(n).ok()
}
/// Tokens for a redemption, rounded down.
pub fn tokens_for(shares: u64, reserve: u64, supply: u64, exit: u16) -> Option<u64> {
    let gross = (shares as u128).checked_mul(reserve as u128 + 1)? / (supply as u128 + PHANTOM_SHARES);
    u64::try_from(gross - fee(gross, exit)).ok()
}

pub fn process(id: &Pubkey, a: &[AccountInfo], input: &[u8]) -> ProgramResult {
    let bad = ProgramError::InvalidInstructionData;
    let (op, d) = input.split_first().ok_or(bad.clone())?;
    match (op, d.len(), a.len()) {
        (0, 4, 7) => initialize(id, a, u16::from_le_bytes([d[0], d[1]]), u16::from_le_bytes([d[2], d[3]])),
        (1 | 2, 16, 7) => {
            let n = u64::from_le_bytes(d[..8].try_into().unwrap());
            let least = u64::from_le_bytes(d[8..].try_into().unwrap());
            exchange(id, a, *op == 1, n, least)
        }
        _ => Err(bad),
    }
}

/// payer (signer, writable), vault (w), shares mint (w), reserve (w), underlying mint, Token, System
fn initialize(id: &Pubkey, a: &[AccountInfo], entry: u16, exit: u16) -> ProgramResult {
    let (payer, vault, shares, reserve, mint, token, system) = (&a[0], &a[1], &a[2], &a[3], &a[4], &a[5], &a[6]);
    if entry > MAX_FEE || exit > MAX_FEE {
        return Err(custom(FEE_TOO_HIGH));
    }
    if token.key != &TOKEN || !system_program::check_id(system.key) {
        return Err(ProgramError::IncorrectProgramId);
    }
    let decimals = {
        let m = mint.try_borrow_data()?;
        if mint.owner != &TOKEN || m.len() != 82 || m[45] != 1 || m[44] > 15 {
            return Err(custom(WRONG_ACCOUNT));
        }
        m[44] + 3
    };
    let (e, x) = (entry.to_le_bytes(), exit.to_le_bytes());
    let (vk, vb) = Pubkey::find_program_address(&[b"vault", mint.key.as_ref(), &e, &x], id);
    let (sk, sb) = Pubkey::find_program_address(&[b"shares", vk.as_ref()], id);
    let (rk, rb) = Pubkey::find_program_address(&[b"reserve", vk.as_ref()], id);
    if (vault.key, shares.key, reserve.key) != (&vk, &sk, &rk) {
        return Err(ProgramError::InvalidSeeds);
    }
    create(payer, vault, system, SIZE, id, &[b"vault", mint.key.as_ref(), &e, &x, &[vb]])?;
    create(payer, shares, system, 82, &TOKEN, &[b"shares", vk.as_ref(), &[sb]])?;
    create(payer, reserve, system, 165, &TOKEN, &[b"reserve", vk.as_ref(), &[rb]])?;
    // InitializeMint2 with no freeze authority, then InitializeAccount3.
    let mut data = vec![20, decimals];
    data.extend_from_slice(vk.as_ref());
    data.push(0);
    invoke(&Instruction::new_with_bytes(TOKEN, &data, vec![AccountMeta::new(sk, false)]), &[shares.clone()])?;
    let mut data = vec![18];
    data.extend_from_slice(vk.as_ref());
    let metas = vec![AccountMeta::new(rk, false), AccountMeta::new_readonly(*mint.key, false)];
    invoke(&Instruction::new_with_bytes(TOKEN, &data, metas), &[reserve.clone(), mint.clone()])?;
    let mut s = vault.try_borrow_mut_data()?;
    s[..8].copy_from_slice(MAGIC);
    s[8..40].copy_from_slice(mint.key.as_ref());
    s[40..72].copy_from_slice(sk.as_ref());
    s[72..104].copy_from_slice(rk.as_ref());
    s[104..106].copy_from_slice(&e);
    s[106..108].copy_from_slice(&x);
    s[108] = vb;
    Ok(())
}

/// Also works if someone sent lamports to the address first.
fn create<'a>(payer: &AccountInfo<'a>, at: &AccountInfo<'a>, system: &AccountInfo<'a>, size: usize, owner: &Pubkey, seeds: &[&[u8]]) -> ProgramResult {
    if !system_program::check_id(at.owner) || at.data_len() != 0 {
        return Err(ProgramError::AccountAlreadyInitialized);
    }
    let short = Rent::get()?.minimum_balance(size).saturating_sub(at.lamports());
    if short > 0 {
        invoke(&system_instruction::transfer(payer.key, at.key, short), &[payer.clone(), at.clone(), system.clone()])?;
    }
    let infos = [at.clone(), system.clone()];
    invoke_signed(&system_instruction::allocate(at.key, size as u64), &infos, &[seeds])?;
    invoke_signed(&system_instruction::assign(at.key, owner), &infos, &[seeds])
}

/// owner (signer), owner's tokens (w), owner's shares (w), vault, shares mint (w), reserve (w), Token
fn exchange(id: &Pubkey, a: &[AccountInfo], deposit: bool, n: u64, least: u64) -> ProgramResult {
    let (owner, tokens, held, vault, shares, reserve, token) = (&a[0], &a[1], &a[2], &a[3], &a[4], &a[5], &a[6]);
    if !owner.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if token.key != &TOKEN || vault.owner != id {
        return Err(ProgramError::IncorrectProgramId);
    }
    let s: [u8; SIZE] = vault.try_borrow_data()?.as_ref().try_into().map_err(|_| ProgramError::InvalidAccountData)?;
    if &s[..8] != MAGIC {
        return Err(ProgramError::InvalidAccountData);
    }
    if shares.key.as_ref() != &s[40..72] || reserve.key.as_ref() != &s[72..104] || tokens.key == reserve.key {
        return Err(custom(WRONG_ACCOUNT));
    }
    let read = |i: &AccountInfo, at: usize| -> Result<u64, ProgramError> {
        Ok(u64::from_le_bytes(i.try_borrow_data()?.get(at..at + 8).ok_or(ProgramError::InvalidAccountData)?.try_into().unwrap()))
    };
    let (backing, supply) = (read(reserve, 64)?, read(shares, 36)?);
    let (entry, exit) = (u16::from_le_bytes([s[104], s[105]]), u16::from_le_bytes([s[106], s[107]]));
    let out = if deposit { shares_for(n, backing, supply, entry) } else { tokens_for(n, backing, supply, exit) }.ok_or(math())?;
    if out == 0 {
        return Err(custom(TOO_SMALL));
    }
    if out < least {
        return Err(custom(TOO_LITTLE));
    }
    // Token instruction with three accounts: 3 transfer, 7 mint, 8 burn.
    let run = |tag: u8, amount: u64, x: &AccountInfo<'_>, y: &AccountInfo<'_>, authority: &AccountInfo<'_>| -> (Instruction, bool) {
        let mut data = vec![tag];
        data.extend_from_slice(&amount.to_le_bytes());
        let metas = vec![AccountMeta::new(*x.key, false), AccountMeta::new(*y.key, false), AccountMeta::new_readonly(*authority.key, true)];
        (Instruction::new_with_bytes(TOKEN, &data, metas), authority.key == vault.key)
    };
    let seeds: &[&[u8]] = &[b"vault", &s[8..40], &s[104..106], &s[106..108], &s[108..109]];
    let steps = if deposit { [(3, n, tokens, reserve, owner), (7, out, shares, held, vault)] } else { [(8, n, held, shares, owner), (3, out, reserve, tokens, vault)] };
    for (tag, amount, x, y, authority) in steps {
        let (ix, signed) = run(tag, amount, x, y, authority);
        let infos = [x.clone(), y.clone(), authority.clone()];
        if signed { invoke_signed(&ix, &infos, &[seeds])? } else { invoke(&ix, &infos)? }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Backing per share never falls, and a round trip never profits, over many random states.
    #[test]
    fn value_never_leaks() {
        let mut r: u64 = 7;
        let mut next = |max: u64| { r ^= r << 13; r ^= r >> 7; r ^= r << 17; r % max.max(1) };
        for _ in 0..300_000 {
            let bits = next(40); let reserve = next(1 << bits.max(1)); let supply = next(reserve.saturating_mul(1000).max(1));
            let (entry, exit) = (next(1001) as u16, next(1001) as u16); let amount = 1 + next(1 << 40);
            let s = shares_for(amount, reserve, supply, entry).unwrap();
            let (r2, s2) = (reserve + amount, supply + s);
            let up = |r0: u64, s0: u64, r1: u64, s1: u64| (r1 as u128 + 1) * (s0 as u128 + PHANTOM_SHARES) >= (r0 as u128 + 1) * (s1 as u128 + PHANTOM_SHARES);
            assert!(up(reserve, supply, r2, s2));
            let back = tokens_for(s, r2, s2, exit).unwrap(); assert!(back <= amount && back <= r2);
            assert!(up(r2, s2, r2 - back, s2 - s));
        }
    }
}
