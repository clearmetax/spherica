/-!
# Vault: value per share never falls

A model of the arithmetic in `programs/vault`, over natural numbers, with no external libraries.
`R` is the reserve plus one and `S` is the share supply plus the phantom shares, as in the program.
"Value per share does not fall" is written without division: `R' * S ≥ R * S'`.
-/
namespace Spherica.Vault

/-- A deposit of `amount`, of which at most `amount` counts, mints the rounded-down share count. -/
theorem deposit_never_dilutes (R S amount net : Nat) (h : net ≤ amount) :
    (R + amount) * S ≥ R * (S + net * S / R) := by
  have a : R * (net * S / R) ≤ net * S := Nat.mul_div_le _ _
  have b : net * S ≤ amount * S := Nat.mul_le_mul_right S h
  rw [Nat.add_mul, Nat.mul_add]
  omega

/-- A redemption of `q` shares pays at most the rounded-down share of the reserve. -/
theorem redeem_never_dilutes (R S q paid : Nat) (h : paid ≤ q * R / S) :
    (R - paid) * S ≥ R * (S - q) := by
  have a : paid * S ≤ q * R := Nat.le_trans (Nat.mul_le_mul_right S h) (Nat.div_mul_le_self _ _)
  rw [Nat.sub_mul, Nat.mul_sub, Nat.mul_comm R q]
  omega

/-- Income sent to the reserve can only help. -/
theorem income_never_dilutes (R S g : Nat) : (R + g) * S ≥ R * S :=
  Nat.mul_le_mul_right S (Nat.le_add_right R g)

/-- Burning shares can only help those who keep theirs. -/
theorem burn_never_dilutes (R S b : Nat) : R * S ≥ R * (S - b) :=
  Nat.mul_le_mul_left R (Nat.sub_le S b)

end Spherica.Vault

#print axioms Spherica.Vault.deposit_never_dilutes
#print axioms Spherica.Vault.redeem_never_dilutes
#print axioms Spherica.Vault.income_never_dilutes
#print axioms Spherica.Vault.burn_never_dilutes
