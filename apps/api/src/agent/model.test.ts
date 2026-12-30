import { expect, it, vi } from 'vitest';
import { createAnthropicAgentModel } from './model.js';

const { stream } = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('@anthropic-ai/sdk', () => ({ default: class { beta = { messages: { stream } }; } }));

it('caches the fixed instructions on their own, so a new chat does not pay for them again', async () => {
  stream.mockReturnValue({ on: vi.fn(), finalMessage: async () => ({}) });
  const model = createAnthropicAgentModel({ apiKey: 'test' });
  await model.respond({ system: 'Rules', tools: [], messages: [{ role: 'user', content: 'Hi' }], signal: new AbortController().signal }, () => {});
  const cached = { type: 'ephemeral' };
  expect(stream.mock.calls[0]![0]).toMatchObject({ system: [{ type: 'text', text: 'Rules', cache_control: cached }], cache_control: cached });
});
