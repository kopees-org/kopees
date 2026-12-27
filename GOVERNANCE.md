# Governance

Kopees is young, and its governance is deliberately simple. It will grow with the community.

## Roles

- **Users** use Kopees. Your feedback in issues and discussions shapes the roadmap.
- **Contributors** have had at least one PR merged.
- **Maintainers** can review and merge PRs, triage issues and cut releases. They are listed in [.github/CODEOWNERS](.github/CODEOWNERS).
- **Project lead** is the project's founder. They set the direction and make the final call when consensus can't be reached. This model is sometimes called "BDFL" (benevolent dictator for life).

## How decisions are made

- **Day-to-day changes** (fixes, small features, docs) are decided by maintainer review on the PR.
- **Significant changes** (new API endpoints, schema version bumps, storage changes, new SDK dependencies, licensing) start as a **Proposal** issue. They're discussed in the open, and a maintainer records the decision on the issue.
- **Disagreements:** we look for consensus first. If there is none, the project lead decides and explains why.

## Becoming a maintainer

Contributors who make sustained, high-quality contributions (code, reviews, docs or community help) and who show good judgment about the project's [rules](CONTRIBUTING.md#rules-every-change-must-follow) may be invited by the existing maintainers.

## Open source and the hosted service

Kopees follows an **open core** model, like Supabase. Everything you need to run Kopees yourself is in this repository, under open-source licenses. The project is sustained by **Kopees Cloud** (kopees.com), a managed hosting service. We commit to keeping these features open source:
- the SDK,
- the flow schema,
- the API,
- Studio, and
- self-hosting.

Paid plans are in this repository too, and off unless a server has its own Stripe key ([ADR 0003](docs/adr/0003-billing.md)). Self-hosted servers have no plans and no limits from one. Other features that exist only to run the hosted service at scale may live outside this repository.

## Trademark

The code is open source. The "Kopees" name and logo are not. You may fork the code, but please give your fork a different name.

## Changes to this document

Changes to governance go through a Proposal issue, like any other significant change.
