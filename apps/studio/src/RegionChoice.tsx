import React, { useEffect, useId, useState } from 'react';
import { fetchRegions, type Region } from './apiConfig';

export const REGION_LABELS: Record<Region, { label: string; hint: string }> = {
  eu: { label: 'European Union', hint: 'Always stored in the EU' },
  us: { label: 'United States', hint: 'Always stored in the US' },
  apac: { label: 'Asia-Pacific', hint: 'Preferred, not guaranteed' },
};

/** The regions this server offers; empty until they're loaded. */
export function useRegions(): Region[] {
  const [regions, setRegions] = useState<Region[]>([]);
  useEffect(() => {
    let active = true;
    void fetchRegions().then((found) => active && setRegions(found.filter((r) => Object.hasOwn(REGION_LABELS, r))));
    return () => {
      active = false;
    };
  }, []);
  return regions;
}

/** Where a new workspace's data is stored. Shows nothing when the server offers no choice. */
export function RegionChoice({ regions, value, onChange }: { regions: Region[]; value: Region | null; onChange: (region: Region | null) => void }) {
  const id = useId();
  if (regions.length === 0) return null;
  const options: Array<{ region: Region | null; label: string; hint: string }> = [
    { region: null, label: 'Automatic', hint: 'Usually close to you' },
    ...regions.map((region) => ({ region, ...REGION_LABELS[region] })),
  ];
  return (
    <fieldset className="setup-fieldset region-choice">
      <legend className="setup-label">Where to store its data</legend>
      <div className="setup-options">
        {options.map((option) => (
          <label key={option.label} className="setup-option">
            <input type="radio" name={id} checked={value === option.region} onChange={() => onChange(option.region)} />
            <span className="setup-option-text">
              <strong>{option.label}</strong>
              <span>{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="setup-hint">
        You can’t change this later. It covers your flows and what people do in them. Live flows are also cached worldwide so apps load fast.
        Names and emails of people who sign in to Studio are stored separately.
      </p>
    </fieldset>
  );
}
