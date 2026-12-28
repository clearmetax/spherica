//! Spherica Hold: a transaction carries the evidence it was approved under.
//!
//! One read-only instruction. It re-reads the code headers and token rules that
//! were read when the transaction was checked, hashes them, and fails the whole
//! transaction if any of them moved or if the deadline slot has passed.
//!
//! It holds no state, no funds and no authority. It makes no CPI.
//!
//! Data:     version u8 = 1 | deadline slot u64 LE | seal [32] | kind u8 * n
//! Accounts: n read-only accounts, in the same order as the kind bytes.
//! seal = sha256("SPH-HOLD-V1" || n u8 || leaf_1 || .. || leaf_n)
//! leaf = sha256(kind || address || owner || projection(kind, data))
use pinocchio::{
    entrypoint, error::ProgramError, sysvars::{clock::Clock, Sysvar}, AccountView, Address,
    ProgramResult,
};
use solana_sha256_hasher::hashv;

pub const DOMAIN: &[u8] = b"SPH-HOLD-V1";
pub const MAX: usize = 48;
const HEAD: usize = 41;

/// Deadline slot has passed.
pub const EXPIRED: u32 = 1;
/// Something the evidence depended on is not what it was.
pub const MOVED: u32 = 2;
/// An account is not the kind the instruction says it is.
pub const WRONG_KIND: u32 = 3;

const LOADER_V3: Address = Address::from_str_const("BPFLoaderUpgradeab1e11111111111111111111111");
const TOKEN: Address = Address::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022: Address = Address::from_str_const("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

entrypoint!(process, 64);

fn wrong() -> ProgramError {
    ProgramError::Custom(WRONG_KIND)
}

pub fn process(_id: &Address, accounts: &mut [AccountView], input: &[u8]) -> ProgramResult {
    let n = accounts.len();
    if n > MAX || input.len() != HEAD + n || input[0] != 1 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let deadline = u64::from_le_bytes(input[1..9].try_into().unwrap());
    if Clock::get()?.slot > deadline {
        return Err(ProgramError::Custom(EXPIRED));
    }
    let mut leaves = [[0u8; 32]; MAX];
    for (i, account) in accounts.iter().enumerate() {
        let data = account.try_borrow()?;
        leaves[i] = leaf(input[HEAD + i], account.address(), &account.owner(), &data)?;
    }
    let seal = hashv(&[DOMAIN, &[n as u8], leaves[..n].as_flattened()]);
    if seal.as_ref() != &input[9..41] {
        return Err(ProgramError::Custom(MOVED));
    }
    Ok(())
}

pub fn leaf(kind: u8, key: &Address, owner: &Address, d: &[u8]) -> Result<[u8; 32], ProgramError> {
    let k = [kind];
    let (key, own) = (key.as_ref(), owner.as_ref());
    match kind {
        // Program code. The loader stamps the slot on every deploy and upgrade, so an
        // unchanged 45-byte header means unchanged code. The code itself is not hashed.
        1 => {
            if owner != &LOADER_V3 || d.len() < 45 || d[..4] != [3, 0, 0, 0] {
                return Err(wrong());
            }
            Ok(hashv(&[&k, key, own, &d[..45]]).to_bytes())
        }
        // Token rules: authorities, decimals and transfer-relevant extensions. Supply is left out.
        2 => {
            let t22 = owner == &TOKEN_2022;
            if !(owner == &TOKEN || t22) || d.len() < 82 || d[45] != 1 {
                return Err(wrong());
            }
            let ext = if d.len() == 82 {
                [0; 32]
            } else if t22 && d.len() >= 166 && d.len() != 355 && d[165] == 1 {
                extensions(&d[166..])?
            } else {
                return Err(wrong());
            };
            Ok(hashv(&[&k, key, own, &d[..36], &d[44..82], &ext]).to_bytes())
        }
        _ => Err(wrong()),
    }
}

/// Rolling hash over Token-2022 extensions. Running totals are masked and descriptive
/// extensions are skipped. Unknown extensions are hashed whole, so the check fails closed.
fn extensions(mut d: &[u8]) -> Result<[u8; 32], ProgramError> {
    let mut h = [0u8; 32];
    while d.len() >= 4 {
        let (tag, len) = (u16::from_le_bytes([d[0], d[1]]), u16::from_le_bytes([d[2], d[3]]) as usize);
        if tag == 0 {
            break;
        }
        let v = d.get(4..4 + len).ok_or_else(wrong)?;
        match tag {
            1 if len == 108 => h = hashv(&[&h, &d[..4], &v[..64], &v[72..]]).to_bytes(),
            16 if len == 129 => h = hashv(&[&h, &d[..4], &v[..65]]).to_bytes(),
            18..=24 => {}
            _ => h = hashv(&[&h, &d[..4], v]).to_bytes(),
        }
        d = &d[4 + len..];
    }
    Ok(h)
}
