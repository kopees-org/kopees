import { describe, expect, it } from 'vitest';
import { REGIONS, newWorkspaceId, regionOf } from './regions.js';

describe('Workspace regions', () => {
  it('reads the region back from the id', () => {
    for (const region of REGIONS) expect(regionOf(newWorkspaceId(region))).toBe(region);
    expect(regionOf(newWorkspaceId())).toBeNull();
    expect(regionOf(newWorkspaceId(null))).toBeNull();
  });

  it('never mistakes another id for one with a region', () => {
    for (const id of ['default', 'ws_euAbc123', 'ws_mars_abc', 'eu', 'ws_', 'x_ws_eu_abc']) expect(regionOf(id)).toBeNull();
  });
});
