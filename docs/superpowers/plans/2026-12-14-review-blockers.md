# Review Blockers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the review's auth, recovery, deletion, pagination, expiry, and coverage blockers without deploying or changing Dashboard configuration.

**Architecture:** Bind each admin session to a non-reversible digest of the current configured password; repair component token propagation and browser storage fallbacks; make join retries idempotent by client-supplied opaque registration request ID. Use bounded paginated admin/event queries and bounded asynchronous cleanup for deletions.

**Tech Stack:** Convex 1.51, React 19, Vitest/convex-test, Playwright local mock.

**Spec:** User's review-blocker request in the current conversation.

## Global Constraints
- No production connections, deployment, or Dashboard mutation.
- Do not print or add the previous credential to output/build files.
- Preserve existing worktree changes and untracked `screenshots/`.
- Query authorization must not rely on `Date.now()`; expiration state must invalidate reactively.
- Keep all database reads bounded or paginated; cleanup batches must fit Convex limits.

## Review Focus
- Password changes/removal invalidate existing sessions before a new login; test password rotation and unset env.
- Re-login mounts dashboard descendants with fresh token; test through React/browser.
- Storage denial and retry after successful join keep access recoverable; test storage fallbacks and terminal invite states.
- Event deletion rejects stale/incorrect confirmation and cleans all related rows beyond one batch; test both.
- Query expiry changes become observable without client-controlled clocks; test expiry scheduling/materialized state.

---

### Task 1: Admin auth, expiry, deletion, pagination

**Files:** `convex/convex.config.ts`, generated Convex types if generation is available, `convex/admin.ts`, `convex/events.ts`, `convex/schema.ts`, `convex/admin.test.ts`, `convex/events.test.ts`, `src/AdminScenes.tsx`.

- [ ] Add failing tests for password rotation/removal, independent sessions, deletion confirmation/current name, >200 exclusions cleanup, and paginated event results.
- [ ] Run focused tests and verify they fail for the reported causes.
- [ ] Add typed optional `ADMIN_PASSWORD` env declaration; derive a SHA-256 digest and validate session binding on each admin operation; preserve simultaneous sessions when password is unchanged.
- [ ] Replace time-dependent query auth/participant expiration with stored validity state driven by scheduled mutations and/or bounded client query argument time with a short refresh interval, without trusting it as authorization.
- [ ] Require server-side confirmation name and return false for stale/incorrect confirmation.
- [ ] Paginate events and use bounded cleanup continuations for all dependent tables; remove exclusion caps and make exclusion reads/draw validation consistent with the accepted maximum.
- [ ] Run focused Convex tests and TypeScript build.

### Task 2: AdminGate and participant recovery

**Files:** `src/App.tsx`, `src/AdminScenes.tsx`, `src/api.ts`, `convex/events.ts`, `convex/schema.ts`, `tests/app.test.tsx`, `convex/events.test.ts`, `e2e/registration.spec.ts`, `dev/mockConvex.tsx`.

- [ ] Add failing UI/storage tests for fresh token after re-login, unavailable localStorage, and pending registration on a full/closed invite.
- [ ] Add in-memory plus sessionStorage fallback for participant/pending credentials and safe cleanup.
- [ ] Add opaque idempotency key to join request; persist it before request and return only the same caller-held registration result for that request.
- [ ] Recover pending joins before rendering closed/full invitation state.
- [ ] Pass fresh admin token through parent state after login; add component/browser regression.
- [ ] Add local E2E for cross-device personal-code recovery and admin list/delete if mock supports it.

### Task 3: User-facing labels and completed-game access

**Files:** `src/AccessScenes.tsx`, `src/App.tsx`, `src/ParticipantScenes.tsx`, associated component tests.

- [ ] Add tests for corrected recovery terminology and personal-code access in completed game.
- [ ] Implement labels and expose personal code in `Complete`.

### Task 4: Final verification

**Files:** no product changes unless verification exposes a defect.

- [ ] Run full lint, unit/integration tests, build, and local-only E2E.
- [ ] Scan build output for the historical credential using an in-memory comparison; print only pass/fail.
- [ ] Run `git diff --check` and report exact changed files and Dashboard/setup requirements.
