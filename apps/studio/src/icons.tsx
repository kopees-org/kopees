import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
  className,
});

export const IconPlus = ({ size = 15, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconTrash = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
  </svg>
);

export const IconCopy = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const IconBraces = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M8 4H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1M16 4h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1" />
  </svg>
);

export const IconChevronUp = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m18 15-6-6-6 6" />
  </svg>
);

export const IconChevronDown = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const IconPlay = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <polygon points="6 3 20 12 6 21 6 3" />
  </svg>
);

export const IconEdit = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

export const IconUndo = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 7v6h6" />
    <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
  </svg>
);

export const IconRedo = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 7v6h-6" />
    <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
  </svg>
);

export const IconRotate = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

export const IconBranch = ({ size = 13, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <line x1="6" x2="6" y1="3" y2="15" />
    <circle cx="18" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <path d="M18 9a9 9 0 0 1-9 9" />
  </svg>
);

export const IconCheck = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const IconAlert = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" x2="12" y1="8" y2="12" />
    <line x1="12" x2="12.01" y1="16" y2="16" />
  </svg>
);

export const IconGrid = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
  </svg>
);

export const IconFolder = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 5h5l2 3h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
  </svg>
);

export const IconZoomIn = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" x2="16.65" y1="21" y2="16.65" />
    <line x1="11" x2="11" y1="8" y2="14" />
    <line x1="8" x2="14" y1="11" y2="11" />
  </svg>
);

export const IconZoomOut = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" x2="16.65" y1="21" y2="16.65" />
    <line x1="8" x2="14" y1="11" y2="11" />
  </svg>
);

export const IconSun = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
);

export const IconMoon = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </svg>
);

export const IconPhone = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="6" y="2" width="12" height="20" rx="2.5" />
    <path d="M10 18h4" />
  </svg>
);

export const IconFlowMap = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="2" y="4" width="6" height="10" rx="1.5" />
    <rect x="16" y="3" width="6" height="8" rx="1.5" />
    <rect x="16" y="13" width="6" height="8" rx="1.5" />
    <path d="M8 9h4a2 2 0 0 0 2-2V7h2M12 9a2 2 0 0 1 2 2v6h2" />
  </svg>
);

/* Figma Alignment Icons */
export const IconAlignLeft = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 4v16M8 8h10M8 15h6" />
  </svg>
);

export const IconAlignCenterH = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 4v16M6 8h12M8 15h8" />
  </svg>
);

export const IconAlignRight = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M20 4v16M6 8h10M10 15h6" />
  </svg>
);

export const IconAlignTop = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 4h16M8 8v10M15 8v6" />
  </svg>
);

export const IconAlignCenterV = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 12h16M8 6v12M15 8v8" />
  </svg>
);

export const IconAlignBottom = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 20h16M8 6v10M15 10v6" />
  </svg>
);

export const IconApple = ({ size = 14, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.09-.52 2.72-1.3z" />
  </svg>
);

export const IconAndroid = ({ size = 14, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M17.6 9.48 19.44 6.3a.63.63 0 0 0-.23-.85.62.62 0 0 0-.85.22l-1.88 3.24a11.43 11.43 0 0 0-8.96 0L5.64 5.67a.62.62 0 0 0-.85-.22.63.63 0 0 0-.23.85L6.4 9.48A10.81 10.81 0 0 0 1 18h22a10.81 10.81 0 0 0-5.4-8.52ZM7 15.25a1.25 1.25 0 1 1 1.25-1.25A1.25 1.25 0 0 1 7 15.25Zm10 0a1.25 1.25 0 1 1 1.25-1.25A1.25 1.25 0 0 1 17 15.25Z" />
  </svg>
);

export const IconCursor = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 3.5 18.5 12l-6.2 1.3L9.5 19.5 5 3.5Z" />
  </svg>
);

export const IconHand = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v0" />
    <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
    <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  </svg>
);

export const IconUnlink = ({ size = 13, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    <line x1="8" y1="2" x2="8" y2="5" />
    <line x1="2" y1="8" x2="5" y2="8" />
    <line x1="16" y1="19" x2="16" y2="22" />
    <line x1="19" y1="16" x2="22" y2="16" />
  </svg>
);

/** Top bar insert tools (Studio UX v2). */
export const IconInsertScreen = ({ size = 15, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <line x1="12" y1="9" x2="12" y2="15" />
    <line x1="9" y1="12" x2="15" y2="12" />
  </svg>
);

export const IconInsertText = ({ size = 15, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <line x1="5" y1="5" x2="19" y2="5" />
    <line x1="12" y1="5" x2="12" y2="20" />
  </svg>
);

export const IconEyedropper = ({ size = 14, className }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m2 22 1-1h3l9-9" />
    <path d="M3 21v-3l9-9" />
    <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
  </svg>
);

/** The four ways to change an element's layer: arrows through a stack, to its end or by one. */
export const IconLayer = ({ move, size = 14, className }: IconProps & { move: 'front' | 'forward' | 'backward' | 'back' }) => {
  const up = move === 'front' || move === 'forward';
  return (
    <svg {...baseProps(size, className)}>
      <g transform={up ? undefined : 'rotate(180 12 12)'}>
        {move === 'front' || move === 'back' ? <path d="M5 4h14M12 21V9M7 14l5-5 5 5" /> : <path d="M12 21V5M6 11l6-6 6 6" />}
      </g>
    </svg>
  );
};

export const IconNote = ({ size = 14, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </svg>
);
