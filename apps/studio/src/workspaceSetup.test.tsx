import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkspaceSetup } from './WorkspaceSetup';

describe('First-run workspace setup', () => {
  it('opens on the workspace name, prefilled, with a way to skip', () => {
    const html = renderToStaticMarkup(
      <WorkspaceSetup workspaceId="ws_1" initialName="Ada's workspace" userName="Ada Lovelace" onDone={() => {}} />,
    );
    expect(html).toContain('Welcome, Ada');
    expect(html).toContain('Workspace name');
    expect(html).toContain('value="Ada&#x27;s workspace"');
    expect(html).toContain('aria-label="Step 1 of 3"');
    expect(html).toContain('Skip setup');
  });

  it('starts with the app when the workspace was just named', () => {
    const html = renderToStaticMarkup(<WorkspaceSetup workspaceId="ws_1" initialName="Focus" userName="Ada" named onDone={() => {}} />);
    expect(html).toContain('Tell us about your app');
    expect(html).toContain('aria-label="Step 2 of 3"');
  });

  it('greets people without a name', () => {
    const html = renderToStaticMarkup(<WorkspaceSetup workspaceId="ws_1" initialName="ws" userName={null} onDone={() => {}} />);
    expect(html).toContain('Welcome to Kopees');
  });
});
