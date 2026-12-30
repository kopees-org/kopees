import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FlowSchema, DEMO_FLOW, type Block } from '@kopees/core';
import { BlockIconField, withIcon, type IconChoice } from './IconFields';

const blockOf = (block: object) => FlowSchema.parse({ ...DEMO_FLOW, entryScreenId: 'a', screens: [{ id: 'a', name: 'A', blocks: [block] }] }).screens[0]!.blocks[0]!;
const icon = blockOf({ id: 'i', type: 'icon', icon: 'bell', size: 40 }) as Extract<Block, { type: 'icon' }>;
const button = blockOf({ id: 'b', type: 'button', label: 'Go', icon: 'bell' }) as Extract<Block, { type: 'button' }>;
const listed = (name: string): IconChoice => {
  const url = `https://api.example.com/v1/icons/phosphor@2.1.1/bold/${name}/shape.png`;
  return { kind: 'listed', ref: { library: 'phosphor', style: 'bold', name }, url, color: () => url };
};

describe('withIcon', () => {
  it('keeps a built-in icon for apps that can’t show the new one', () => {
    expect(withIcon(icon, listed('heart'))).toMatchObject({ icon: 'heart', iconUrl: expect.stringContaining('/bold/heart/'), size: 40 });
    expect(withIcon(icon, listed('barbell')).icon).toBeTruthy();
    // Nothing like it: a button does without, and an icon element has to show something.
    expect(withIcon(button, listed('zzz')).icon).toBeUndefined();
    expect(withIcon(icon, listed('zzz')).icon).toBe('sparkles');
  });

  it('removes the address with another choice', () => {
    const now = withIcon(button, listed('heart'));
    expect(withIcon(now, { kind: 'basic', name: 'star' })).toEqual({ ...button, icon: 'star' });
    expect(withIcon(now, { kind: 'none' })).not.toHaveProperty('icon');
    expect(withIcon(now, { kind: 'none' })).not.toHaveProperty('iconUrl');
  });
});

describe('BlockIconField', () => {
  it('names the icon and its library', () => {
    const html = renderToStaticMarkup(<BlockIconField block={withIcon(icon, listed('paper-plane'))} colorMode="dark" onChange={() => {}} />);
    expect(html).toContain('aria-label="Icon, Paper plane"');
    expect(html).toContain('Phosphor');
    expect(renderToStaticMarkup(<BlockIconField block={icon} colorMode="dark" onChange={() => {}} />)).not.toContain('Phosphor');
  });
});
