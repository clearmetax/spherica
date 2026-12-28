use solana_program::{account_info::{next_account_info, AccountInfo}, entrypoint, entrypoint::ProgramResult, program::invoke_signed, program_error::ProgramError, pubkey::Pubkey, system_instruction, system_program, sysvar::{rent::Rent, Sysvar}, hash::hashv};
entrypoint!(process_instruction);
const SIZE: usize = 145;
const MAGIC: &[u8;8] = b"SPHAGT01";
fn bad()->ProgramError { ProgramError::InvalidInstructionData }
fn read_u64(b:&[u8])->u64 {u64::from_le_bytes(b.try_into().unwrap())}
// State: magic[8], authority[32], id[32], genome[32], root[32], sequence[8], paused[1].
// Initial root is zero. Each accepted event commits to its kind, prior root and sequence.
pub fn process_instruction(program_id:&Pubkey, accounts:&[AccountInfo], input:&[u8])->ProgramResult {
 let (&op, payload)=input.split_first().ok_or_else(bad)?;
 let mut iter=accounts.iter(); let authority=next_account_info(&mut iter)?; let agent=next_account_info(&mut iter)?;
 if !authority.is_signer || !agent.is_writable || authority.key==agent.key {return Err(ProgramError::MissingRequiredSignature)}
 if op==0 {
  if payload.len()!=64 || accounts.len()!=3 || !authority.is_writable {return Err(bad())}
  let system=next_account_info(&mut iter)?; if system.key!=&system_program::id() || !system.executable {return Err(ProgramError::IncorrectProgramId)}
  let (pda,bump)=Pubkey::find_program_address(&[b"agent",authority.key.as_ref(),&payload[..32]],program_id);
  if agent.key!=&pda || agent.owner!=&system_program::id() || agent.data_len()!=0 {return Err(ProgramError::InvalidAccountData)}
  let rent=Rent::get()?.minimum_balance(SIZE);
  // Handle unsolicited prefunding without letting it prevent initialization.
  let seeds:&[&[u8]]=&[b"agent",authority.key.as_ref(),&payload[..32],&[bump]];
  if agent.lamports()==0 {invoke_signed(&system_instruction::create_account(authority.key,agent.key,rent,SIZE as u64,program_id), &[authority.clone(),agent.clone(),system.clone()], &[seeds])?;}
  else {
   let shortfall=rent.saturating_sub(agent.lamports());
   if shortfall>0 {solana_program::program::invoke(&system_instruction::transfer(authority.key,agent.key,shortfall), &[authority.clone(),agent.clone(),system.clone()])?;}
   invoke_signed(&system_instruction::allocate(agent.key,SIZE as u64), &[agent.clone(),system.clone()], &[seeds])?;
   invoke_signed(&system_instruction::assign(agent.key,program_id), &[agent.clone(),system.clone()], &[seeds])?;
  }
  let mut d=agent.try_borrow_mut_data()?;d.fill(0);d[..8].copy_from_slice(MAGIC);d[8..40].copy_from_slice(authority.key.as_ref());d[40..104].copy_from_slice(payload);return Ok(())
 }
 if accounts.len()!=2 || agent.owner!=program_id {return Err(ProgramError::IncorrectProgramId)}
 let mut d=agent.try_borrow_mut_data()?;
 if d.len()!=SIZE || &d[..8]!=MAGIC || &d[8..40]!=authority.key.as_ref() || d[144]>1 {return Err(ProgramError::InvalidAccountData)}
 let (pda,_)=Pubkey::find_program_address(&[b"agent",authority.key.as_ref(),&d[40..72]],program_id);if agent.key!=&pda{return Err(ProgramError::InvalidSeeds)}
 if payload.len()!=72 || !matches!(op,1..=4) {return Err(bad())}
 let seq=read_u64(&d[136..144]);if read_u64(&payload[..8])!=seq || &payload[8..40]!=&d[104..136] {return Err(bad())}
 // 1 evidence; 2 pause; 3 resume; 4 genome evolution. No spending or arbitrary CPI.
 if (op==1 || op==4 || op==2) && d[144]!=0 || op==3 && d[144]!=1 {return Err(bad())}
 if (op==2 || op==3) && payload[40..].iter().any(|&x|x!=0) {return Err(bad())}
 if (op==1 || op==4) && payload[40..].iter().all(|&x|x==0) {return Err(bad())}
 let next=seq.checked_add(1).ok_or(ProgramError::ArithmeticOverflow)?;
 let root=hashv(&[b"SPH-TRANSITION-V1",program_id.as_ref(),agent.key.as_ref(),&[op],payload]).to_bytes();
 if op==2 {d[144]=1} else if op==3 {d[144]=0} else if op==4 {d[72..104].copy_from_slice(&payload[40..72])}
 d[104..136].copy_from_slice(&root);d[136..144].copy_from_slice(&next.to_le_bytes()); Ok(())
}
