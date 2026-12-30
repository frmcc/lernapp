// Shared UI timing: the grace period of every two-press armed confirm.

// IS-17: one grace-period for every two-step "armed" confirm (delete, module
// delete, snooze pills, semester danger-zone) so they all disarm on the same
// rhythm instead of a 4s/5s mix — and there is a single source of truth.
export const ARM_CONFIRM_MS = 5000;
