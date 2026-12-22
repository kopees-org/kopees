import { describe, expect, it } from 'vitest';
import { draftPath, isOtherDraft } from './draftSync';

describe('draft sync', () => {
  it('notices another flow, but not the first snapshot or an older server without draft ids', () => {
    expect(isOtherDraft('main', 'flow_2')).toBe(true);
    expect(isOtherDraft('main', 'main')).toBe(false);
    expect(isOtherDraft(null, 'main')).toBe(false);
    expect(isOtherDraft('main', undefined)).toBe(false);
  });

  it('names the draft in the request, escaped', () => {
    expect(draftPath('/v1/workspace', 'published:a/b')).toBe('/v1/workspace?draft=published%3Aa%2Fb');
    expect(draftPath('/v1/workspace', null)).toBe('/v1/workspace');
  });
});
