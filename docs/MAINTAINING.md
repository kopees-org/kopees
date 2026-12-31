# Maintainer handbook

This is for people who run the project: reviewing, releasing and triaging. Contributors don't need it; they need [CONTRIBUTING.md](../CONTRIBUTING.md).

## 1. One-time setup (before going public)

### Accounts

1. **GitHub organization `kopees-org`** (free). ✅ Done. (`kopees` was taken by another user.) Repos owned by an org outlive any one person and can have teams.
   - In the org, create a team called **`maintainers`** and add yourself. `.github/CODEOWNERS` uses it.
   - Turn on 2FA, and require it for all members (org *Settings → Authentication security*).
2. **GitHub CLI.** Run `brew install gh`, then `gh auth login`. It lets you create the repo and labels from the terminal.
3. **npm account** at npmjs.com. Turn on 2FA. Then create the **organization `kopees`** (free for public packages) so you own the `@kopees/*` scope.
4. **Commit identity.** Commits are public forever. The project's own commits use the project identity, set for this repo only. Other maintainers can use their GitHub noreply address (GitHub → Settings → Emails).
   ```bash
   git config user.name  "Team Kopees"
   git config user.email "team@kopees.com"
   ```

### Create the repo, private at first

```bash
gh repo create kopees-org/kopees --private --source . --remote origin --push
```

### Repository settings (github.com/kopees-org/kopees/settings)

- **General:**
  - Turn on *Issues* and *Discussions*.
  - Turn on *Allow squash merging* only, with "Default to PR title".
  - Turn on *Automatically delete head branches*.
- **Branches → Add ruleset for `main`:**
  - Require a pull request before merging, with 1 approval (allow admins to bypass while you're solo).
  - Require these status checks: `Build, typecheck and test (Node 22)`, `(Node 24)`, `Expo demo typecheck`, `Secret scan`, `DCO sign-off`, `Docker images build`, and CodeQL `analyze`.
  - Block force pushes.
- **Code security:**
  - Turn on *Private vulnerability reporting*, *Dependabot alerts* and *Secret scanning + push protection*.
  - CodeQL runs from `.github/workflows/codeql.yml`.
- **Actions → General:**
  - *Fork pull request workflows*: require approval for first-time contributors.
  - Workflow permissions: read-only by default. The release workflow asks for what it needs.
  - Tick *Allow GitHub Actions to create and approve pull requests* (in the org settings first, then the repo).

### Release bot (GitHub App)

The Release workflow opens the "chore: version packages" PR as a GitHub App instead of with `GITHUB_TOKEN`. GitHub doesn't run CI on PRs that `GITHUB_TOKEN` opens or updates, so the required checks would never report.
1. Org *Settings → Developer settings → GitHub Apps → New GitHub App*. Untick *Webhook → Active*. Under *Repository permissions*, set *Contents* and *Pull requests* to **Read and write** and leave the rest at *No access*. Choose *Only on this account*.
2. Generate a private key, then *Install App* on this repository only.
3. In the repo, open *Settings → Secrets and variables → Actions*. Add the variable `RELEASE_APP_CLIENT_ID` (the app's Client ID) and the secret `RELEASE_APP_PRIVATE_KEY` (the whole `.pem` file). Then delete the `.pem` file.

### Labels

```bash
gh label list   # GitHub creates some defaults
# Create ours from .github/labels.yml:
node -e 'require("fs").readFileSync(".github/labels.yml","utf8").split("\n").filter(l=>l.startsWith("- {")).forEach(l=>{const g=k=>l.match(new RegExp(k+": \"([^\"]*)\""))[1];require("child_process").execFileSync("gh",["label","create",g("name"),"--color",g("color"),"--description",g("description"),"--force"],{stdio:"inherit"})})'
```

### npm publishing from CI

Use **trusted publishing**, which needs no long-lived token:
1. Publish each package once by hand, so it exists: `npm run build`, then `npm publish --access public` in each `packages/*`.
2. On npmjs.com, open each package → *Settings* → *Trusted publishing*, and add GitHub Actions with repo `kopees-org/kopees` and workflow `release.yml`.
3. Then, on the same page, set *Publishing access* to *Require two-factor authentication and disallow tokens*, so only CI (via OIDC) and 2FA'd humans can publish.

The Release workflow installs npm 11.5.1 or newer, which trusted publishing requires. Packages published locally need `--provenance=false`, because provenance can only be generated in CI.

Fallback: create an npm *automation* token and save it as the repo secret `NPM_TOKEN`.

### Email addresses used in the docs

`SECURITY.md` and `CODE_OF_CONDUCT.md` point to **security@kopees.com** and **conduct@kopees.com**. ✅ Done: both, and team@kopees.com, forward to the maintainer through Cloudflare *Email Routing*. They only receive.

## 2. Going public checklist

- [x] CI is green on `main`.
- [x] README has a screenshot (`apps/site/public/studio.webp`, shared with the website).
- [ ] 10 to 15 issues labeled `good first issue`, each with context, the files to touch and a definition of done.
- [x] *Discussions* is turned on.
- [ ] Discussions has a pinned "Welcome 👋" post and a "Q&A" category.
- [x] First release published (see below), so `npm install @kopees/react-native` works.
- [x] *Settings → General → Danger zone → Change visibility → Public*.
- [ ] Announce it (X/LinkedIn, r/reactnative, the Expo Discord, dev.to). Save Hacker News and Product Hunt for when the docs site is live.

## 3. Releasing

1. Contributors add changeset files in their PRs (`npx changeset`).
2. On every push to `main`, the **Release** workflow opens or updates a PR called **"chore: version packages"**. It bumps versions and writes the `CHANGELOG.md` files.
3. When you want to release, **merge that PR**. The workflow then publishes to npm and creates GitHub Releases.

Versioning while we're below 1.0:
- A breaking change or a new feature bumps the minor version (0.1 → 0.2).
- A fix is a patch.

The three packages are *linked*, so they move together.

Deploying kopees.com is separate and manual: `npm run deploy`. See [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md).

## 4. Day-to-day

**Triage (a few times a week):**
- New issues arrive labeled `needs-triage`.
- Add an `area:*` label and a type, and remove `needs-triage`.
- If you can't reproduce a bug, ask for a minimal flow JSON.
- Small, well-scoped tasks get `good first issue`.

**Reviewing a PR:**
1. Does CI pass, including DCO?
2. Does it follow the rules in CONTRIBUTING (parity, backward compatibility, no secrets)?
3. Does it have tests?
4. Does it need a changeset?

Be kind and specific. Say thank you, since first PRs decide whether people come back. Use "Request changes" for must-fixes. Label nits as "nit:" so it's clear they're optional.

**Security:** never run a stranger's PR code on a machine that holds production secrets. CI runs fork PRs without secrets on purpose. For security reports, reply privately within 3 business days (see [SECURITY.md](../SECURITY.md)) and fix them in a private advisory fork.

**Saying no** is part of the job. Point to the roadmap or governance, thank the person, and suggest an alternative such as a plugin or a fork.
