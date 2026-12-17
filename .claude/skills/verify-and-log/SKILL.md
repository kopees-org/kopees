---
name: verify-and-log
description: Use at the end of any feature, fix or iteration in this repo, before saying the work is done. It runs build, typecheck and tests, does a self-review, and records the iteration in progress.md and the deliverables checklist.
---

# Verify and log an iteration

1. `npm run build` must compile every workspace.
2. `npm run typecheck`.
3. `npm test` must pass. Report the pass count, and show the failing output if anything fails.
4. If `examples/expo-demo` or the SDK changed: in `examples/expo-demo`, run `npx tsc --noEmit` and `npx expo export --platform ios --output-dir /tmp/kopees-export`.
5. Self-review the diff against the invariants in `CLAUDE.md`:
   - parity;
   - Zod defaults;
   - `block.id` addressing;
   - the SDK never blocks;
   - accessibility rules in `docs/STUDIO_SKILLS.md`.

   List the issues you find, fix them, and re-run steps 1 to 3.
6. Add an `### Iteration N: <title>` section to `progress.md`. Cover what changed, the self-review findings and fixes, and the verification commands and their results.
7. Tick or add the matching items in `docs/DELIVERABLES_AND_ACCEPTANCE.md`. Add a new `## Deliverable N` section for new scope.
