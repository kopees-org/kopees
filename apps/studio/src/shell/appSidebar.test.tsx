import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppSidebar } from './AppSidebar';
import { hrefOf, isNewStep, isPlainClick, parseRoute, type Route } from './route';

const render = (route: Route, props: { live?: Record<string, boolean>; compact?: boolean } = {}) =>
  renderToStaticMarkup(
    <AppSidebar route={route} onNavigate={() => {}} live={props.live ?? {}} compact={props.compact} studioTheme="dark" onToggleTheme={() => {}} onOpenPalette={() => {}} />,
  );
const current = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*aria-current="page"/g)].map((m) => m[1]);

describe('Sidebar', () => {
  it('links to every page, and marks exactly the one you are on', () => {
    const html = render({ page: 'tests' });
    for (const page of ['overview', 'flows', 'campaigns', 'integrations']) expect(html).toContain(`href="?page=${page}"`);
    expect(current(html)).toEqual(['?page=campaigns']);
    expect(current(render({ page: 'templates' }))).toEqual(['?page=templates']);
    expect(current(render({ page: 'mcp' }))).toEqual(['?page=mcp']);
    expect(current(render({ page: 'analytics', chart: 'funnel' }))).toEqual(['?page=analytics&amp;chart=funnel']);
  });

  it('shows a section’s pages only while it is open', () => {
    expect(render({ page: 'tests' })).not.toContain('Members');
    expect(render({ page: 'settings', section: 'general' })).toContain('Members');
  });

  it('keeps names for screen readers when it only shows icons', () => {
    const html = render({ page: 'settings', section: 'general' }, { compact: true, live: { integrations: true } });
    expect(html).toContain('aria-label="Campaigns"');
    expect(html).toContain('aria-label="Integrations, live"');
    expect(current(html)).toEqual(['?page=settings&amp;section=account']);
  });
});

describe('Routes', () => {
  it('reads new and old addresses', () => {
    expect(parseRoute('?page=campaigns')).toEqual({ page: 'tests' });
    expect(parseRoute('?page=tests')).toEqual({ page: 'tests' });
    expect(parseRoute('?page=home')).toEqual({ page: 'home' });
    expect(parseRoute('')).toEqual({ page: 'overview' });
    expect(parseRoute('?page=nope')).toEqual({ page: 'overview' });
    expect(parseRoute('?page=settings&section=keys')).toEqual({ page: 'keys' });
    expect(parseRoute('?page=settings&section=danger')).toEqual({ page: 'settings', section: 'privacy' });
    expect(parseRoute('?page=settings&section=billing')).toEqual({ page: 'settings', section: 'billing' });
    expect(parseRoute('?page=connect')).toEqual({ page: 'connect' });
    expect(parseRoute('?page=mcp')).toEqual({ page: 'mcp' });
    for (const route of [{ page: 'tests' }, { page: 'keys' }, { page: 'integrations' }, { page: 'analytics', chart: 'rate' }, { page: 'studio', flow: 'a b' }] as Route[]) {
      expect(parseRoute(hrefOf(route))).toEqual(route);
    }
  });

  it('adds a Back step for another page or flow, not for the editor’s own view', () => {
    expect(isNewStep('?page=flows', { page: 'tests' })).toBe(true);
    expect(isNewStep('?page=studio&flow=a&tab=code', { page: 'studio', flow: 'a' })).toBe(false);
    expect(isNewStep('?page=studio&flow=a', { page: 'studio', flow: 'b' })).toBe(true);
    expect(isNewStep('?page=studio', { page: 'studio', flow: 'a' })).toBe(false);
    expect(isNewStep('?page=flows&flow=a', { page: 'home', flow: 'b' })).toBe(false);
  });

  it('leaves clicks for a new tab to the browser', () => {
    const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect([isPlainClick(click), isPlainClick({ ...click, metaKey: true }), isPlainClick({ ...click, button: 1 })]).toEqual([true, false, false]);
  });
});
