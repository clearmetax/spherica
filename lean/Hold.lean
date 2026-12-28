/-!
# Hold: what an accepted hold tells you

A model of `programs/hold`, checked by Lean with no external libraries. It is a model of the
logic, not of the compiled program; `chain-tests/` checks the compiled program against the client.
The one assumption is that the hash does not collide on the evidence being compared.
-/
namespace Spherica.Hold

/-- What the guard re-reads. `header` stands for the 45-byte code header or the token rules. -/
structure Item where
  kind : Nat
  address : Nat
  owner : Nat
  header : List Nat
  deriving DecidableEq, Repr

structure Guard (Digest : Type) where
  deadline : Nat
  sealed : Digest

/-- The on-chain check: before the deadline, and the seal recomputed now equals the seal approved. -/
def accepts {D : Type} [DecidableEq D] (hash : List Item → D) (g : Guard D) (slot : Nat) (now : List Item) : Bool :=
  decide (slot ≤ g.deadline) && decide (hash now = g.sealed)

/-- Accepted means every item is exactly what was approved. -/
theorem accepted_means_unchanged {D : Type} [DecidableEq D] (hash : List Item → D)
    (noCollision : ∀ a b, hash a = hash b → a = b) (approved now : List Item) (deadline slot : Nat)
    (h : accepts hash ⟨deadline, hash approved⟩ slot now = true) : now = approved := by
  simp [accepts] at h
  exact noCollision _ _ h.2

/-- A guard is refused after its deadline, whatever the chain looks like. -/
theorem refused_after_deadline {D : Type} [DecidableEq D] (hash : List Item → D) (g : Guard D)
    (slot : Nat) (now : List Item) (late : g.deadline < slot) : accepts hash g slot now = false := by
  simp [accepts, Nat.not_le.mpr late]

/-- Any change to any item is refused. -/
theorem refused_if_moved {D : Type} [DecidableEq D] (hash : List Item → D)
    (noCollision : ∀ a b, hash a = hash b → a = b) (approved now : List Item) (deadline slot : Nat)
    (moved : now ≠ approved) : accepts hash ⟨deadline, hash approved⟩ slot now = false := by
  cases h : accepts hash ⟨deadline, hash approved⟩ slot now with
  | false => rfl
  | true => exact absurd (accepted_means_unchanged hash noCollision _ _ _ _ h) moved

/-- It does not cry wolf: unchanged and on time is accepted. -/
theorem accepted_if_unchanged {D : Type} [DecidableEq D] (hash : List Item → D)
    (approved : List Item) (deadline slot : Nat) (onTime : slot ≤ deadline) :
    accepts hash ⟨deadline, hash approved⟩ slot approved = true := by
  simp [accepts, onTime]

/-- Program code as the loader keeps it: replacing code always stamps a later slot. -/
structure Code where
  slot : Nat
  bytes : List Nat

inductive Step : Code → Code → Prop
  | upgrade (c : Code) (s : Nat) (b : List Nat) (later : c.slot < s) : Step c ⟨s, b⟩

inductive Reaches : Code → Code → Prop
  | refl (c : Code) : Reaches c c
  | step {a b c : Code} : Reaches a b → Step b c → Reaches a c

theorem slot_grows {a b : Code} (h : Reaches a b) : a.slot ≤ b.slot := by
  induction h with
  | refl => exact Nat.le_refl _
  | step _ s ih => cases s with
    | upgrade _ _ later => exact Nat.le_of_lt (Nat.lt_of_le_of_lt ih later)

/-- Why 45 bytes are enough: same slot stamp, same code. -/
theorem same_slot_same_code {a b : Code} (h : Reaches a b) (same : a.slot = b.slot) : a.bytes = b.bytes := by
  cases h with
  | refl => rfl
  | step r s => cases s with
    | upgrade _ _ later =>
      have := slot_grows r
      simp at same
      omega

end Spherica.Hold

#print axioms Spherica.Hold.accepted_means_unchanged
#print axioms Spherica.Hold.refused_after_deadline
#print axioms Spherica.Hold.refused_if_moved
#print axioms Spherica.Hold.accepted_if_unchanged
#print axioms Spherica.Hold.same_slot_same_code
