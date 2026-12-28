-- Abstract transition model only; does not establish Rust or SVM correspondence.
structure AgentState where
  seq : Nat
  paused : Bool
  deriving DecidableEq

def appendEvidence (s : AgentState) (expected : Nat) (authorized : Bool) : Option AgentState :=
  if authorized && (!s.paused) && (expected == s.seq) then
    some { s with seq := s.seq + 1 }
  else none

theorem rejectsUnauthorized (s : AgentState) (n : Nat) :
    appendEvidence s n false = none := by
  simp [appendEvidence]

theorem rejectsPaused (s : AgentState) (n : Nat) (a : Bool) (h : s.paused = true) :
    appendEvidence s n a = none := by
  simp [appendEvidence, h]

theorem acceptsCurrent (s : AgentState) (h : s.paused = false) :
    appendEvidence s s.seq true = some { s with seq := s.seq + 1 } := by
  simp [appendEvidence, h]

#print axioms rejectsUnauthorized
#print axioms rejectsPaused
#print axioms acceptsCurrent
