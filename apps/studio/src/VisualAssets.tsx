import React from 'react';
import type { Icon3DName, IllustrationName, Theme, VisualMedia } from '@kopees/core';

export const ICON_3D_CATALOG: Array<{
  name: Icon3DName;
  label: string;
  gradFrom: string;
  gradTo: string;
  accent: string;
}> = [
  { name: 'rocket', label: 'Rocket', gradFrom: '#4ADE80', gradTo: '#166534', accent: '#BBF7D0' },
  { name: 'shield', label: 'Shield', gradFrom: '#34D399', gradTo: '#065F46', accent: '#A7F3D0' },
  { name: 'sparkle', label: 'Sparkle', gradFrom: '#FBBF24', gradTo: '#B45309', accent: '#FEF08A' },
  { name: 'trophy', label: 'Trophy', gradFrom: '#F59E0B', gradTo: '#92400E', accent: '#FDE68A' },
  { name: 'bell', label: 'Bell', gradFrom: '#60A5FA', gradTo: '#1D4ED8', accent: '#BFDBFE' },
  { name: 'brain', label: 'Mind', gradFrom: '#C084FC', gradTo: '#6B21A8', accent: '#E9D5FF' },
  { name: 'flame', label: 'Streak', gradFrom: '#FB923C', gradTo: '#C2410C', accent: '#FED7AA' },
  { name: 'heart', label: 'Wellness', gradFrom: '#F472B6', gradTo: '#9D174D', accent: '#FBCFE8' },
  { name: 'compass', label: 'Compass', gradFrom: '#2DD4BF', gradTo: '#115E59', accent: '#99F6E4' },
  { name: 'crown', label: 'Pro Crown', gradFrom: '#FACC15', gradTo: '#A16207', accent: '#FEF9C3' },
  { name: 'chart', label: 'Growth', gradFrom: '#4ADE80', gradTo: '#15803D', accent: '#DCFCE7' },
  { name: 'lock', label: 'Privacy', gradFrom: '#94A3B8', gradTo: '#334155', accent: '#E2E8F0' },
];

export const ILLUSTRATION_CATALOG: Array<{ name: IllustrationName; label: string }> = [
  { name: 'focus_orbit', label: 'Focus Orbit' },
  { name: 'growth_wave', label: 'Growth Curve' },
  { name: 'calm_meadow', label: 'Calm Horizon' },
  { name: 'celebration_burst', label: 'Celebration' },
  { name: 'security_vault', label: 'Privacy Shield' },
  { name: 'roadmap_steps', label: 'Journey Path' },
];

