## What does this change?

<!-- One or two sentences. Link the issue: "Closes #123" -->

## How did you test it?

<!-- Commands you ran, screenshots or a screen recording for UI changes, and device/simulator if SDK -->

## Checklist

- [ ] `npm run build && npm run typecheck && npm test` pass locally
- [ ] Commits are signed off (`git commit -s`) for the [DCO](../CONTRIBUTING.md#sign-your-commits-dco)
- [ ] Added a changeset (`npx changeset`) if a published `@kopees/*` package changed
- [ ] Tests added or updated
- [ ] Docs updated if behavior or setup changed

**If this changes the flow schema or adds/changes a block** ([parity](../CONTRIBUTING.md#making-a-full-stack-change)):

- [ ] `core` field has a safe default, with a test that parses old JSON without it
- [ ] Rendered in the SDK (`OnboardingFlow.tsx`)
- [ ] Mirrored in Studio `PhonePreview.tsx` and editable in `Inspector.tsx`
- [ ] Creatable via MCP (`catalog.ts`)
- [ ] Drawn by the iOS, Android and Flutter SDKs (`npm run native-data` first)

**If this changes stored data or a public API route:**

- [ ] Old data or old SDKs still work, and the PR has the `needs-migration` label if relevant
