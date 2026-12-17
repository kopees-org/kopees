import React, { useEffect } from 'react';
import type { Block, Screen } from '@kopees/core';

export type ScreenTemplateKind =
  | 'blank'
  | 'hero'
  | 'media_showcase'
  | 'feature_list'
  | 'quiz_single'
  | 'quiz_multi'
  | 'text_input'
  | 'social_proof'
  | 'comparison'
  | 'loader'
  | 'permission'
  | 'paywall_handoff';

interface ScreenTemplateDef {
  kind: ScreenTemplateKind;
  category: 'Welcome & Visuals' | 'Interactive & Quiz' | 'Trust & Conversion' | 'System & Handoff';
  title: string;
  description: string;
  tag: string;
}

export const SCREEN_TEMPLATES: ScreenTemplateDef[] = [
  {
    kind: 'hero',
    category: 'Welcome & Visuals',
    title: 'Hero Welcome',
    description: 'Composed of separate Badge, 3D Icon, Heading, and Subtext layers.',
    tag: 'Entry',
  },
  {
    kind: 'media_showcase',
    category: 'Welcome & Visuals',
    title: '3D / Lottie Showcase',
    description: 'Illustration or Lottie layer paired with editable badge, title, and subtext.',
    tag: 'Media',
  },
  {
    kind: 'blank',
    category: 'Welcome & Visuals',
    title: 'Blank Custom Canvas',
    description: 'Start from a clean heading & subtext and compose any elements you want.',
    tag: 'Custom',
  },
  {
    kind: 'quiz_single',
    category: 'Interactive & Quiz',
    title: 'Single-Choice Quiz',
    description: 'Independent Heading + Subtext + One-tap option cards for branching.',
    tag: 'Branching',
  },
  {
    kind: 'quiz_multi',
    category: 'Interactive & Quiz',
    title: 'Multi-Select Quiz',
    description: 'Independent Heading + Subtext + Multi-choice checklist cards.',
    tag: 'Personalize',
  },
  {
    kind: 'text_input',
    category: 'Interactive & Quiz',
    title: 'Name / Text Input',
    description: 'Capture first name or goal for {{answers.name}} dynamic personalization.',
    tag: 'Input',
  },
  {
    kind: 'feature_list',
    category: 'Trust & Conversion',
    title: 'Feature Checklist',
    description: 'Editable heading, subtext, and structured benefit cards.',
    tag: 'Value',
  },
  {
    kind: 'social_proof',
    category: 'Trust & Conversion',
    title: 'Social Proof & Reviews',
    description: 'App Store star rating badge and member testimonial cards.',
    tag: 'Trust',
  },
  {
    kind: 'comparison',
    category: 'Trust & Conversion',
    title: 'Before vs. After',
    description: 'Side-by-side transformation card showing life with your app.',
    tag: 'Lift',
  },
  {
    kind: 'loader',
    category: 'System & Handoff',
    title: 'Personalizing Loader',
    description: 'Illustration + Heading + timed animated checklist steps.',
    tag: 'Anticipation',
  },
  {
    kind: 'permission',
    category: 'System & Handoff',
    title: 'System Permission',
    description: '3D Bell + Heading + Subtext + native Push / ATT / Location prompt.',
    tag: 'OS Native',
  },
  {
    kind: 'paywall_handoff',
    category: 'System & Handoff',
    title: 'Trial Timeline Handoff',
    description: 'Transparent 7-day trial timeline that triggers RevenueCat or Superwall.',
    tag: 'Paywall',
  },
];

