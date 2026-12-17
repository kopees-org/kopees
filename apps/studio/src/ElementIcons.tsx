import React from 'react';
import type { Block } from '@kopees/core';

export type LayerIconKind = Block['type'] | 'header' | 'cta';

interface ElementIconProps {
  kind: LayerIconKind;
  size?: number;
}

/**
 * Custom illustrative mini-UI icons for the Add Element catalog and Layers tree.
 * Uses currentColor + Framer Sky Blue (#0099ff) signal variable for crisp contrast.
 */
export function ElementIcon({ kind, size = 32 }: ElementIconProps) {
  const accent = 'var(--accent-bright)';
  const accentFill = 'var(--accent-tint)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="el-svg-icon"
    >
      {kind === 'heading' && (
        <g>
          <path
            d="M8 10v14M18 10v14M8 17h10"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M24 14l2.5-2.5V24"
            stroke={accent}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="8" y1="28.5" x2="28" y2="28.5" stroke={accent} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
        </g>
      )}

      {kind === 'subtext' && (
        <g strokeLinecap="round">
          <line x1="6" y1="10" x2="30" y2="10" stroke="currentColor" strokeWidth="2.2" />
          <line x1="6" y1="16" x2="28" y2="16" stroke="currentColor" strokeWidth="2" opacity="0.7" />
          <line x1="6" y1="22" x2="24" y2="22" stroke="currentColor" strokeWidth="2" opacity="0.5" />
          <line x1="6" y1="27.5" x2="17" y2="27.5" stroke={accent} strokeWidth="2" />
        </g>
      )}

      {kind === 'badge' && (
        <g>
          <rect
            x="3.5"
            y="11"
            width="29"
            height="14"
            rx="7"
            fill={accentFill}
            stroke={accent}
            strokeWidth="1.8"
          />
          <circle cx="10.5" cy="18" r="2.6" fill={accent} />
          <line x1="16" y1="18" x2="26.5" y2="18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}

      {kind === 'spacer' && (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 6v5M15 8.5 18 6l3 2.5" stroke="currentColor" strokeWidth="1.6" opacity="0.7" />
          <line x1="5" y1="18" x2="31" y2="18" stroke={accent} strokeWidth="2" strokeDasharray="3.5 3" />
          <path d="M18 30v-5M15 27.5 18 30l3-2.5" stroke="currentColor" strokeWidth="1.6" opacity="0.7" />
        </g>
      )}

      {(kind === 'media' || kind === 'media_showcase') && (
        <g>
          <rect
            x="4.5"
            y="6.5"
            width="27"
            height="23"
            rx="5.5"
            fill={accentFill}
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <circle cx="12.5" cy="13.5" r="2.6" fill={accent} />
          <path
            d="M7 25.5 14.5 18.5 19.5 23 24.5 17 29.5 25.5"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M27.5 4.5 28.5 7 31 8 28.5 9 27.5 11.5 26.5 9 24 8 26.5 7Z"
            fill={accent}
          />
        </g>
      )}

      {(kind === 'button' || kind === 'cta') && (
        <g>
          <rect
            x="4"
            y="10.5"
            width="28"
            height="15"
            rx="7.5"
            fill={accent}
          />
          <line x1="11" y1="18" x2="21.5" y2="18" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <path
            d="M22.5 15.2 25.5 18l-3 2.8"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {kind === 'icon' && (
        <g>
          <circle
            cx="18"
            cy="18"
            r="12"
            fill={accentFill}
            stroke={accent}
            strokeWidth="1.7"
          />
          <circle cx="18" cy="18" r="4.2" fill={accent} />
          <path
            d="M18 9.2v2.2M18 24.6v2.2M9.2 18h2.2M24.6 18h2.2M11.8 11.8l1.6 1.6M22.6 22.6l1.6 1.6M24.2 11.8l-1.6 1.6M13.4 22.6l-1.6 1.6"
            stroke={accent}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      )}

      {kind === 'switch' && (
        <g>
          <rect
            x="4"
            y="10.5"
            width="28"
            height="15"
            rx="7.5"
            fill={accent}
          />
          <circle cx="24.5" cy="18" r="5.2" fill="#FFFFFF" />
          <circle cx="11.5" cy="18" r="2.2" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.7" />
        </g>
      )}

      {kind === 'quiz_single' && (
        <g>
          {/* Selected Radio Row */}
          <rect
            x="4"
            y="5.5"
            width="28"
            height="11"
            rx="4.5"
            fill={accentFill}
            stroke={accent}
            strokeWidth="1.6"
          />
          <circle cx="10.5" cy="11" r="3.2" stroke={accent} strokeWidth="1.6" />
          <circle cx="10.5" cy="11" r="1.6" fill={accent} />
          <line x1="16.5" y1="11" x2="27.5" y2="11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          {/* Unselected Radio Row */}
          <rect
            x="4"
            y="19.5"
            width="28"
            height="11"
            rx="4.5"
            stroke="currentColor"
            strokeWidth="1.4"
            opacity="0.55"
          />
          <circle cx="10.5" cy="25" r="3.2" stroke="currentColor" strokeWidth="1.5" opacity="0.6" />
          <line x1="16.5" y1="25" x2="25" y2="25" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </g>
      )}

      {kind === 'quiz_multi' && (
        <g>
          {/* Checked Checkbox 1 */}
          <rect x="4.5" y="5.5" width="9.5" height="9.5" rx="2.6" fill={accent} />
          <path d="M7.2 10.3 8.8 12l3-3.4" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="17.5" y1="10.2" x2="30.5" y2="10.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />

          {/* Checked Checkbox 2 */}
          <rect x="4.5" y="18.5" width="9.5" height="9.5" rx="2.6" fill={accentFill} stroke={accent} strokeWidth="1.6" />
          <path d="M7.2 23.3 8.8 25l3-3.4" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="17.5" y1="23.2" x2="27.5" y2="23.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </g>
      )}

      {kind === 'text_input' && (
        <g>
          <line x1="5" y1="9.5" x2="16" y2="9.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
          <rect
            x="4.5"
            y="13.5"
            width="27"
            height="14"
            rx="4.5"
            fill={accentFill}
            stroke={accent}
            strokeWidth="1.6"
          />
          <line x1="10" y1="17.2" x2="10" y2="23.8" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <line x1="13.5" y1="20.5" x2="24" y2="20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
        </g>
      )}

      {kind === 'feature_list' && (
        <g strokeLinecap="round" strokeLinejoin="round">
          {[9, 18, 27].map((y) => (
            <g key={y}>
              <circle cx="8.5" cy={y} r="3" fill={accentFill} stroke={accent} strokeWidth="1.5" />
              <path d={`M7.3 ${y} l0.9 1 1.8-2`} stroke={accent} strokeWidth="1.4" />
              <line x1="15" y1={y} x2={y === 18 ? 27 : 30} y2={y} stroke="currentColor" strokeWidth="2" />
            </g>
          ))}
        </g>
      )}

      {kind === 'social_proof' && (
        <g>
          <path
            d="M11 8.5 12 10.6 14.3 10.9 12.6 12.5 13 14.8 11 13.7 9 14.8 9.4 12.5 7.7 10.9 10 10.6Z"
            fill={accent}
          />
          <path
            d="M18 7.5 19.2 10 22 10.4 20 12.3 20.5 15 18 13.7 15.5 15 16 12.3 14 10.4 16.8 10Z"
            fill={accent}
          />
          <path
            d="M25 8.5 26 10.6 28.3 10.9 26.6 12.5 27 14.8 25 13.7 23 14.8 23.4 12.5 21.7 10.9 24 10.6Z"
            fill={accent}
          />
          <rect
            x="5"
            y="18.5"
            width="26"
            height="11.5"
            rx="4"
            fill={accentFill}
            stroke="currentColor"
            strokeWidth="1.4"
            opacity="0.85"
          />
          <line x1="9.5" y1="23" x2="26.5" y2="23" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="9.5" y1="26.8" x2="19.5" y2="26.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
        </g>
      )}

      {kind === 'comparison' && (
        <g>
          <rect x="4" y="7" width="12.5" height="22" rx="3.5" stroke="currentColor" strokeWidth="1.5" opacity="0.55" />
          <line x1="7.5" y1="13" x2="13" y2="13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
          <line x1="7.5" y1="18.5" x2="13" y2="18.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.4" />
          <rect x="19.5" y="7" width="12.5" height="22" rx="3.5" fill={accentFill} stroke={accent} strokeWidth="1.8" />
          <line x1="23" y1="13" x2="28.5" y2="13" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <line x1="23" y1="18.5" x2="28.5" y2="18.5" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <line x1="23" y1="24" x2="27" y2="24" stroke={accent} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}

      {kind === 'loader' && (
        <g>
          <circle cx="18" cy="18" r="10.5" stroke="currentColor" strokeWidth="2.4" opacity="0.2" />
          <path
            d="M18 7.5A10.5 10.5 0 0 1 28.5 18"
            stroke={accent}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M14.5 18.2 17 20.7 22 15.5"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {kind === 'permission' && (
        <g>
          <path
            d="M18 8a7 7 0 0 0-7 7v5l-2 3.5h18L25 20v-5a7 7 0 0 0-7-7Z"
            fill={accentFill}
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M15.2 26.5a3 3 0 0 0 5.6 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="25.5" cy="9.5" r="3.6" fill={accent} />
        </g>
      )}

      {kind === 'paywall_handoff' && (
        <g>
          <line x1="10.5" y1="9" x2="10.5" y2="27" stroke={accent} strokeWidth="1.8" strokeDasharray="2.5 2.5" />
          <circle cx="10.5" cy="9" r="3.2" fill={accent} />
          <circle cx="10.5" cy="18" r="3" fill={accentFill} stroke={accent} strokeWidth="1.6" />
          <circle cx="10.5" cy="27" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.6" />
          <line x1="17.5" y1="9" x2="30" y2="9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="17.5" y1="18" x2="27.5" y2="18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
          <line x1="17.5" y1="27" x2="25" y2="27" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </g>
      )}

      {kind === 'header' && (
        <g>
          <path d="M8 18 5 18M7 15.5 4.5 18 7 20.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="11.5" y="15.5" width="20" height="5" rx="2.5" stroke="currentColor" strokeWidth="1.4" opacity="0.4" />
          <rect x="11.5" y="15.5" width="11.5" height="5" rx="2.5" fill={accent} />
        </g>
      )}

      {(kind === 'hero' || kind === 'custom') && (
        <g>
          <rect x="5" y="5" width="26" height="26" rx="6" fill={accentFill} stroke={accent} strokeWidth="1.7" />
          <path d="M18 11 20 16 25 18 20 20 18 25 16 20 11 18 16 16Z" fill={accent} />
        </g>
      )}
    </svg>
  );
}
