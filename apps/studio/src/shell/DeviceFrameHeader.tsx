import React from 'react';
import type { DevicePreset } from '../devices';
import { IconPlay, IconPlus } from '../icons';

interface DeviceFrameHeaderProps {
  screenName: string;
  device: DevicePreset;
  widthPx: number;
  interactive: boolean;
  frameSelected: boolean;
  onTogglePreview: () => void;
  onSelectFrame: () => void;
  onAddElement: () => void;
}

/**
 * Compact header bar rendered directly above the phone frame in Device view:
 *   ▷ Welcome   iPhone 16 · 393   +
 * Matches DESIGN.md -> "Studio UX v2 -> Shell".
 */
export function DeviceFrameHeader({
  screenName,
  device,
  widthPx,
  interactive,
  frameSelected,
  onTogglePreview,
  onSelectFrame,
  onAddElement,
}: DeviceFrameHeaderProps) {
  return (
    <div
      className={`device-frame-header ${frameSelected ? 'is-selected' : ''}`}
      style={{ width: Math.max(240, widthPx) }}
    >
      <div className="device-frame-header-left">
        <button
          type="button"
          className={`device-frame-icon-btn ${interactive ? 'is-active' : ''}`}
          aria-pressed={interactive}
          aria-label={interactive ? `Stop previewing ${screenName}` : `Preview ${screenName}`}
          title={interactive ? 'Stop preview' : `Preview ${screenName}`}
          onClick={onTogglePreview}
        >
          <IconPlay size={11} />
        </button>
        <button
          type="button"
          className="device-frame-title"
          aria-pressed={frameSelected}
          title="Select screen frame"
          onClick={onSelectFrame}
        >
          {screenName}
        </button>
      </div>

      <div className="device-frame-header-right">
        <span className="device-frame-spec tabular" title={`${device.label} (${device.width} × ${device.height})`}>
          {device.label} · {device.width}
        </span>
        <button
          type="button"
          className="device-frame-icon-btn"
          aria-label={`Add element to ${screenName}`}
          title={`Add element to ${screenName}`}
          onClick={onAddElement}
        >
          <IconPlus size={12} />
        </button>
      </div>
    </div>
  );
}
