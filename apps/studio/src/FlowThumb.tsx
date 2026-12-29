import React, { memo } from 'react';
import type { Flow } from '@kopees/core';
import { getDevicePreset } from './devices';
import { StillContext } from './MotionPicture';
import { PhonePreview } from './PhonePreview';

/** A flow's first screen, as a picture. The name next to it is what screen readers get. */
export const FlowThumb = memo(function FlowThumb({ flow, scale }: { flow: Flow; scale: number }) {
  return (
    <div className="flow-thumb" aria-hidden="true" inert>
      <StillContext.Provider value>
        <PhonePreview flow={flow} device={getDevicePreset('iphone-16')} scale={scale} selectedScreenId={flow.entryScreenId} interactive={false} resetSignal={0} />
      </StillContext.Provider>
    </div>
  );
});
