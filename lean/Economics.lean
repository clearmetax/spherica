-- Reserve accounting over the integers. Checked with Lean 4.37.1, no external libraries.

/-- Burning shares never lowers reserves per share, stated without division. -/
theorem burn_cross_product (R S B : Int) (hR : 0 ≤ R) (hB : 0 ≤ B) :
    R * S ≥ R * (S - B) := by
  have h := Int.mul_nonneg hR hB
  rw [Int.mul_sub]
  omega

/-- The exact condition the app evaluates in `economics()`. -/
theorem nav_condition (R S Y L B : Int) :
    (R + Y - L) * S ≥ R * (S - B) ↔ S * (Y - L) + R * B ≥ 0 := by
  have e : (R + Y - L) * S = R * S + S * (Y - L) := by
    rw [Int.add_sub_assoc, Int.add_mul, Int.mul_comm (Y - L) S]
  rw [e, Int.mul_sub R S B]
  constructor <;> intro h <;> omega

#print axioms burn_cross_product
#print axioms nav_condition
