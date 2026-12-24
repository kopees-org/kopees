import React from 'react';
import { IconFlowMap, IconGrid, IconMoon, IconPhone, IconSun, IconZoomIn, IconZoomOut } from '../icons';

export interface CanvasViewBarProps {
  canvasView: 'single' | 'map';
  onCanvasViewChange: (view: 'single' | 'map') => void;
  colorMode: 'light' | 'dark';
  onColorModeChange: (mode: 'light' | 'dark') => void;
  /** The grid on the phone while an element moves. Device view only, where elements move. */
  showGrid: boolean;
  onShowGridChange: (show: boolean) => void;
  /** Zoom controls show in Device view only; the flow map has its own zoom. */
  zoom: number;
  zoomMin: number;
  zoomMax: number;
  onZoomBy: (delta: number) => void;
  onZoomReset: () => void;
}

/**
 * The floating view bar at the bottom of the canvas (DESIGN.md → Studio UX v2 → Shell).
 * It holds view controls only; insert and editing tools stay in the top bar.
 */
export function CanvasViewBar({
  canvasView,
  onCanvasViewChange,
  colorMode,
  onColorModeChange,
  showGrid,
  onShowGridChange,
  zoom,
  zoomMin,
  zoomMax,
  onZoomBy,
  onZoomReset,
}: CanvasViewBarProps) {
  const nextMode = colorMode === 'dark' ? 'light' : 'dark';
  return (
    <div className="view-bar" role="toolbar" aria-label="View">
      <div className="view-bar-seg" role="group" aria-label="Canvas layout">
        <button
          type="button"
          className="view-bar-btn"
          aria-pressed={canvasView === 'single'}
          title="Device: one screen at a time"
          onClick={() => onCanvasViewChange('single')}
        >
          <IconPhone size={14} />
          <span>Device</span>
        </button>
        <button
          type="button"
          className="view-bar-btn"
          aria-pressed={canvasView === 'map'}
          title="Canvas: every screen on the flow map"
          onClick={() => onCanvasViewChange('map')}
        >
          <IconFlowMap size={14} />
          <span>Canvas</span>
        </button>
      </div>

      <span className="view-bar-sep" aria-hidden="true" />

      <button
        type="button"
        className="view-bar-btn icon"
        aria-label={`Preview ${nextMode} mode`}
        title={`Preview ${nextMode} mode`}
        onClick={() => onColorModeChange(nextMode)}
      >
        {colorMode === 'dark' ? <IconMoon size={14} /> : <IconSun size={14} />}
      </button>

      {canvasView === 'single' && (
        <>
          <button
            type="button"
            className="view-bar-btn icon"
            aria-label="Grid while moving elements"
            aria-pressed={showGrid}
            title={showGrid ? 'Hide the grid while moving elements' : 'Show a grid while moving elements'}
            onClick={() => onShowGridChange(!showGrid)}
          >
            <IconGrid size={14} />
          </button>
          <span className="view-bar-sep" aria-hidden="true" />
          <div className="view-bar-seg" role="group" aria-label="Zoom">
            <button
              type="button"
              className="view-bar-btn icon"
              aria-label="Zoom out"
              disabled={zoom <= zoomMin}
              onClick={() => onZoomBy(-0.08)}
            >
              <IconZoomOut size={14} />
            </button>
            <button
              type="button"
              className="view-bar-btn tabular"
              aria-label={`${Math.round(zoom * 100)}%, reset zoom to fit`}
              onClick={onZoomReset}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="view-bar-btn icon"
              aria-label="Zoom in"
              disabled={zoom >= zoomMax}
              onClick={() => onZoomBy(0.08)}
            >
              <IconZoomIn size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
