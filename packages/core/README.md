# @kopees/core

The shared heart of [Kopees](https://github.com/kopees-org/kopees), an open-source server-driven UI platform for mobile onboarding.

- `FlowSchema`, the [Zod](https://zod.dev) schema that defines what a flow is: screens, blocks, theme, transitions and A/B variants. The API, the SDK, Studio and the MCP server all validate against it.
- A deterministic flow engine: `createFlowSession`, `advanceSession`, `goBackSession`, `resolveNextScreenId`, `evaluateCondition`, `interpolateCopy`, `validateFlowGraph` and more.
- Color mode helpers, and `DEMO_FLOW`, a complete example flow.

```ts
import { FlowSchema, createFlowSession, advanceSession } from '@kopees/core';

const parsed = FlowSchema.safeParse(json);
if (parsed.success) {
  let state = createFlowSession(parsed.data);
  state = advanceSession(parsed.data, state);
}
```

Most apps don't use this package directly. They use [`@kopees/react-native`](https://www.npmjs.com/package/@kopees/react-native), which depends on it.

## License

[Apache-2.0](./LICENSE)