export function Icon3DGraphic({ name, size = 76 }: { name: Icon3DName; size?: number }) {
  const meta = ICON_3D_CATALOG.find((item) => item.name === name) ?? ICON_3D_CATALOG[0]!;
  const uid = `icon3d-${name}-${size}`;

  const glyph = (() => {
    switch (name) {
      case 'rocket':
        return (
          <path
            d="M32 14c7 4 11 11 11 19l-5 5-4-2-4 4-4-4-4 2-5-5c0-8 4-15 11-19Z M32 24a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"
            fill="#fff"
            fillRule="evenodd"
          />
        );
      case 'shield':
        return (
          <path
            d="M32 14 19 20v11c0 9 5.5 16 13 19 7.5-3 13-10 13-19V20L32 14Zm-2 23-6-6 2.5-2.5L30 32l8.5-8.5L41 26l-11 11Z"
            fill="#fff"
          />
        );
      case 'sparkle':
        return (
          <path
            d="M32 12 36 26 50 30 36 34 32 48 28 34 14 30 28 26Z"
            fill="#fff"
          />
        );
      case 'trophy':
        return (
          <path
            d="M22 17h20v10a10 10 0 0 1-20 0V17Zm6 23h8v4h5v3H23v-3h5v-4Z"
            fill="#fff"
          />
        );
      case 'bell':
        return (
          <path
            d="M32 14a10 10 0 0 0-10 10v8l-3 5h26l-3-5v-8a10 10 0 0 0-10-10Zm-4 26a4 4 0 0 0 8 0h-8Z"
            fill="#fff"
          />
        );
      case 'brain':
        return (
          <path
            d="M25 18a6 6 0 0 1 7-2 6 6 0 0 1 7 2 7 7 0 0 1 4 12 6 6 0 0 1-4 10h-5V22h-4v18h-5a6 6 0 0 1-4-10 7 7 0 0 1 4-12Z"
            fill="#fff"
          />
        );
      case 'flame':
        return (
          <path
            d="M33 13c5 7 11 12 11 20a12 12 0 1 1-24 0c0-5 3-10 7-13 0 4 2 6 4 7 0-5 1-10 2-14Z"
            fill="#fff"
          />
        );
      case 'heart':
        return (
          <path
            d="M32 46s-14-8.5-14-18.5A8.5 8.5 0 0 1 32 22a8.5 8.5 0 0 1 14 5.5C46 37.5 32 46 32 46Z"
            fill="#fff"
          />
        );
      case 'compass':
        return (
          <path
            d="M32 14a18 18 0 1 0 0 36 18 18 0 0 0 0-36Zm6 12-4 10-10 4 4-10 10-4Z"
            fill="#fff"
            fillRule="evenodd"
          />
        );
      case 'crown':
        return (
          <path
            d="M16 42 19 22l9 7 4-11 4 11 9-7 3 20H16Z"
            fill="#fff"
          />
        );
      case 'chart':
        return (
          <path
            d="M17 42h6V31h-6v11Zm12 0h6V23h-6v19Zm12 0h6V16h-6v26Z"
            fill="#fff"
          />
        );
      case 'lock':
        return (
          <path
            d="M24 27v-5a8 8 0 1 1 16 0v5h3v18H21V27h3Zm4 0h8v-5a4 4 0 1 0-8 0v5Z"
            fill="#fff"
          />
        );
    }
  })();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="icon3d-svg"
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor={meta.gradFrom} />
          <stop offset="100%" stopColor={meta.gradTo} />
        </linearGradient>
        <linearGradient id={`${uid}-gloss`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="18" fill={`url(#${uid}-bg)`} />
      <rect
        x="5"
        y="5"
        width="54"
        height="54"
        rx="17"
        fill={`url(#${uid}-gloss)`}
        stroke={meta.accent}
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <ellipse cx="26" cy="14" rx="14" ry="5" fill="#FFFFFF" opacity="0.22" />
      <g opacity="0.96">{glyph}</g>
    </svg>
  );
}