export function createScreenFromTemplate(kind: ScreenTemplateKind): Screen {
  const s = Date.now().toString(36).slice(-4);
  const id = `${kind}_${s}`;

  const blocksMap: Record<ScreenTemplateKind, Block[]> = {
    blank: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Your Custom Screen',
        fontSize: 26,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Use “+ Add Element” in the Layers panel to drop in 3D icons, quizzes, buttons, or Lottie animations.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.48,
      },
    ],
    hero: [
      { id: `bg_${s}`, type: 'badge', text: 'WELCOME', align: 'center' },
      { id: `md_${s}`, type: 'media', media: { kind: 'icon3d', name: 'sparkle', size: 80 }, align: 'center' },
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Design habits that actually stick',
        fontSize: 26,
        fontWeight: '700',
        align: 'center',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Take 30 seconds to personalize your daily experience.',
        fontSize: 15,
        fontWeight: '400',
        align: 'center',
        lineHeight: 1.48,
      },
    ],
    media_showcase: [
      {
        id: `md_${s}`,
        type: 'media',
        media: { kind: 'illustration', name: 'growth_wave', height: 150 },
        align: 'center',
      },
      { id: `bg_${s}`, type: 'badge', text: 'SMART ENGINE', align: 'center' },
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'See measurable progress in 7 days',
        fontSize: 25,
        fontWeight: '700',
        align: 'center',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Swap this layer for a 3D icon, Lottie file, Next.js cached URL, or local device asset.',
        fontSize: 15,
        fontWeight: '400',
        align: 'center',
        lineHeight: 1.48,
      },
    ],
    feature_list: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Everything built for calm momentum',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Designed around what actually helps you finish.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.45,
      },
      {
        id: `fl_${s}`,
        type: 'feature_list',
        items: [
          { id: 'f1', icon: '✦', title: 'Zero-friction daily rituals', description: 'Start any session in under 3 seconds.' },
          { id: 'f2', icon: '◎', title: 'Adaptive smart pacing', description: 'Automatically adjusts to your energy levels.' },
          { id: 'f3', icon: '↗', title: 'Clear weekly insights', description: 'See hours reclaimed without noisy charts.' },
        ],
      },
    ],
    quiz_single: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'What brings you here today?',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Pick the closest match so we can personalize your plan.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.45,
      },
      {
        id: `qs_${s}`,
        type: 'quiz_single',
        answerKey: `choice_${s}`,
        required: true,
        autoAdvance: false,
        options: [
          { id: 'opt_1', label: 'Build better daily habits', subtitle: 'Stay consistent without burnout', emoji: '🌿' },
          { id: 'opt_2', label: 'Get more done in less time', subtitle: 'Protect deep work hours', emoji: '🚀' },
          { id: 'opt_3', label: 'Feel calmer & less scattered', subtitle: 'Reduce digital noise', emoji: '🎯' },
        ],
      },
    ],
    quiz_multi: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Which areas matter most to you?',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Select all that apply.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.45,
      },
      {
        id: `qm_${s}`,
        type: 'quiz_multi',
        answerKey: `topics_${s}`,
        minSelect: 1,
        options: [
          { id: 'morning', label: 'Morning focus ritual', emoji: '☀️' },
          { id: 'deep_work', label: 'Deep work sprints', emoji: '🎯' },
          { id: 'sleep', label: 'Evening wind-down', emoji: '🌙' },
          { id: 'tracking', label: 'Weekly progress streaks', emoji: '🔥' },
        ],
      },
    ],
    text_input: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'What should we call you?',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'We use this to personalize your greetings and reminders.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.45,
      },
      {
        id: `ti_${s}`,
        type: 'text_input',
        answerKey: 'name',
        placeholder: 'First name…',
        required: false,
      },
    ],
    social_proof: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Trusted by people who value their time',
        fontSize: 24,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `sp_${s}`,
        type: 'social_proof',
        rating: 4.9,
        ratingCountLabel: '10,800+ ratings',
        testimonials: [
          { author: 'Elena V.', role: 'Founder', quote: 'Replaced three cluttered apps on my home screen.' },
          { author: 'Marcus T.', role: 'Engineer', quote: 'The onboarding nailed my schedule on day one.' },
        ],
      },
    ],
    comparison: [
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Your week, transformed',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `cmp_${s}`,
        type: 'comparison',
        beforeLabel: 'Before',
        afterLabel: 'With App',
        rows: [
          { id: 'c1', metric: 'Deep focus per day', before: '45 min', after: '2h 40m' },
          { id: 'c2', metric: 'Phone pickups', before: '88 / day', after: '26 / day' },
          { id: 'c3', metric: 'End-of-day clarity', before: 'Drained', after: 'Calm & done' },
        ],
      },
    ],
    loader: [
      {
        id: `md_${s}`,
        type: 'media',
        media: { kind: 'illustration', name: 'focus_orbit', height: 128 },
        align: 'center',
      },
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Building your custom plan…',
        fontSize: 23,
        fontWeight: '700',
        align: 'center',
        lineHeight: 1.22,
      },
      {
        id: `ld_${s}`,
        type: 'loader',
        steps: [
          'Analyzing your answers',
          'Selecting optimal session cadence',
          'Finalizing your starter plan',
        ],
        durationMs: 2800,
        autoAdvance: true,
      },
    ],
    permission: [
      {
        id: `md_${s}`,
        type: 'media',
        media: { kind: 'icon3d', name: 'bell', size: 76 },
        align: 'center',
      },
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'Never miss your focus window',
        fontSize: 25,
        fontWeight: '700',
        align: 'center',
        lineHeight: 1.2,
      },
      {
        id: `sub_${s}`,
        type: 'subtext',
        text: 'Turn on gentle reminders. Zero marketing spam, ever.',
        fontSize: 15,
        fontWeight: '400',
        align: 'center',
        lineHeight: 1.48,
      },
      {
        id: `pm_${s}`,
        type: 'permission',
        permissionType: 'push',
        allowLabel: 'Enable Reminders',
        skipLabel: 'Maybe later',
      },
    ],
    paywall_handoff: [
      { id: `bg_${s}`, type: 'badge', text: '7-DAY FREE TRIAL', align: 'left' },
      {
        id: `h_${s}`,
        type: 'heading',
        text: 'How your free trial works',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: `pw_${s}`,
        type: 'paywall_handoff',
        offeringKey: 'default_annual',
        timeline: [
          { id: 't1', day: 'Today', title: 'Instant full access', subtitle: 'Start your personalized plan immediately.' },
          { id: 't2', day: 'Day 5', title: 'Trial reminder', subtitle: 'We alert you 48 hours before renewal.' },
          { id: 't3', day: 'Day 7', title: 'Trial ends', subtitle: 'Cancel anytime in one tap.' },
        ],
      },
    ],
  };

  const titleByKind = SCREEN_TEMPLATES.find((t) => t.kind === kind)?.title ?? 'New Screen';

  return {
    id,
    name: titleByKind,
    showProgress: kind !== 'hero',
    showBack: true,
    skipAllowed: kind === 'text_input' || kind === 'permission',
    contentAlign: 'center',
    contentGap: 12,
    animation: { transition: 'slide_left', durationMs: 260, easing: 'ease_out' },
    ctaLabel: kind === 'paywall_handoff' ? 'Start Free Trial' : 'Continue',
    hideCta: kind === 'permission' || kind === 'loader',
    blocks: blocksMap[kind],
    next: [],
  };
}

