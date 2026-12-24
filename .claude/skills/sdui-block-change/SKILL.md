---
name: sdui-block-change
description: Use when adding or changing an SDUI block type, a block or screen property, theme token, layout or animation field, or anything in packages/core/src/schema.ts. It keeps core, the React Native, iOS, Android and Flutter SDKs, Studio and MCP in parity.
---

# SDUI block / property change checklist

The flow schema is a contract between Studio, the API, MCP and every installed app. Do the steps in this order, and do not skip a layer.

## 1. Core schema: `packages/core/src/schema.ts`
- Add the field with a safe default (`.default(...)` or `.optional()`) so old published JSON still parses.
- For a new block: add a `XBlockSchema` with `type: z.literal('x')`, and add it to the block discriminated union plus any exported `Block` type.
- Bump `CURRENT_SCHEMA_VERSION` only for a breaking change. That makes old SDKs fall back to their bundled flow.
- If navigation, validation or interpolation changes, update `engine.ts` (`isScreenValid`, `advanceSession`, `interpolateCopy`).
- If the field holds colors, update `colorMode.ts` (`resolveScreenForMode`).

## 2. React Native renderer: `packages/react-native/src/OnboardingFlow.tsx`
- Render the new block or property. Only use `react-native` primitives. Anything native (haptics, permissions, Lottie) goes through an injected prop.
- Honor the shared layout fields (offset, width, padding, opacity, radius, `verticalAlign`).

## 2b. Native iOS renderer: `packages/ios`
- Run `npm run build && npm run native-data`. It writes the format, the drawings and the test cases. If it stops at a new kind of rule, teach it and `FlowFormat.swift` that rule.
- Draw the block or property in `Sources/Kopees/UI/` with the same numbers, and mirror engine changes in `Format/`. Run `swift test`.
- Compare with the React Native app in the simulator: `examples/ios-demo` opens one screen with `-template <key> -screen <id> -mode light`.

## 2c. Native Android renderer: `packages/android`
- `npm run native-data` writes its `GeneratedData.kt` too. A new kind of rule also goes into `FlowFormat.kt`.
- Draw the block or property in `src/main/kotlin/com/kopees/sdk/` (`Blocks.kt`, `Cards.kt`, `KopeesOnboarding.kt`) with the same numbers, and mirror engine changes in `FlowEngine.kt`. Run `./gradlew testDebugUnitTest`.
- Compare with the React Native app in an emulator: `examples/android-demo` opens one screen with `--es template <key> --es screen <id> --es mode light`.

## 2d. Flutter renderer: `packages/flutter`
- `npm run native-data` writes its `generated_data.dart` too. A new kind of rule also goes into `flow_format.dart`.
- Draw the block or property in `lib/src/ui/` (`blocks.dart`, `cards.dart`, `onboarding.dart`) with the same numbers, and mirror engine changes in `flow_engine.dart`. Run `flutter test`, which also draws every template screen on small and turned phones.
- Compare with the React Native app: `examples/flutter-demo` opens one screen with the route `/<key>/<id>/light`.

## 3. Studio
- `apps/studio/src/PhonePreview.tsx` must look the same as the RN render.
- `apps/studio/src/Inspector.tsx` needs an input for every rendered field ("No Hidden Fields").
- For new blocks: `AddElementModal.tsx` (catalog entry), `ElementIcons.tsx` (icon), and `AddScreenModal.tsx` templates if relevant.
- Every edit pushes an undo snapshot.

## 4. MCP: `packages/mcp/src/catalog.ts`
- `ELEMENT_CATALOG_LIST` and `createMcpBlockByKind` for new blocks. Update tool input schemas in `engine.ts` if needed.

## 5. Reference: `docs/BLOCKS.md`
- Add the block or field to its table. `packages/core/src/docs.test.ts` fails until you do.

## 6. Tests and verification
- `packages/core/src/engine.test.ts`: parse, defaults, and backward compatibility (old JSON without the field).
- `apps/studio/src/templates.test.ts`: every template and element creator must pass `FlowSchema`.
- `npm run build && npm test`.
- Device check: rebuild the SDK, then relaunch `examples/expo-demo` (see the `run-expo-demo` skill).
- Optionally ask the `sdui-parity-reviewer` agent to review the diff.
