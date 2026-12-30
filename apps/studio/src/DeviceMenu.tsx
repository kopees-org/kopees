import React from 'react';
import { DEVICE_PRESETS, type DevicePreset } from './devices';
import { IconCheck } from './icons';

/** The phone's outline at 1:40, so sizes and cameras compare at a glance. */
function Outline({ device: { width, height, screenRadius, cutout } }: { device: DevicePreset }) {
  const w = width / 40;
  return (
    <svg className="device-outline" width={12} height={26} viewBox={`${w / 2 - 6} -1 12 26`} aria-hidden="true">
      <rect x={0.5} y={0.5} width={w - 1} height={height / 40 - 1} rx={screenRadius / 26} fill="none" stroke="currentColor" />
      {cutout === 'island' && <rect x={w / 2 - 1.75} y={2} width={3.5} height={1.2} rx={0.6} fill="currentColor" />}
      {cutout === 'notch' && <rect x={w / 2 - 2} y={0.5} width={4} height={1.6} rx={0.6} fill="currentColor" />}
      {cutout === 'hole' && <circle cx={w / 2} cy={2.6} r={0.8} fill="currentColor" />}
      {cutout === 'drop' && <circle cx={w / 2} cy={1.2} r={0.9} fill="currentColor" />}
    </svg>
  );
}

export function DeviceMenu({ device, onPick }: { device: DevicePreset; onPick: (id: string) => void }) {
  const phones = DEVICE_PRESETS.filter((d) => d.platform === device.platform);
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    all[(next + all.length) % all.length]?.focus();
  };
  return (
    <div className="cp-popover device-menu" role="menu" aria-label="Phone model" onKeyDown={onKeyDown}>
      {[...new Set(phones.map((d) => d.group))].map((group) => (
        <div key={group} role="group" aria-label={group}>
          <div className="device-menu-title" aria-hidden="true">{group}</div>
          {phones.filter((d) => d.group === group).map((d) => (
            <button
              key={d.id}
              type="button"
              role="menuitemradio"
              aria-checked={d.id === device.id}
              autoFocus={d.id === device.id}
              className="device-row"
              onClick={() => onPick(d.id)}
            >
              <Outline device={d} />
              <span className="device-row-name">{d.label}</span>
              <span className="device-row-size">{d.width} × {d.height}</span>
              <span className="device-row-check">{d.id === device.id && <IconCheck size={12} />}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