export function IllustrationGraphic({
  name,
  height = 148,
  primary,
  accent,
}: {
  name: IllustrationName;
  height?: number;
  primary: string;
  accent: string;
}) {
  const width = Math.round(height * 1.75);
  const uid = `illu-${name}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 280 160"
      aria-hidden="true"
      className="illustration-svg"
    >
      <defs>
        <linearGradient id={`${uid}-g1`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.95" />
          <stop offset="100%" stopColor={primary} stopOpacity="0.95" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.32" />
          <stop offset="100%" stopColor={primary} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="8" y="8" width="264" height="144" rx="20" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)" />
      <circle cx="140" cy="80" r="68" fill={`url(#${uid}-glow)`} />

      {name === 'focus_orbit' && (
        <g>
          <ellipse cx="140" cy="80" rx="84" ry="30" fill="none" stroke={accent} strokeOpacity="0.35" strokeWidth="1.5" />
          <ellipse cx="140" cy="80" rx="52" ry="52" fill="none" stroke={primary} strokeOpacity="0.45" strokeDasharray="5 5" strokeWidth="1.5" />
          <circle cx="140" cy="80" r="24" fill={`url(#${uid}-g1)`} />
          <circle cx="216" cy="70" r="7" fill={accent} />
          <circle cx="72" cy="96" r="5" fill="#FFFFFF" opacity="0.85" />
          <path d="M132 80l5 5 11-11" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {name === 'growth_wave' && (
        <g>
          <path d="M36 120 Q 85 118, 120 84 T 242 36" fill="none" stroke={`url(#${uid}-g1)`} strokeWidth="5" strokeLinecap="round" />
          <path d="M36 120 Q 85 118, 120 84 T 242 36 L 242 132 L 36 132 Z" fill={`url(#${uid}-g1)`} opacity="0.16" />
          <circle cx="120" cy="84" r="6" fill="#FFFFFF" />
          <circle cx="242" cy="36" r="8" fill={accent} stroke="#FFFFFF" strokeWidth="2.5" />
        </g>
      )}

      {name === 'calm_meadow' && (
        <g>
          <circle cx="204" cy="48" r="18" fill={accent} opacity="0.7" />
          <path d="M16 116 Q 90 74, 162 106 T 264 96 L 264 148 L 16 148 Z" fill={primary} opacity="0.55" />
          <path d="M16 128 Q 112 96, 194 124 T 264 114 L 264 148 L 16 148 Z" fill={accent} opacity="0.35" />
        </g>
      )}

      {name === 'celebration_burst' && (
        <g>
          <rect x="112" y="54" width="56" height="56" rx="16" fill={`url(#${uid}-g1)`} />
          <path d="M130 82l7 7 15-16" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="76" cy="46" r="5" fill="#FBBF24" />
          <circle cx="206" cy="52" r="6" fill={accent} />
          <circle cx="88" cy="116" r="4" fill="#60A5FA" />
          <circle cx="196" cy="112" r="5" fill="#F472B6" />
          <path d="M140 24v12M190 78h14M76 78h14" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}

      {name === 'security_vault' && (
        <g>
          <path d="M140 28 190 48v34c0 28-20 48-50 56-30-8-50-28-50-56V48l50-20Z" fill={`url(#${uid}-g1)`} opacity="0.92" />
          <path d="M127 82l9 9 19-20" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {name === 'roadmap_steps' && (
        <g>
          <path d="M44 118 H 116 V 78 H 184 V 42 H 238" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="44" cy="118" r="8" fill={primary} stroke="#fff" strokeWidth="2" />
          <circle cx="116" cy="78" r="8" fill={primary} stroke="#fff" strokeWidth="2" />
          <circle cx="184" cy="42" r="8" fill={accent} stroke="#fff" strokeWidth="2" />
          <circle cx="238" cy="42" r="10" fill={accent} />
        </g>
      )}
    </svg>
  );
}

export function MediaRenderer({
  media,
  theme,
}: {
  media: VisualMedia;
  theme: Theme;
}) {
  switch (media.kind) {
    case 'emoji':
      return (
        <div className="phone-emoji" aria-hidden="true">
          {media.value}
        </div>
      );

    case 'icon3d':
      return <Icon3DGraphic name={media.name} size={media.size} />;

    case 'illustration':
      return (
        <IllustrationGraphic
          name={media.name}
          height={media.height}
          primary={theme.primary}
          accent={theme.accent}
        />
      );

    case 'image_url':
      return (
        <div className="media-img-wrap" style={{ width: media.width, maxWidth: '100%' }}>
          <img
            src={media.url}
            alt={media.alt}
            width={media.width}
            height={media.height}
            loading="lazy"
            style={{
              width: '100%',
              height: media.height,
              objectFit: media.fit,
              borderRadius: theme.radius,
              display: 'block',
            }}
          />
          {media.cacheWithNextImage && (
            <span className="media-chip" translate="no">
              Next.js Cached
            </span>
          )}
        </div>
      );

    case 'device_asset':
      return (
        <div
          className="media-asset-card"
          style={{
            width: Math.min(media.width, 320),
            height: media.height,
            borderRadius: theme.radius,
            backgroundColor: theme.surface,
            borderColor: theme.border,
          }}
        >
          <span className="media-asset-tag" style={{ color: theme.accent }} translate="no">
            LOCAL DEVICE ASSET
          </span>
          <code className="media-asset-path" translate="no">
            {media.assetKey}
          </code>
          <span className="media-asset-hint" style={{ color: theme.textSecondary }}>
            Resolved natively from app bundle
          </span>
        </div>
      );

    case 'lottie_url':
    case 'lottie_asset':
      return (
        <div
          className="media-lottie-card"
          style={{
            height: media.height,
            borderRadius: theme.radius,
            backgroundColor: theme.surface,
            borderColor: theme.primary,
          }}
        >
          <div className="lottie-orb" style={{ background: theme.primary }} aria-hidden="true">
            <div className="lottie-orb-inner" style={{ background: theme.accent }} />
          </div>
          <span className="media-asset-tag" style={{ color: theme.accent }} translate="no">
            LOTTIE · {media.kind === 'lottie_url' ? 'REMOTE URL' : 'DEVICE BUNDLE'}
          </span>
          <code className="media-asset-path" translate="no">
            {media.kind === 'lottie_url' ? media.url : media.assetKey}
          </code>
          <span className="media-asset-hint" style={{ color: theme.textSecondary }}>
            {media.loop ? 'Looping' : 'Once'} · {media.speed}x speed
          </span>
        </div>
      );
  }
}
