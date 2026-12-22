import React, { useId } from 'react';
import {
  ICON_3D_COLORS,
  ILLUSTRATION_HEIGHT,
  ILLUSTRATION_SHAPES,
  ILLUSTRATION_WIDTH,
  darkerAccent,
  type Icon3DName,
  type IllustrationName,
  type Theme,
  type VisualMedia,
} from '@kopees/core';

export const ICON_3D_CATALOG: Array<{ name: Icon3DName; label: string }> = [
  { name: 'rocket', label: 'Rocket' },
  { name: 'shield', label: 'Shield' },
  { name: 'sparkle', label: 'Sparkle' },
  { name: 'trophy', label: 'Trophy' },
  { name: 'bell', label: 'Bell' },
  { name: 'brain', label: 'Mind' },
  { name: 'flame', label: 'Streak' },
  { name: 'heart', label: 'Wellness' },
  { name: 'compass', label: 'Compass' },
  { name: 'crown', label: 'Pro Crown' },
  { name: 'chart', label: 'Growth' },
  { name: 'lock', label: 'Privacy' },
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
  const colors = ICON_3D_COLORS[name];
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
          <stop offset="0%" stopColor={colors.from} />
          <stop offset="100%" stopColor={colors.to} />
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
        stroke={colors.edge}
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
  const blend = `illu-${useId()}`;
  const color = (c: string | undefined) =>
    c === 'primary' ? primary : c === 'accent' ? accent : c === 'blend' ? `url(#${blend})` : (c ?? 'none');

  return (
    <svg
      width={Math.round((height * ILLUSTRATION_WIDTH) / ILLUSTRATION_HEIGHT)}
      height={height}
      viewBox={`0 0 ${ILLUSTRATION_WIDTH} ${ILLUSTRATION_HEIGHT}`}
      aria-hidden="true"
      className="illustration-svg"
      style={{ borderRadius: (20 * height) / ILLUSTRATION_HEIGHT }}
    >
      <defs>
        <linearGradient id={blend} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={accent} />
          <stop offset="100%" stopColor={darkerAccent(accent)} />
        </linearGradient>
      </defs>
      {ILLUSTRATION_SHAPES[name].map((shape, i) => {
        if (shape.kind === 'line') {
          return (
            <polyline
              key={i}
              points={shape.points.join(' ')}
              fill="none"
              stroke={color(shape.color)}
              strokeWidth={shape.width}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={shape.opacity}
            />
          );
        }
        const look = {
          fill: color(shape.fill),
          stroke: color(shape.stroke),
          strokeWidth: shape.strokeWidth,
          opacity: shape.opacity,
        };
        return shape.kind === 'oval' ? (
          <ellipse key={i} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} {...look} />
        ) : (
          <rect
            key={i}
            x={shape.x}
            y={shape.y}
            width={shape.width}
            height={shape.height}
            rx={shape.radius}
            transform={`rotate(${shape.rotate ?? 0} ${shape.x + shape.width / 2} ${shape.y + shape.height / 2})`}
            {...look}
          />
        );
      })}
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
