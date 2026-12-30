import { lazy, Suspense, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DevicePreset } from './devices';
import { useAnchoredPopover } from './shell/ColorPicker';

// Its code loads when the menu opens for the first time.
const DeviceMenu = lazy(() => import('./DeviceMenu').then((m) => ({ default: m.DeviceMenu })));

/** The button above the phone that opens the list of phone models. */
export function DevicePicker({ device, onPick }: { device: DevicePreset; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, pos } = useAnchoredPopover(open, close, { width: 296, height: 460 });
  return (
    <div className="device-select-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="device-select"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Phone model, ${device.label}`}
        onClick={() => setOpen(!open)}
      >
        {device.label} <span className="device-row-size">{device.width} × {device.height}</span>
      </button>
      {open &&
        createPortal(
          <div ref={popoverRef} className="cp-portal" style={{ top: pos.top, left: pos.left }}>
            <Suspense fallback={null}>
              <DeviceMenu
                device={device}
                onPick={(id) => {
                  onPick(id);
                  close();
                  triggerRef.current?.focus();
                }}
              />
            </Suspense>
          </div>,
          document.body,
        )}
    </div>
  );
}
