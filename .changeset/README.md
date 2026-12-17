# Changesets

This folder holds release notes waiting to be published. Each file describes one change to a published `@kopees/*` package.

Add one with `npx changeset` when your PR changes `@kopees/core`, `@kopees/react-native` or `@kopees/mcp`. See [CONTRIBUTING.md](../CONTRIBUTING.md#changesets-release-notes).

When the release workflow runs, it turns these files into version bumps and `CHANGELOG.md` entries, then deletes them.
