# Flow fixtures: published flows that must always parse

Every file here is a flow as it was stored by a released version of Kopees. Apps in the wild, and flows already published, depend on these still loading. `src/compat.test.ts` checks that each one still parses with today's `FlowSchema`.

- **Never edit or delete a fixture** to make a test pass. A failure means your schema change would break existing flows. Add a `.default(...)` or make the field `.optional()` instead.
- When you release a new schema version, or a notable new block, **add** a fixture named `v<schemaVersion>-<what>.json`.
