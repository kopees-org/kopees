import React, { useMemo } from 'react';
import { resolveFlowTheme, type ColorMode, type Flow } from '@kopees/core';
import type { SavedColorStyle } from './colorMath';
import { collectColorAssets, collectMediaAssets, mediaKindLabel, type MediaAsset } from './flowAssets';
import { BrandSection, type BrandSectionProps } from './BrandSection';
import { matchesQuery } from './panelLayout';

export interface AssetsPanelProps extends Omit<BrandSectionProps, 'query'> {
  flow: Flow;
  colorMode: ColorMode;
  query: string;
  /** Select the screen (and block) that uses a media item. */
  onSelectMedia: (asset: MediaAsset) => void;
  /** Copy a color value; the caller reports the result. */
  onCopyColor: (label: string, value: string) => void;
  /** User-saved color styles from Color Picker v2. */
  savedStyles?: SavedColorStyle[];
  onDeleteStyle?: (id: string) => void;
}

/** The left panel's Assets tab: the team's own files, media used in the flow, theme colors, and saved color styles. */
export function AssetsPanel({
  flow,
  colorMode,
  query,
  onSelectMedia,
  onCopyColor,
  savedStyles = [],
  onDeleteStyle,
  onAddBrandAsset,
  onBrandBackground,
  onOpeningSound,
  onUseFont,
}: AssetsPanelProps) {
  const media = useMemo(() => collectMediaAssets(flow), [flow]);
  const colors = useMemo(() => collectColorAssets(resolveFlowTheme(flow, colorMode)), [flow, colorMode]);

  const shownMedia = media.filter((a) => matchesQuery(`${a.label} ${mediaKindLabel(a.kind)} ${a.screenName}`, query));
  const shownColors = colors.filter((c) => matchesQuery(`${c.label} ${c.value}`, query));
  const shownSaved = savedStyles.filter((s) => matchesQuery(`${s.name} ${s.color}`, query));

  return (
    <div className="assets-panel">
      <BrandSection query={query} onAddBrandAsset={onAddBrandAsset} onBrandBackground={onBrandBackground} onOpeningSound={onOpeningSound} onUseFont={onUseFont} />

      <section aria-labelledby="assets-media-title">
        <h3 id="assets-media-title" className="assets-section-title">
          Media <span className="count-badge tabular">{shownMedia.length}</span>
        </h3>
        {shownMedia.length === 0 ? (
          <p className="assets-empty">{query ? 'No media matches.' : 'No media in this flow yet.'}</p>
        ) : (
          <ul className="assets-list">
            {shownMedia.map((asset) => (
              <li key={asset.key}>
                <button type="button" className="asset-row" onClick={() => onSelectMedia(asset)}>
                  <span className="asset-kind">{mediaKindLabel(asset.kind)}</span>
                  <span className="asset-label" translate="no">
                    {asset.label}
                  </span>
                  <span className="asset-where">{asset.screenName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="assets-colors-title">
        <h3 id="assets-colors-title" className="assets-section-title">
          Colors <span className="assets-mode">{colorMode === 'dark' ? 'Dark' : 'Light'}</span>
        </h3>
        {shownColors.length === 0 ? (
          <p className="assets-empty">No colors match.</p>
        ) : (
          <ul className="assets-list">
            {shownColors.map((color) => (
              <li key={color.token}>
                <button
                  type="button"
                  className="asset-row"
                  aria-label={`Copy ${color.label} ${color.value}`}
                  onClick={() => onCopyColor(color.label, color.value)}
                >
                  <span className="asset-swatch" style={{ background: color.value }} aria-hidden="true" />
                  <span className="asset-label">{color.label}</span>
                  <span className="asset-where tabular" translate="no">
                    {color.value}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {savedStyles.length > 0 && (
        <section aria-labelledby="assets-saved-styles-title">
          <h3 id="assets-saved-styles-title" className="assets-section-title">
            Saved styles <span className="count-badge tabular">{shownSaved.length}</span>
          </h3>
          {shownSaved.length === 0 ? (
            <p className="assets-empty">No saved styles match.</p>
          ) : (
            <ul className="assets-list">
              {shownSaved.map((style) => (
                <li key={style.id} className="asset-row-wrap">
                  <button
                    type="button"
                    className="asset-row"
                    aria-label={`Copy ${style.name} ${style.color}`}
                    onClick={() => onCopyColor(style.name, style.color)}
                  >
                    <span className="asset-swatch" style={{ background: style.color }} aria-hidden="true" />
                    <span className="asset-label">{style.name}</span>
                    <span className="asset-where tabular" translate="no">
                      {style.color}
                    </span>
                  </button>
                  {onDeleteStyle && (
                    <button
                      type="button"
                      className="cp-saved-remove"
                      aria-label={`Delete saved style ${style.name}`}
                      onClick={() => onDeleteStyle(style.id)}
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
