import React, { useMemo, useState } from 'react';
import { PageTitle } from './shell/PageTitle';
import type { Flow } from '@kopees/core';
import { APP_ONBOARDING_TEMPLATES, type AppOnboardingTemplate } from './appTemplates';
import { getDevicePreset } from './devices';
import { IconPlus } from './icons';
import { PhonePreview } from './PhonePreview';

interface TemplatesPageProps {
  activeFlowId: string;
  onUseTemplate: (template: AppOnboardingTemplate) => void;
  onStartBlank: () => void;
  onContinueEditing: () => void;
}

const CATEGORIES = [
  'All',
  'Health & AI',
  'Food & Lifestyle',
  'Education',
  'Creator & AI Tools',
  'SaaS & Productivity',
] as const;

export function TemplatesPage({
  activeFlowId,
  onUseTemplate,
  onStartBlank,
  onContinueEditing,
}: TemplatesPageProps) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [query, setQuery] = useState('');
  const previewDevice = useMemo(() => getDevicePreset('iphone-16'), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return APP_ONBOARDING_TEMPLATES.filter((tpl) => {
      if (category !== 'All' && tpl.category !== category) return false;
      if (!q) return true;
      return (
        tpl.appName.toLowerCase().includes(q) ||
        tpl.tagline.toLowerCase().includes(q) ||
        tpl.patterns.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  return (
    <main id="studio-main" className="templates-page">
      {/* Hero Banner */}
      <section className="tpl-hero">
        <div className="tpl-hero-copy">
          <span className="tpl-eyebrow">REAL-WORLD ONBOARDING PLAYBOOKS</span>
          <PageTitle className="tpl-title">Templates</PageTitle>
          <p className="tpl-subtitle">
            Every template is fully composable—tap any title, subtext, full-screen photo, 3D icon,
            quiz option, or branch to customize and publish OTA to React Native &amp; Expo.
          </p>
        </div>

        <div className="tpl-hero-actions">
          <button type="button" className="primary-btn lg" onClick={onStartBlank}>
            <IconPlus size={14} />
            <span>Start Blank Flow</span>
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
            placeholder="Search Cal AI, ReciMe, Headway, Linear…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Template Cards Grid */}
      <section className="tpl-grid" aria-label="Onboarding Flow Templates">
        {filtered.map((tpl, idx) => {
          const firstScreen = tpl.flow.screens[0];
          const secondScreen = tpl.flow.screens[1];
          const isCurrent = tpl.flow.id === activeFlowId;
          const spotlightClass =
            idx === 0 ? 'spotlight-violet' : idx === 3 ? 'spotlight-orange' : '';

          return (
            <article key={tpl.id} className={`tpl-card ${spotlightClass ? 'has-spotlight' : ''}`}>
              {/* Dual Live Phone Preview Strip */}
              {/* A picture: the card's text is what screen readers get. */}
              <div className={`tpl-preview-stage ${spotlightClass}`} aria-hidden="true" inert>
                {firstScreen && (
                  <div className="tpl-mini-phone primary" style={{ pointerEvents: 'none' }}>
                    <PhonePreview
                      flow={tpl.flow as Flow}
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
                      flow={tpl.flow as Flow}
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
                      style={{ background: tpl.accentColor }}
                      aria-hidden="true"
                    />
                    <h3>{tpl.appName}</h3>
                  </div>
                  <span className="tpl-screen-count tabular">
                    {tpl.flow.screens.length} screens
                  </span>
                </div>

                <p className="tpl-card-tagline">{tpl.tagline}</p>

                <div className="tpl-pattern-tags">
                  {tpl.patterns.map((pattern) => (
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
                    onClick={() => onUseTemplate(tpl)}
                  >
                    {isCurrent ? 'Open in Studio' : 'Use Template'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
