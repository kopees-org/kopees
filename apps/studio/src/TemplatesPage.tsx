import React, { useMemo, useState } from 'react';
import { PageTitle } from './shell/PageTitle';
import { FLOW_TEMPLATES, type FlowTemplate } from '@kopees/mcp/templates';
import { getDevicePreset } from './devices';
import { IconPlus } from './icons';
import { PhonePreview } from './PhonePreview';

interface TemplatesPageProps {
  /** Makes a new flow from the template. The flow in the editor isn't touched. */
  onUseTemplate: (template: FlowTemplate) => Promise<void>;
  /** Makes a new flow with one empty screen. */
  onStartBlank: () => Promise<void>;
  onContinueEditing: () => void;
}

const CATEGORIES = [
  'All',
  'Health',
  'Food',
  'Money',
  'Learning',
  'Lifestyle',
  'Work',
] as const;

export function TemplatesPage({
  onUseTemplate,
  onStartBlank,
  onContinueEditing,
}: TemplatesPageProps) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [query, setQuery] = useState('');
  /** The template a flow is being made from, or 'blank'. */
  const [creating, setCreating] = useState<string | null>(null);
  const create = async (key: string, run: () => Promise<void>) => {
    setCreating(key);
    await run();
    setCreating(null);
  };
  const previewDevice = useMemo(() => getDevicePreset('iphone-16'), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FLOW_TEMPLATES.filter((tpl) => {
      if (category !== 'All' && tpl.category !== category) return false;
      if (!q) return true;
      return (
        tpl.kind.toLowerCase().includes(q) ||
        tpl.appName.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.highlights.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  return (
    <main id="studio-main" className="templates-page">
      {/* Hero Banner */}
      <section className="tpl-hero">
        <div className="tpl-hero-copy">
          <PageTitle className="tpl-title">Templates</PageTitle>
          <p className="tpl-subtitle">
            Pick the one closest to your app, then change the words, colors and questions. The app
            names are made up, and every template comes in light and dark.
          </p>
        </div>

        <div className="tpl-hero-actions">
          <button type="button" className="primary-btn lg" disabled={creating !== null} onClick={() => void create('blank', onStartBlank)}>
            <IconPlus size={14} />
            <span>{creating === 'blank' ? 'Creating…' : 'Start Blank Flow'}</span>
          </button>
          <button type="button" className="secondary-btn" onClick={onContinueEditing}>
            Resume Current Studio →
          </button>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <div className="tpl-toolbar">
        <div className="tpl-cats" role="tablist" aria-label="Template Categories">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              className={`tpl-cat-btn ${category === cat ? 'active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="tpl-search-wrap">
          <label htmlFor="tpl-search" className="sr-only">
            Search templates
          </label>
          <input
            id="tpl-search"
            type="search"
            autoComplete="off"
            placeholder="Search fitness, budgeting, reminders…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Template Cards Grid */}
      <section className="tpl-grid" aria-label="Onboarding Flow Templates">
        {filtered.map((tpl) => {
          const firstScreen = tpl.flow.screens[0];
          const secondScreen = tpl.flow.screens[1];

          return (
            <article key={tpl.key} className="tpl-card">
              {/* Dual Live Phone Preview Strip */}
              {/* A picture: the card's text is what screen readers get. */}
              <div className="tpl-preview-stage" aria-hidden="true" inert>
                {firstScreen && (
                  <div className="tpl-mini-phone primary" style={{ pointerEvents: 'none' }}>
                    <PhonePreview
                      flow={tpl.flow}
                      device={previewDevice}
                      scale={0.34}
                      selectedScreenId={firstScreen.id}
                      interactive={false}
                      resetSignal={0}
                    />
                  </div>
                )}
                {secondScreen && (
                  <div className="tpl-mini-phone secondary" style={{ pointerEvents: 'none' }}>
                    <PhonePreview
                      flow={tpl.flow}
                      device={previewDevice}
                      scale={0.31}
                      selectedScreenId={secondScreen.id}
                      interactive={false}
                      resetSignal={0}
                    />
                  </div>
                )}
              </div>

              {/* Card Metadata */}
              <div className="tpl-card-body">
                <div className="tpl-card-header">
                  <div className="tpl-app-id">
                    <span
                      className="tpl-app-dot"
                      style={{ background: tpl.flow.theme.accent }}
                      aria-hidden="true"
                    />
                    <h3>{tpl.kind}</h3>
                  </div>
                  <span className="tpl-screen-count tabular">
                    {tpl.flow.screens.length} screens
                  </span>
                </div>

                <p className="tpl-card-tagline">{tpl.description}</p>

                <div className="tpl-pattern-tags">
                  {tpl.highlights.map((pattern) => (
                    <span key={pattern} className="tpl-pattern-pill">
                      {pattern}
                    </span>
                  ))}
                </div>

                <div className="tpl-card-footer">
                  <span className="tpl-category-label">{tpl.category}</span>
                  <button
                    type="button"
                    className="primary-btn"
                    aria-label={`Use Template: ${tpl.kind}`}
                    disabled={creating !== null}
                    onClick={() => void create(tpl.key, () => onUseTemplate(tpl))}
                  >
                    {creating === tpl.key ? 'Creating…' : 'Use Template'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>
      {filtered.length === 0 && (
        <p className="tpl-empty" role="status">
          No template matches. Try another word, or start with a blank flow.
        </p>
      )}
    </main>
  );
}
