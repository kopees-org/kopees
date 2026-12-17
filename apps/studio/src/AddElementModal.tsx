import React, { useEffect, useState } from 'react';
import type { Block, BlockSlot, ElementLayout } from '@kopees/core';
import { ElementIcon } from './ElementIcons';
import { VectorIcon } from './VectorIcons';

export type ElementBlockKind =
  | 'heading'
  | 'subtext'
  | 'badge'
  | 'media'
  | 'icon'
  | 'button'
  | 'switch'
  | 'spacer'
  | 'quiz_single'
  | 'quiz_multi'
  | 'text_input'
  | 'feature_list'
  | 'social_proof'
  | 'comparison'
  | 'loader'
  | 'permission'
  | 'paywall_handoff';

export type ElementPlacementPreset =
  | 'header'
  | 'body_flow'
  | 'body_top'
  | 'body_center'
  | 'body_bottom'
  | 'footer';

export interface PlacementPresetMeta {
  id: ElementPlacementPreset;
  label: string;
  shortLabel: string;
  slot: BlockSlot;
  hint: string;
  slotBadge: string;
}

export const PLACEMENT_PRESETS: PlacementPresetMeta[] = [
  {
    id: 'header',
    label: 'Header Bar',
    shortLabel: 'Header',
    slot: 'header',
    hint: 'Top bar alongside Back, Progress & Skip',
    slotBadge: 'Header Bar · Top Right',
  },
  {
    id: 'body_flow',
    label: 'Page Content',
    shortLabel: 'Page Flow',
    slot: 'body',
    hint: 'Stacks naturally inside main page content',
    slotBadge: 'Page Content · Stack Flow',
  },
  {
    id: 'body_top',
    label: 'Page Top',
    shortLabel: 'Top',
    slot: 'body',
    hint: 'Pinned to the top edge of the page',
    slotBadge: 'Page Content · Pinned Top',
  },
  {
    id: 'body_center',
    label: 'Page Center',
    shortLabel: 'Center',
    slot: 'body',
    hint: 'Centered vertically on the page',
    slotBadge: 'Page Content · Pinned Center',
  },
  {
    id: 'body_bottom',
    label: 'Page Bottom',
    shortLabel: 'Bottom',
    slot: 'body',
    hint: 'Pinned above the footer region',
    slotBadge: 'Page Content · Pinned Bottom',
  },
  {
    id: 'footer',
    label: 'Footer Dock',
    shortLabel: 'Footer',
    slot: 'footer',
    hint: 'Bottom action area with or instead of CTA',
    slotBadge: 'Footer Dock · Action Area',
  },
];

export type ElementQuickPresetId =
  | 'theme_icon'
  | 'theme_switch'
  | 'skip_button'
  | 'next_icon'
  | 'back_icon'
  | 'next_button';

interface QuickPresetDef {
  id: ElementQuickPresetId;
  title: string;
  subtitle: string;
  icon: Parameters<typeof VectorIcon>[0]['name'];
  recommendedPlacement: ElementPlacementPreset;
  previewKind: 'icon' | 'switch' | 'button';
}

export const ELEMENT_QUICK_PRESETS: QuickPresetDef[] = [
  {
    id: 'theme_icon',
    title: 'Theme Toggle Icon',
    subtitle: 'Switches Light / Dark Mode',
    icon: 'theme_auto',
    recommendedPlacement: 'header',
    previewKind: 'icon',
  },
  {
    id: 'theme_switch',
    title: 'Dark / Light Switch',
    subtitle: 'Interactive appearance switch',
    icon: 'moon',
    recommendedPlacement: 'header',
    previewKind: 'switch',
  },
  {
    id: 'skip_button',
    title: 'Skip Button',
    subtitle: 'Jumps to next screen',
    icon: 'skip_forward',
    recommendedPlacement: 'header',
    previewKind: 'button',
  },
  {
    id: 'next_icon',
    title: 'Next Icon Button',
    subtitle: 'Compact forward arrow',
    icon: 'arrow_right',
    recommendedPlacement: 'footer',
    previewKind: 'icon',
  },
  {
    id: 'back_icon',
    title: 'Back Icon Button',
    subtitle: 'Returns to previous screen',
    icon: 'arrow_left',
    recommendedPlacement: 'header',
    previewKind: 'icon',
  },
  {
    id: 'next_button',
    title: 'Next / Continue Button',
    subtitle: 'Action button with icon',
    icon: 'chevron_right',
    recommendedPlacement: 'footer',
    previewKind: 'button',
  },
];

