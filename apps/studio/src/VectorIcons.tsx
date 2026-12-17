import React from 'react';
import type { ColorMode, VectorIconName } from '@kopees/core';

export const VECTOR_ICON_CATALOG: Array<{ name: VectorIconName; label: string }> = [
  { name: 'theme_auto', label: 'Auto Theme (☀/☾)' },
  { name: 'sun', label: 'Sun (Light)' },
  { name: 'moon', label: 'Moon (Dark)' },
  { name: 'arrow_right', label: 'Arrow Next' },
  { name: 'arrow_left', label: 'Arrow Back' },
  { name: 'chevron_right', label: 'Chevron Right' },
  { name: 'chevron_left', label: 'Chevron Left' },
  { name: 'skip_forward', label: 'Skip Forward' },
  { name: 'close', label: 'Close (×)' },
  { name: 'check', label: 'Check' },
  { name: 'bell', label: 'Bell' },
  { name: 'sparkles', label: 'Sparkles' },
  { name: 'star', label: 'Star' },
  { name: 'heart', label: 'Heart' },
  { name: 'shield', label: 'Shield' },
  { name: 'lock', label: 'Lock' },
  { name: 'settings', label: 'Settings' },
  { name: 'info', label: 'Info' },
  { name: 'help', label: 'Help' },
  { name: 'user', label: 'Profile' },
  { name: 'home', label: 'Home' },
  { name: 'bolt', label: 'Bolt' },
  { name: 'flame', label: 'Streak' },
  { name: 'globe', label: 'Globe' },
  { name: 'eye', label: 'View' },
  { name: 'share', label: 'Share' },
];

export function VectorIcon({
  name,
  size = 18,
  color = 'currentColor',
  colorMode = 'dark',
}: {
  name: VectorIconName;
  size?: number;
  color?: string;
  colorMode?: ColorMode;
}) {
  const effective: VectorIconName =
    name === 'theme_auto' ? (colorMode === 'dark' ? 'sun' : 'moon') : name;

  const content = (() => {
    switch (effective) {
      case 'sun':
        return (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </>
        );
      case 'moon':
        return <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />;
      case 'arrow_right':
        return <path d="M5 12h14m-6-6 6 6-6 6" />;
      case 'arrow_left':
        return <path d="M19 12H5m6 6-6-6 6-6" />;
      case 'chevron_right':
        return <path d="m9 18 6-6-6-6" />;
      case 'chevron_left':
        return <path d="m15 18-6-6 6-6" />;
      case 'skip_forward':
        return (
          <>
            <polygon points="5 4 15 12 5 20 5 4" />
            <line x1="19" y1="5" x2="19" y2="19" />
          </>
        );
      case 'close':
        return <path d="M18 6 6 18M6 6l12 12" />;
      case 'check':
        return <path d="M20 6 9 17l-5-5" />;
      case 'bell':
        return (
          <>
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </>
        );
      case 'sparkles':
        return (
          <>
            <path d="M12 3l1.8 4.8L18.5 9.5l-4.7 1.7L12 16l-1.8-4.8L5.5 9.5l4.7-1.7L12 3Z" />
            <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
          </>
        );
      case 'star':
        return (
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        );
      case 'heart':
        return (
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z" />
        );
      case 'shield':
        return <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />;
      case 'lock':
        return (
          <>
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </>
        );
      case 'settings':
        return (
          <>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </>
        );
      case 'info':
        return (
          <>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </>
        );
      case 'help':
        return (
          <>
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </>
        );
      case 'user':
        return (
          <>
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </>
        );
      case 'home':
        return (
          <>
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </>
        );
      case 'bolt':
        return <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />;
      case 'flame':
        return (
          <path d="M12 2c2 4 6 6.5 6 11a6 6 0 1 1-12 0c0-2.5 1.5-5 3.5-6.5 0 2 1 3 2 3.5 0-2.5.5-5.5.5-8Z" />
        );
      case 'globe':
        return (
          <>
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" />
          </>
        );
      case 'eye':
        return (
          <>
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
            <circle cx="12" cy="12" r="3" />
          </>
        );
      case 'share':
        return (
          <>
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
          </>
        );
      default:
        return <circle cx="12" cy="12" r="4" />;
    }
  })();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {content}
    </svg>
  );
}
