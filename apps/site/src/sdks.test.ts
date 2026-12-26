import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SDKS, sdkSetup } from '../../studio/src/sdkSetup';
import { SITE_SDKS } from './sdks';

const root = join(import.meta.dirname, '../../..');

describe('Developers section', () => {
  it('shows every SDK that Studio sets up', () => {
    expect(SITE_SDKS.map((sdk) => sdk.key)).toEqual([...SDKS]);
  });

  it.each(SITE_SDKS)('$name installs the same way as in Studio, and has a logo and a guide', (sdk) => {
    const setup = sdkSetup(sdk.key, { apiUrl: 'https://api.kopees.com', placement: 'main_onboarding', key: null });
    expect(sdk.install).toBe(setup.install.code);
    expect(existsSync(join(root, 'apps/site/public/platforms', `${sdk.logo}.svg`))).toBe(true);
    expect(existsSync(join(root, sdk.guide.split('/blob/main/')[1]!))).toBe(true);
  });

  it('has the React Native code in the page itself, for visitors without JavaScript', () => {
    const html = readFileSync(join(root, 'apps/site/index.html'), 'utf8').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    expect(html).toContain(SITE_SDKS[0]!.code);
    expect(html).toContain(SITE_SDKS[0]!.install);
  });
});