interface ElementDef {
  kind: ElementBlockKind;
  category: 'Controls & Actions' | 'Typography & Layout' | 'Interactive & Conversion';
  title: string;
  description: string;
  badge: string;
}

export const ELEMENT_CATALOG: ElementDef[] = [
  {
    kind: 'icon',
    category: 'Controls & Actions',
    title: 'Icon Button',
    description: 'Actionable vector icon for theme toggle, skip, next, back, close, or custom links.',
    badge: 'Icon',
  },
  {
    kind: 'button',
    category: 'Controls & Actions',
    title: 'Action Button',
    description: 'Primary, secondary, or ghost button for Next, Skip, Back, Theme Switch, or URLs.',
    badge: 'Btn',
  },
  {
    kind: 'switch',
    category: 'Controls & Actions',
    title: 'Toggle Switch',
    description: 'Interactive switch for Dark/Light Mode, boolean preferences, or OS permissions.',
    badge: 'Switch',
  },
  {
    kind: 'media',
    category: 'Controls & Actions',
    title: 'Visual Media (3D · Art · Lottie)',
    description: 'Add a glossy 3D icon, vector art, emoji, cached image URL, device asset, or Lottie.',
    badge: '3D',
  },
  {
    kind: 'heading',
    category: 'Typography & Layout',
    title: 'Heading / Title',
    description: 'Independently movable & stylable title with custom size, weight, and alignment.',
    badge: 'H1',
  },
  {
    kind: 'subtext',
    category: 'Typography & Layout',
    title: 'Subtext / Body Copy',
    description: 'Supporting paragraph or caption with {{answers.key}} copy interpolation.',
    badge: 'Aa',
  },
  {
    kind: 'badge',
    category: 'Typography & Layout',
    title: 'Eyebrow Badge',
    description: 'Compact pill tag for social proof, status, or trial callouts.',
    badge: 'Tag',
  },
  {
    kind: 'spacer',
    category: 'Typography & Layout',
    title: 'Spacer / Divider',
    description: 'Fine-tune vertical rhythm or insert a hairline separator between elements.',
    badge: '—',
  },
  {
    kind: 'quiz_single',
    category: 'Interactive & Conversion',
    title: 'Single-Choice Options',
    description: 'Selectable option cards saved to session answers for conditional routing.',
    badge: 'Quiz',
  },
  {
    kind: 'quiz_multi',
    category: 'Interactive & Conversion',
    title: 'Multi-Select Options',
    description: 'Checkbox cards allowing users to pick multiple goals or preferences.',
    badge: 'Multi',
  },
  {
    kind: 'text_input',
    category: 'Interactive & Conversion',
    title: 'Text Input Field',
    description: 'Capture name, email, or custom text input.',
    badge: 'Input',
  },
  {
    kind: 'feature_list',
    category: 'Interactive & Conversion',
    title: 'Feature Checklist',
    description: 'Structured benefit rows with icons, titles, and subtitles.',
    badge: 'List',
  },
  {
    kind: 'social_proof',
    category: 'Interactive & Conversion',
    title: 'Ratings & Testimonials',
    description: 'Star rating summary paired with member quote cards.',
    badge: '★ 4.9',
  },
  {
    kind: 'comparison',
    category: 'Interactive & Conversion',
    title: 'Before / After Card',
    description: 'Highlight key outcome improvements with your app.',
    badge: 'VS',
  },
  {
    kind: 'loader',
    category: 'Interactive & Conversion',
    title: 'Progress Checklist Loader',
    description: 'Timed animated steps that build anticipation before your paywall.',
    badge: 'Load',
  },
  {
    kind: 'permission',
    category: 'Interactive & Conversion',
    title: 'Native OS Permission',
    description: 'Allow / Not Now action pair for Push, iOS ATT, or Location.',
    badge: 'OS',
  },
  {
    kind: 'paywall_handoff',
    category: 'Interactive & Conversion',
    title: 'Trial Timeline',
    description: 'Day-by-day free trial timeline that hands off to RevenueCat or Superwall.',
    badge: 'Trial',
  },
];

