import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema } from '@kopees/core';
import { executeMcpTool, InMemoryWorkspaceAdapter } from './engine.js';
import { generateSdkSetup, SDK_CODE_PLATFORMS } from './sdkCode.js';

const repo = new URL('../../../', import.meta.url);
const run = (args: Record<string, unknown>) => executeMcpTool('generate_sdk_code', args, new InMemoryWorkspaceAdapter());

describe('generate_sdk_code', () => {
  it.each(SDK_CODE_PLATFORMS)('writes the setup for %s', async (format) => {
    const res = await run({ format, publishableKey: 'kp_pub_test' });
    expect(res.ok).toBe(true);
    const { setup, flowJson } = res.data as { setup: ReturnType<typeof generateSdkSetup>; flowJson?: string };
    expect(setup.code).toContain(DEMO_FLOW.placement);
    expect(setup.code).toContain('kp_pub_test');
    expect(setup.offlineFlow.command).toContain('X-API-Key: kp_pub_test');
    expect(flowJson).toBeUndefined();
    // The guide exists, and says to install it the same way.
    const guide = readFileSync(new URL(setup.guide.split('/blob/main/')[1]!, repo), 'utf8');
    expect(guide).toContain(setup.install);
  });

  it('still returns React Native code and the flow by default', async () => {
    const data = (await run({})).data as { reactNativeCode: string; flowJson: string };
    expect(data.reactNativeCode).toContain('<OnboardingFlow');
    expect(FlowSchema.safeParse(JSON.parse(data.flowJson)).success).toBe(true);
  });

  it('refuses a key that must stay secret', async () => {
    await expect(run({ format: 'ios', publishableKey: 'kp_sec_123' }).then((r) => r.ok, () => false)).resolves.toBe(false);
  });

  it.each(['https://api.example.com', 'https://api.example.com/'])('makes the right address from %s', (apiUrl) => {
    const { command } = generateSdkSetup('ios', DEMO_FLOW, apiUrl).offlineFlow;
    expect(command).toContain(`'https://api.example.com/v1/flows/${DEMO_FLOW.placement}?userId=build'`);
  });

  it('asks only for the pictures the flow uses', () => {
    expect(generateSdkSetup('react_native', DEMO_FLOW).code).not.toContain('require(');
    const flow = structuredClone(DEMO_FLOW);
    flow.screens[0]!.backgroundMedia = { media: { kind: 'device_asset', assetKey: 'art/hero.png', alt: '' } } as never;
    expect(generateSdkSetup('react_native', flow).code).toContain('"art/hero.png": require("./art/hero.png")');
  });

  it('says when an app has to connect a player or the sensor', () => {
    const flow = structuredClone(DEMO_FLOW);
    flow.screens[0]!.interactions = [{ id: 'shake', on: 'shake', sound: { source: 'pop' } }] as never;
    expect(generateSdkSetup('react_native', flow).code).toMatch(/onPlaySound[^]*watchMotion/);
    expect(generateSdkSetup('flutter', flow).code).toMatch(/playSound[^]*accelerometer/);
    for (const platform of ['ios', 'android'] as const) expect(generateSdkSetup(platform, flow).code).not.toMatch(/[Ss]ound|[Ss]haking/);
    for (const platform of ['react_native', 'flutter'] as const) expect(generateSdkSetup(platform, DEMO_FLOW).code).not.toMatch(/[Ss]ound|[Ss]haking/);
  });

  it('writes names with special characters as plain text', () => {
    const flow = { ...DEMO_FLOW, placement: `a"$b'\\(c)` };
    expect(generateSdkSetup('ios', flow).code).toContain(String.raw`"a\"$b'\\(c)"`);
    expect(generateSdkSetup('android', flow).code).toContain(String.raw`"a\"\$b'\\(c)"`);
    expect(generateSdkSetup('flutter', flow).code).toContain(String.raw`"a\"\$b'\\(c)"`);
    expect(generateSdkSetup('ios', flow, "https://x.test/a'b").offlineFlow.command).toContain(String.raw`a'\''b`);
  });
});
