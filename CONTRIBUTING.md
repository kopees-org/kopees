# Contributing to Kopees

Thanks for helping build Kopees! Every kind of contribution counts: bug reports, docs, new blocks, Studio polish, SDK fixes, MCP tools, and answering questions.

If this is your first open-source contribution, welcome. This guide assumes no prior experience. If anything here is unclear, that's a bug in this guide, so please open an issue.

- [Ways to contribute](#ways-to-contribute)
- [Set up your machine](#set-up-your-machine)
- [How the repo fits together](#how-the-repo-fits-together)
- [Making a change, step by step](#making-a-change-step-by-step)
- [Making a full-stack change](#making-a-full-stack-change)
- [Rules every change must follow](#rules-every-change-must-follow)
- [Changesets (release notes)](#changesets-release-notes)
- [Sign your commits (DCO)](#sign-your-commits-dco)
- [Big changes need a proposal first](#big-changes-need-a-proposal-first)
- [Getting your PR reviewed](#getting-your-pr-reviewed)

## Ways to contribute

- **Find something to work on:** look at issues labeled [`good first issue`](https://github.com/kopees-org/kopees/labels/good%20first%20issue) or [`help wanted`](https://github.com/kopees-org/kopees/labels/help%20wanted). Comment "I'd like to take this" so nobody duplicates your work.
- **Report a bug** with the Bug report issue template.
- **Ask a question or share an idea** in [GitHub Discussions](https://github.com/kopees-org/kopees/discussions).
- **Security problems** must never go in a public issue. See [SECURITY.md](SECURITY.md).

## Set up your machine

You need:
- [Node.js](https://nodejs.org) 22 or newer (`node -v` to check)
- git

```bash
# 1. Fork the repo on GitHub (the "Fork" button), then clone YOUR fork:
git clone https://github.com/<your-username>/kopees.git
cd kopees

# 2. Install everything (all packages and apps share one install)
npm install

# 3. Start the API and Studio together
npm run dev
```

Open http://localhost:5173. You'll see Studio with a demo flow already loaded. The API is at http://localhost:8787.

Locally you need **no accounts, keys or cloud services**. The API uses the public development key `dev_studio_key` and keeps data in memory.

Other useful commands, all run from the repo root:

| Command | What it does |
|---|---|
| `npm run dev` | API (port 8787) and Studio (port 5173) together |
| `npm run build` | Builds everything in dependency order: core → mcp → react-native → api → studio → site |
| `npm test` | Runs all tests (Vitest) |
| `npm run typecheck` | Type-checks every package |
| `npm run dev:expo` | Runs the SDK on your phone via Expo Go (see [examples/expo-demo](examples/expo-demo/README.md)) |

> **Tip:** After you edit `packages/core` or `packages/react-native`, run `npm run build`. The API, Studio, MCP and the Expo demo all read the built `dist/` folders.

## How the repo fits together

Kopees is a **monorepo**: every piece lives in this one repository. That means a single pull request can change the schema, the server and the apps together.

```text
packages/core           The flow schema (Zod) and engine. The contract everyone shares.   Apache-2.0
packages/react-native   The SDK that apps install. Renders flows natively.                Apache-2.0
packages/ios            The native iOS SDK (SwiftUI). Not an npm package.                  Apache-2.0
packages/android        The native Android SDK (Jetpack Compose). Not an npm package.       Apache-2.0
packages/flutter        The Flutter SDK (Dart). Not an npm package.                       Apache-2.0
packages/mcp            MCP server so AI agents can edit flows.                           Apache-2.0
apps/api                The server. Delivers flows, receives events, hosts /mcp.         AGPL-3.0
apps/studio             The visual editor (Vite + React).                                 AGPL-3.0
apps/site               The kopees.com website. Not needed for self-hosting.              AGPL-3.0
examples/expo-demo      A real Expo app that runs the SDK on a phone.                     Apache-2.0
examples/*-demo         The same for the iOS, Android and Flutter SDKs.                   Apache-2.0
```

For how data flows between them, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Making a change, step by step

```bash
# 1. Keep your fork's main up to date
git remote add upstream https://github.com/kopees-org/kopees.git   # once
git checkout main && git pull upstream main

# 2. Create a branch for your change
git checkout -b fix/quiz-option-spacing

# 3. Make your change, then check it
npm run build && npm run typecheck && npm test

# 4. Describe the change for the release notes (see "Changesets" below)
npx changeset

# 5. Commit with sign-off (-s), then push to your fork
git add -A
git commit -s -m "fix(sdk): correct spacing between quiz options"
git push origin fix/quiz-option-spacing
```

Then open GitHub. It will offer to **open a pull request** from your branch. Fill in the template, and CI will run the build and tests automatically.

**Commit messages** follow the `type(area): summary` style. Types are `feat`, `fix`, `docs`, `test`, `refactor` and `chore`. Areas are `core`, `sdk`, `studio`, `api`, `mcp`, `docs` and `ci`.

## Making a full-stack change

Many features touch several layers, for example a new block type such as a star rating. Contributors never need access to production: you build and test the whole stack on your machine, and the maintainers deploy after merge.

Work through the layers **in this order** in a single PR:

1. **Schema:** `packages/core/src/schema.ts`
   - Add the block or field with a safe default (`.default(...)` or `.optional()`), so flows saved before your change still load.
   - Add tests in `packages/core/src/engine.test.ts`, including one that parses old JSON *without* your field.
2. **API:** `apps/api/src`, only if the server needs to know about it (most block changes don't).
   - If you change the shape of stored data, see [Storage changes](#storage-changes).
   - Add or extend a test in `apps/api/src/app.test.ts`.
3. **SDK renderer:** `packages/react-native/src/OnboardingFlow.tsx`
   - Use only `react-native` primitives. Anything native (haptics, permissions, animation libraries) must come in through a prop, never a new dependency.
4. **Studio:**
   - `apps/studio/src/PhonePreview.tsx` must look the same as the SDK.
   - `Inspector.tsx` needs a control for every new field.
   - `AddElementModal.tsx` and `ElementIcons.tsx` handle new blocks.
5. **MCP:** `packages/mcp/src/catalog.ts`, so AI agents can create it too.
6. **Native SDKs:** `packages/ios`, `packages/android` and `packages/flutter` draw it too. Run `npm run build && npm run native-data` first: it updates their copy of the format and the shared test cases.
7. **Changeset and docs.**

The detailed checklist is in [.claude/skills/sdui-block-change/SKILL.md](.claude/skills/sdui-block-change/SKILL.md). We call this rule **parity**: a feature isn't done until every layer supports it.

### Storage changes

The API stores flows (Cloudflare KV and Durable Objects in production; memory locally, or SQLite with `DATABASE_PATH`). If your change alters the *shape* of stored data, the PR must include code that reads the old shape, and you must add the `needs-migration` label. Live data must keep working after deploy.

## Rules every change must follow

These protect the apps that already ship Kopees. CI and reviewers check them.

1. **Never break published flows.** New schema fields need defaults. Bumping `CURRENT_SCHEMA_VERSION` is a breaking change and needs a proposal.
2. **The SDK never blocks or crashes the host app.** Network calls time out, payloads are validated, and storage or analytics errors are swallowed.
3. **The SDK stays pure TypeScript,** with no native modules.
4. **Address blocks by `block.id`,** never by position (`blocks[0]`).
5. **Studio UI** follows [docs/STUDIO_SKILLS.md](docs/STUDIO_SKILLS.md): semantic buttons, `aria-label`s, and an undo snapshot for every edit.
6. **No secrets in code.** Use environment variables. See [.env.example](.env.example).
7. ESM everywhere. Relative imports end in `.js`, even in `.ts` files. TypeScript runs in strict mode.

## Changesets (release notes)

If your PR changes a published package (`@kopees/core`, `@kopees/react-native` or `@kopees/mcp`), run:

```bash
npx changeset
```

Pick the packages you changed and the bump type:
- **patch:** a bug fix.
- **minor:** a new feature.
- **major:** breaking. Discuss it first.

Then write one sentence for users. This creates a small file in `.changeset/` that you commit with your PR. When maintainers release, these files become the changelog and version bumps. Changes to only docs, Studio or the API don't need one. The iOS, Android and Flutter SDKs aren't npm packages: add a line to the `CHANGELOG.md` in their folder instead.

## Sign your commits (DCO)

We use the [Developer Certificate of Origin](https://developercertificate.org/). It's a simple statement that you wrote the code, or otherwise have the right to submit it. You agree by adding a sign-off line to each commit, which `git commit -s` does for you:

```text
Signed-off-by: Your Name <you@example.com>
```

Forgot? Run `git commit --amend -s` for the last commit, or `git rebase --signoff main` for all of them, then `git push --force-with-lease`.

> **Privacy tip:** your commit email becomes public. You can use GitHub's noreply address instead (GitHub → Settings → Emails).

## Big changes need a proposal first

Open a **Proposal** issue *before* writing code if your change:
- adds or changes an API endpoint,
- bumps the schema version or changes how flows are stored,
- touches authentication or security,
- adds a new dependency to the SDK, or
- is a large Studio redesign.

A maintainer will agree the design with you first, so you don't spend a week on something that can't be merged.

## Getting your PR reviewed

- Keep PRs focused. Several small PRs are reviewed much faster than one huge one.
- CI must be green: build, typecheck, tests, DCO and the secret scan.
- A maintainer will review, usually within a few days. Requested changes are normal and not a rejection.
- Using an AI coding assistant is fine. [CLAUDE.md](CLAUDE.md) gives agents the same rules as this guide. You are still responsible for understanding and testing what you submit.

By contributing, you agree that your contributions are licensed under the license of the directory you changed (see [LICENSE](LICENSE)), and that you follow our [Code of Conduct](CODE_OF_CONDUCT.md).