const BASE_LAYOUT: ElementLayout = {
  horizontalAlign: 'center',
  verticalAlign: 'flow',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  paddingX: 0,
  paddingY: 0,
  opacity: 100,
  effect: 'none',
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 4)}`;
}

export function applyPlacementToBlock(block: Block, placement: ElementPlacementPreset): Block {
  const layoutBase: ElementLayout = { ...BASE_LAYOUT, ...(block.layout ?? {}) };

  if (placement === 'header') {
    if (block.type === 'icon') {
      return {
        ...block,
        slot: 'header',
        containerSize: Math.min(block.containerSize, 34),
        size: Math.min(block.size, 17),
        align: block.align ?? 'right',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: block.align ?? 'right' },
      };
    }
    if (block.type === 'switch') {
      return {
        ...block,
        slot: 'header',
        compact: true,
        align: block.align ?? 'right',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: block.align ?? 'right' },
      };
    }
    if (block.type === 'button') {
      return {
        ...block,
        slot: 'header',
        size: 'sm',
        variant: block.variant === 'primary' ? 'secondary' : block.variant,
        align: block.align ?? 'right',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: block.align ?? 'right' },
      };
    }
    if (block.type === 'heading') {
      return {
        ...block,
        slot: 'header',
        fontSize: Math.min(block.fontSize, 16),
        align: 'center',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: 'center' },
      };
    }
    if (block.type === 'badge') {
      return {
        ...block,
        slot: 'header',
        align: 'center',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: 'center' },
      };
    }
    return {
      ...block,
      slot: 'header',
      layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: 'center' },
    };
  }

  if (placement === 'footer') {
    const hugInFooter = block.type === 'icon';
    return {
      ...block,
      slot: 'footer',
      layout: {
        ...layoutBase,
        verticalAlign: 'flow',
        widthMode: hugInFooter ? 'hug' : layoutBase.widthMode,
      },
    };
  }

  if (placement === 'body_top' || placement === 'body_center' || placement === 'body_bottom') {
    const verticalAlign =
      placement === 'body_top' ? 'top' : placement === 'body_bottom' ? 'bottom' : 'center';
    const isIntrinsicHug = block.type === 'icon' || block.type === 'badge';
    return {
      ...block,
      slot: 'body',
      layout: {
        ...layoutBase,
        verticalAlign,
        horizontalAlign: 'center',
        widthMode: isIntrinsicHug ? 'hug' : layoutBase.widthMode,
      },
    };
  }

  // body_flow
  return {
    ...block,
    slot: 'body',
    layout: block.layout
      ? { ...layoutBase, verticalAlign: 'flow' }
      : undefined,
  };
}

export function createBlockByKind(
  kind: ElementBlockKind,
  placement: ElementPlacementPreset = 'body_flow',
): Block {
  const id = makeId(kind);
  let block: Block;

  switch (kind) {
    case 'heading':
      block = {
        id,
        type: 'heading',
        text: 'New Headline',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      };
      break;
    case 'subtext':
      block = {
        id,
        type: 'subtext',
        text: 'Add supporting subtext that clarifies the benefit or guides the user.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.48,
      };
      break;
    case 'badge':
      block = {
        id,
        type: 'badge',
        text: 'NEW FEATURE',
        align: 'center',
      };
      break;
    case 'media':
      block = {
        id,
        type: 'media',
        media: { kind: 'icon3d', name: 'sparkle', size: 76 },
        align: 'center',
      };
      break;
    case 'icon':
      block = {
        id,
        type: 'icon',
        icon: 'theme_auto',
        size: 18,
        containerSize: 36,
        variant: 'tinted',
        shape: 'circle',
        align: placement === 'header' ? 'right' : 'center',
        showLabel: false,
        action: 'toggle_theme',
        layout: {
          ...BASE_LAYOUT,
          widthMode: 'hug',
          horizontalAlign: placement === 'header' ? 'right' : 'center',
        },
      };
      break;
    case 'switch':
      block = {
        id,
        type: 'switch',
        label: 'Dark Mode',
        subtitle: placement === 'header' ? undefined : 'Switch between Light and Dark appearance',
        compact: placement === 'header',
        action: 'toggle_theme',
        defaultChecked: false,
        align: placement === 'header' ? 'right' : 'center',
      };
      break;
    case 'button':
      block = {
        id,
        type: 'button',
        label: placement === 'header' ? 'Skip' : 'Continue',
        variant: placement === 'header' ? 'ghost' : 'secondary',
        size: placement === 'header' ? 'sm' : 'md',
        align: placement === 'header' ? 'right' : 'center',
        action: placement === 'header' ? 'skip' : 'next',
      };
      break;
    case 'spacer':
      block = {
        id,
        type: 'spacer',
        heightPx: 20,
        showDivider: false,
      };
      break;
    case 'quiz_single':
      block = {
        id,
        type: 'quiz_single',
        answerKey: `answer_${id.slice(-4)}`,
        required: true,
        autoAdvance: false,
        options: [
          { id: 'opt_1', label: 'Option A', subtitle: 'Short helper text', emoji: '🌿' },
          { id: 'opt_2', label: 'Option B', subtitle: 'Short helper text', emoji: '🚀' },
        ],
      };
      break;
    case 'quiz_multi':
      block = {
        id,
        type: 'quiz_multi',
        answerKey: `tags_${id.slice(-4)}`,
        minSelect: 1,
        options: [
          { id: 'opt_1', label: 'First preference', emoji: '✨' },
          { id: 'opt_2', label: 'Second preference', emoji: '🎯' },
        ],
      };
      break;
    case 'text_input':
      block = {
        id,
        type: 'text_input',
        answerKey: `input_${id.slice(-4)}`,
        placeholder: 'Type your answer…',
        required: false,
      };
      break;
    case 'feature_list':
      block = {
        id,
        type: 'feature_list',
        items: [
          { id: 'i1', icon: '✦', title: 'Fast daily setup', description: 'Tailored in under 30 seconds.' },
          { id: 'i2', icon: '◎', title: 'Smart progress tracking', description: 'Stay motivated with clear streaks.' },
        ],
      };
      break;
    case 'social_proof':
      block = {
        id,
        type: 'social_proof',
        rating: 4.9,
        ratingCountLabel: '8,400+ ratings',
        testimonials: [
          { author: 'Samira K.', role: 'Member', quote: 'Helped me stay consistent from day one.' },
        ],
      };
      break;
    case 'comparison':
      block = {
        id,
        type: 'comparison',
        beforeLabel: 'Before',
        afterLabel: 'With App',
        rows: [
          { id: 'r1', metric: 'Daily focus time', before: '45m', after: '2h 30m' },
          { id: 'r2', metric: 'Consistency', before: '2 days/wk', after: '6 days/wk' },
        ],
      };
      break;
    case 'loader':
      block = {
        id,
        type: 'loader',
        steps: ['Analyzing responses', 'Personalizing recommendations', 'Finishing setup'],
        durationMs: 2600,
        autoAdvance: true,
      };
      break;
    case 'permission':
      block = {
        id,
        type: 'permission',
        permissionType: 'push',
        allowLabel: 'Enable Reminders',
        skipLabel: 'Not now',
      };
      break;
    case 'paywall_handoff':
      block = {
        id,
        type: 'paywall_handoff',
        offeringKey: 'default_annual',
        timeline: [
          { id: 't1', day: 'Today', title: 'Full access unlocked', subtitle: 'Start immediately at $0.' },
          { id: 't2', day: 'Day 5', title: 'Trial reminder', subtitle: 'Get notified before renewal.' },
        ],
      };
      break;
  }

  return applyPlacementToBlock(block, placement);
}

export function createPresetBlock(
  preset: ElementQuickPresetId,
  placement: ElementPlacementPreset,
): Block {
  switch (preset) {
    case 'theme_icon':
      return applyPlacementToBlock(
        {
          id: makeId('icon'),
          type: 'icon',
          icon: 'theme_auto',
          size: 17,
          containerSize: 34,
          variant: 'tinted',
          shape: 'circle',
          align: placement === 'header' ? 'right' : 'center',
          label: 'Theme',
          showLabel: false,
          action: 'toggle_theme',
        },
        placement,
      );
    case 'theme_switch':
      return applyPlacementToBlock(
        {
          id: makeId('switch'),
          type: 'switch',
          label: 'Dark Mode',
          subtitle: placement === 'header' ? undefined : 'Toggle between Light & Dark appearance',
          compact: placement === 'header',
          action: 'toggle_theme',
          defaultChecked: false,
          align: placement === 'header' ? 'right' : 'center',
        },
        placement,
      );
    case 'skip_button':
      return applyPlacementToBlock(
        {
          id: makeId('button'),
          type: 'button',
          label: 'Skip',
          variant: 'ghost',
          size: placement === 'header' ? 'sm' : 'md',
          icon: 'skip_forward',
          align: placement === 'header' ? 'right' : 'center',
          action: 'skip',
        },
        placement,
      );
    case 'next_icon':
      return applyPlacementToBlock(
        {
          id: makeId('icon'),
          type: 'icon',
          icon: 'arrow_right',
          size: 18,
          containerSize: placement === 'header' ? 34 : 44,
          variant: 'filled',
          shape: 'circle',
          align: 'right',
          label: 'Next',
          showLabel: false,
          action: 'next',
        },
        placement,
      );
    case 'back_icon':
      return applyPlacementToBlock(
        {
          id: makeId('icon'),
          type: 'icon',
          icon: 'arrow_left',
          size: 18,
          containerSize: 34,
          variant: 'tinted',
          shape: 'circle',
          align: 'left',
          label: 'Back',
          showLabel: false,
          action: 'back',
        },
        placement,
      );
    case 'next_button':
      return applyPlacementToBlock(
        {
          id: makeId('button'),
          type: 'button',
          label: 'Next',
          variant: 'primary',
          size: placement === 'header' ? 'sm' : 'md',
          icon: 'arrow_right',
          align: 'center',
          action: 'next',
        },
        placement,
      );
  }
}

export function getPlacementLabel(placement: ElementPlacementPreset): string {
  return PLACEMENT_PRESETS.find((p) => p.id === placement)?.label ?? 'Page Content';
}

export function getBlockDisplayName(block: Block): string {
  switch (block.type) {
    case 'heading':
      return `Heading · ${block.text.slice(0, 22)}`;
    case 'subtext':
      return `Subtext · ${block.text.slice(0, 22)}`;
    case 'badge':
      return `Badge · ${block.text.slice(0, 18)}`;
    case 'media':
      return `Media · ${block.media.kind}`;
    case 'icon': {
      const actionTag =
        block.action === 'toggle_theme'
          ? 'Theme'
          : block.action === 'set_light_mode'
            ? 'Light'
            : block.action === 'set_dark_mode'
              ? 'Dark'
              : block.action !== 'none'
                ? block.action
                : block.icon;
      return `Icon · ${block.label || actionTag}`;
    }
    case 'switch':
      return `Switch · ${block.label.slice(0, 20)}`;
    case 'button':
      return `Button · ${block.label}`;
    case 'spacer':
      return block.showDivider ? 'Divider Line' : `Spacer (${block.heightPx}px)`;
    case 'quiz_single':
      return `Single Quiz (${block.options.length})`;
    case 'quiz_multi':
      return `Multi Quiz (${block.options.length})`;
    case 'text_input':
      return `Text Input · ${block.answerKey}`;
    case 'social_proof':
      return `Social Proof (${block.testimonials.length})`;
    case 'feature_list':
      return `Feature List (${block.items.length})`;
    case 'comparison':
      return `Comparison (${block.rows.length})`;
    case 'loader':
      return `Loader (${block.steps.length} steps)`;
    case 'permission':
      return `Permission · ${block.permissionType}`;
    case 'paywall_handoff':
      return `Trial Timeline (${block.timeline.length})`;
    case 'hero':
      return `Hero · ${block.title.slice(0, 18)}`;
    case 'media_showcase':
      return `Showcase · ${block.media.kind}`;
    case 'custom':
      return `Custom · ${block.componentName}`;
  }
}

interface HoveredElementPreview {
  label: string;
  kind: 'icon' | 'switch' | 'button' | 'generic';
  icon?: Parameters<typeof VectorIcon>[0]['name'];
}

function DummyElementChip({
  preview,
  compact,
}: {
  preview: HoveredElementPreview | null;
  compact?: boolean;
}) {
  if (!preview) {
    return (
      <span className={`dummy-el-chip ${compact ? 'compact' : ''}`}>
        <span className="dummy-el-dot" aria-hidden="true" />
        <span>{compact ? 'Element' : 'New Element Lands Here'}</span>
      </span>
    );
  }

  if (preview.kind === 'icon') {
    return (
      <span className={`dummy-el-chip icon-only ${compact ? 'compact' : ''}`} title={preview.label}>
        <VectorIcon name={preview.icon ?? 'theme_auto'} size={compact ? 11 : 13} />
        {!compact && <span>{preview.label}</span>}
      </span>
    );
  }

  if (preview.kind === 'switch') {
    return (
      <span className={`dummy-el-chip switch-chip ${compact ? 'compact' : ''}`}>
        <span>{compact ? 'Theme' : preview.label}</span>
        <span className="dummy-mini-switch" aria-hidden="true">
          <span className="dummy-mini-switch-knob" />
        </span>
      </span>
    );
  }

  return (
    <span className={`dummy-el-chip ${compact ? 'compact' : ''}`}>
      {preview.icon && <VectorIcon name={preview.icon} size={11} />}
      <span>{preview.label}</span>
    </span>
  );
}

function DummyPhonePlacementPreview({
  placement,
  onSelectPlacement,
  hoveredPreview,
}: {
  placement: ElementPlacementPreset;
  onSelectPlacement: (p: ElementPlacementPreset) => void;
  hoveredPreview: HoveredElementPreview | null;
}) {
  const activeMeta =
    PLACEMENT_PRESETS.find((p) => p.id === placement) ?? PLACEMENT_PRESETS[1]!;

  return (
    <aside className="element-modal-preview" aria-label="Interactive Screen Placement Preview">
      <div className="dummy-preview-header">
        <span className="dummy-preview-eyebrow">Placement Preview</span>
        <span className="dummy-preview-badge">{activeMeta.shortLabel}</span>
      </div>

      <div className="dummy-phone-bezel" role="group" aria-label="Tap a phone region to select placement">
        <div className="dummy-phone-screen">
          {/* Status bar & Dynamic Island */}
          <div className="dummy-phone-status" aria-hidden="true">
            <span>9:41</span>
            <span className="dummy-phone-island" />
            <span className="dummy-phone-bat" />
          </div>

          {/* HEADER ZONE */}
          <button
            type="button"
            data-preview-zone="header"
            aria-pressed={placement === 'header'}
            title="Place element in Header Bar"
            className={`dummy-zone dummy-zone-header ${placement === 'header' ? 'active' : ''}`}
            onClick={() => onSelectPlacement('header')}
          >
            <span className="dummy-wf-back" aria-hidden="true">‹</span>
            <span className="dummy-wf-progress" aria-hidden="true">
              <span className="dummy-wf-progress-fill" />
            </span>
            {placement === 'header' ? (
              <DummyElementChip preview={hoveredPreview} compact />
            ) : (
              <span className="dummy-zone-tag">Header</span>
            )}
          </button>

          {/* PAGE CONTENT AREA (Top / Flow / Center / Bottom) */}
          <div className="dummy-phone-body">
            {/* TOP PINNED ZONE */}
            <button
              type="button"
              data-preview-zone="body_top"
              aria-pressed={placement === 'body_top'}
              title="Pin element to Page Top"
              className={`dummy-zone dummy-zone-pin-top ${placement === 'body_top' ? 'active' : ''}`}
              onClick={() => onSelectPlacement('body_top')}
            >
              {placement === 'body_top' ? (
                <DummyElementChip preview={hoveredPreview} />
              ) : (
                <span className="dummy-zone-tag">Page Top</span>
              )}
            </button>

            {/* FLOW + CENTER STACK */}
            <div className="dummy-body-middle">
              {/* PAGE FLOW ZONE */}
              <button
                type="button"
                data-preview-zone="body_flow"
                aria-pressed={placement === 'body_flow'}
                title="Insert element into Page Content flow"
                className={`dummy-zone dummy-zone-flow ${placement === 'body_flow' ? 'active' : ''}`}
                onClick={() => onSelectPlacement('body_flow')}
              >
                <span className="dummy-wf-lines" aria-hidden="true">
                  <span className="dummy-wf-bar title" />
                  <span className="dummy-wf-bar sub" />
                </span>
                {placement === 'body_flow' ? (
                  <DummyElementChip preview={hoveredPreview} />
                ) : (
                  <span className="dummy-zone-tag">Page Flow</span>
                )}
              </button>

              {/* PAGE CENTER PINNED ZONE */}
              <button
                type="button"
                data-preview-zone="body_center"
                aria-pressed={placement === 'body_center'}
                title="Center element vertically on Page"
                className={`dummy-zone dummy-zone-center ${placement === 'body_center' ? 'active' : ''}`}
                onClick={() => onSelectPlacement('body_center')}
              >
                {placement === 'body_center' && (
                  <span className="dummy-center-crosshair" aria-hidden="true" />
                )}
                {placement === 'body_center' ? (
                  <DummyElementChip preview={hoveredPreview} />
                ) : (
                  <span className="dummy-zone-tag">Page Center</span>
                )}
              </button>
            </div>

            {/* BOTTOM PINNED ZONE */}
            <button
              type="button"
              data-preview-zone="body_bottom"
              aria-pressed={placement === 'body_bottom'}
              title="Pin element to Page Bottom"
              className={`dummy-zone dummy-zone-pin-bottom ${placement === 'body_bottom' ? 'active' : ''}`}
              onClick={() => onSelectPlacement('body_bottom')}
            >
              {placement === 'body_bottom' ? (
                <DummyElementChip preview={hoveredPreview} />
              ) : (
                <span className="dummy-zone-tag">Page Bottom</span>
              )}
            </button>
          </div>

          {/* FOOTER DOCK ZONE */}
          <button
            type="button"
            data-preview-zone="footer"
            aria-pressed={placement === 'footer'}
            title="Place element in Footer Dock"
            className={`dummy-zone dummy-zone-footer ${placement === 'footer' ? 'active' : ''}`}
            onClick={() => onSelectPlacement('footer')}
          >
            {placement === 'footer' ? (
              <DummyElementChip preview={hoveredPreview} />
            ) : (
              <span className="dummy-wf-cta" aria-hidden="true">
                Footer / CTA
              </span>
            )}
          </button>

          <div className="dummy-phone-home" aria-hidden="true" />
        </div>
      </div>

      <div className="dummy-preview-meta">
        <strong>{activeMeta.slotBadge}</strong>
        <span>{activeMeta.hint}</span>
        <span className="dummy-preview-tip">
          Tip: click any highlighted zone on the phone or hover an element to preview placement.
        </span>
      </div>
    </aside>
  );
}

export function AddElementModal({
  open,
  defaultPlacement = 'body_flow',
  onClose,
  onSelect,
}: {
  open: boolean;
  defaultPlacement?: ElementPlacementPreset;
  onClose: () => void;
  onSelect: (block: Block, placement: ElementPlacementPreset) => void;
}) {
  const [placement, setPlacement] = useState<ElementPlacementPreset>(defaultPlacement);
  const [hoveredPreview, setHoveredPreview] = useState<HoveredElementPreview | null>(null);

  useEffect(() => {
    if (open) {
      setPlacement(defaultPlacement);
      setHoveredPreview(null);
    }
  }, [open, defaultPlacement]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activePlacementMeta =
    PLACEMENT_PRESETS.find((p) => p.id === placement) ?? PLACEMENT_PRESETS[1]!;

  const categories = [
    'Controls & Actions',
    'Typography & Layout',
    'Interactive & Conversion',
  ] as const;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-panel element-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-el-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="add-el-title">Add Element to Screen</h2>
            <p className="modal-sub">
              Pick where on the screen to place your element—Header Bar, Page Top / Center / Bottom,
              Page Flow, or Footer Dock.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close element catalog"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="element-modal-split">
          <div className="element-modal-left">
            {/* Region / Placement Zone Selector */}
            <div className="placement-bar">
              <div className="placement-bar-top">
                <span className="placement-label">Insert Region</span>
                <span className="placement-hint">{activePlacementMeta.hint}</span>
              </div>
              <div className="placement-pills" role="radiogroup" aria-label="Element placement region">
                {PLACEMENT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={placement === preset.id}
                    className={`placement-pill ${placement === preset.id ? 'active' : ''}`}
                    onClick={() => setPlacement(preset.id)}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="gallery-body">
              {/* Quick Interactive Presets */}
              <section className="gallery-section">
                <h3 className="gallery-cat-title">Quick Interactive Controls</h3>
                <div className="quick-preset-grid">
                  {ELEMENT_QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="quick-preset-chip"
                      onMouseEnter={() =>
                        setHoveredPreview({
                          label: preset.title,
                          kind: preset.previewKind,
                          icon: preset.icon,
                        })
                      }
                      onMouseLeave={() => setHoveredPreview(null)}
                      onFocus={() =>
                        setHoveredPreview({
                          label: preset.title,
                          kind: preset.previewKind,
                          icon: preset.icon,
                        })
                      }
                      onClick={() => {
                        onSelect(createPresetBlock(preset.id, placement), placement);
                        onClose();
                      }}
                    >
                      <span className="quick-preset-icon">
                        <VectorIcon name={preset.icon} size={15} />
                      </span>
                      <span className="quick-preset-copy">
                        <strong>{preset.title}</strong>
                        <span>{preset.subtitle}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {categories.map((cat) => (
                <section key={cat} className="gallery-section">
                  <h3 className="gallery-cat-title">{cat}</h3>
                  <div className="element-grid">
                    {ELEMENT_CATALOG.filter((e) => e.category === cat).map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        className="element-card"
                        onMouseEnter={() =>
                          setHoveredPreview({
                            label: item.title,
                            kind:
                              item.kind === 'icon'
                                ? 'icon'
                                : item.kind === 'switch'
                                  ? 'switch'
                                  : item.kind === 'button'
                                    ? 'button'
                                    : 'generic',
                            icon: item.kind === 'icon' ? 'theme_auto' : undefined,
                          })
                        }
                        onMouseLeave={() => setHoveredPreview(null)}
                        onFocus={() =>
                          setHoveredPreview({
                            label: item.title,
                            kind:
                              item.kind === 'icon'
                                ? 'icon'
                                : item.kind === 'switch'
                                  ? 'switch'
                                  : item.kind === 'button'
                                    ? 'button'
                                    : 'generic',
                            icon: item.kind === 'icon' ? 'theme_auto' : undefined,
                          })
                        }
                        onClick={() => {
                          onSelect(createBlockByKind(item.kind, placement), placement);
                          onClose();
                        }}
                      >
                        <span className="element-icon-box">
                          <ElementIcon kind={item.kind} size={34} />
                        </span>
                        <div className="element-card-text">
                          <strong>{item.title}</strong>
                          <span>{item.description}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>

          {/* Right Pane: Live Interactive Dummy Phone Placement Preview */}
          <DummyPhonePlacementPreview
            placement={placement}
            onSelectPlacement={setPlacement}
            hoveredPreview={hoveredPreview}
          />
        </div>
      </div>
    </div>
  );
}