function WireframeThumb({ kind }: { kind: ScreenTemplateKind }) {
  return (
    <div className={`wf-thumb wf-${kind}`} aria-hidden="true">
      {kind === 'blank' && (
        <>
          <div className="wf-line w-65" />
          <div className="wf-line w-50 muted" />
          <div className="wf-card" style={{ borderStyle: 'dashed' }} />
        </>
      )}
      {kind === 'hero' && (
        <>
          <div className="wf-circle accent" />
          <div className="wf-line w-80" />
          <div className="wf-line w-60 muted" />
          <div className="wf-btn" />
        </>
      )}
      {kind === 'media_showcase' && (
        <>
          <div className="wf-media-box" />
          <div className="wf-line w-75" />
          <div className="wf-line w-50 muted" />
        </>
      )}
      {kind === 'feature_list' && (
        <>
          <div className="wf-line w-65" />
          <div className="wf-row"><span className="wf-dot" /><span className="wf-line w-75" /></div>
          <div className="wf-row"><span className="wf-dot" /><span className="wf-line w-65" /></div>
          <div className="wf-row"><span className="wf-dot" /><span className="wf-line w-70" /></div>
        </>
      )}
      {(kind === 'quiz_single' || kind === 'quiz_multi') && (
        <>
          <div className="wf-line w-75" />
          <div className="wf-card active" />
          <div className="wf-card" />
          <div className="wf-card" />
        </>
      )}
      {kind === 'text_input' && (
        <>
          <div className="wf-line w-70" />
          <div className="wf-input" />
          <div className="wf-btn" />
        </>
      )}
      {kind === 'social_proof' && (
        <>
          <div className="wf-stars">★★★★★</div>
          <div className="wf-card tall" />
          <div className="wf-card" />
        </>
      )}
      {kind === 'comparison' && (
        <>
          <div className="wf-line w-60" />
          <div className="wf-cols">
            <div className="wf-col" />
            <div className="wf-col accent" />
          </div>
        </>
      )}
      {kind === 'loader' && (
        <>
          <div className="wf-ring" />
          <div className="wf-line w-65" />
          <div className="wf-line w-50 muted" />
        </>
      )}
      {kind === 'permission' && (
        <>
          <div className="wf-circle accent" />
          <div className="wf-line w-65" />
          <div className="wf-btn" />
          <div className="wf-line w-35 muted" />
        </>
      )}
      {kind === 'paywall_handoff' && (
        <>
          <div className="wf-row"><span className="wf-dot accent" /><span className="wf-line w-70" /></div>
          <div className="wf-row"><span className="wf-dot accent" /><span className="wf-line w-60" /></div>
          <div className="wf-row"><span className="wf-dot" /><span className="wf-line w-65" /></div>
          <div className="wf-btn" />
        </>
      )}
    </div>
  );
}

export function AddScreenModal({
  open,
  contextHint,
  onClose,
  onSelect,
}: {
  open: boolean;
  contextHint?: string;
  onClose: () => void;
  onSelect: (kind: ScreenTemplateKind) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const categories = [
    'Welcome & Visuals',
    'Interactive & Quiz',
    'Trust & Conversion',
    'System & Handoff',
  ] as const;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-panel gallery-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-screen-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="add-screen-title">
              {contextHint ? 'Insert Screen on Connection' : 'Add Onboarding Screen'}
            </h2>
            <p className="modal-sub">
              {contextHint
                ? contextHint
                : 'Every template is composed of independent layers—you can move, edit, remove, or add new elements freely after creating it.'}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close screen gallery"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="gallery-body">
          {categories.map((cat) => (
            <section key={cat} className="gallery-section">
              <h3 className="gallery-cat-title">{cat}</h3>
              <div className="gallery-grid">
                {SCREEN_TEMPLATES.filter((t) => t.category === cat).map((tpl) => (
                  <button
                    key={tpl.kind}
                    type="button"
                    className="gallery-card"
                    onClick={() => {
                      onSelect(tpl.kind);
                      onClose();
                    }}
                  >
                    <WireframeThumb kind={tpl.kind} />
                    <div className="gallery-card-info">
                      <div className="gallery-card-top">
                        <strong>{tpl.title}</strong>
                        <span className="gallery-tag">{tpl.tag}</span>
                      </div>
                      <p>{tpl.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
