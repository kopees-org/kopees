/**
 * One phone showing a template, drawn by Studio's own renderer. The landing page opens it in a
 * frame, which keeps Studio's styles away from the page. scripts/capture.mjs uses it for pictures.
 *
 *   play.html?app=nutrition               playable from the first screen
 *   play.html?app=nutrition&screen=ready  one still screen
 */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import '@fontsource-variable/inter/opsz.css';
import '@fontsource-variable/mona-sans/wght.css';
import '../../studio/src/styles/index.css';
import './play.css';
import { getDevicePreset } from '../../studio/src/devices';
import { PhonePreview } from '../../studio/src/PhonePreview';

const query = new URLSearchParams(location.search);
const flow = (FLOW_TEMPLATES.find((t) => t.flow.id === `tpl_${query.get('app')}`) ?? FLOW_TEMPLATES[0]!).flow;
const screen = query.get('screen');
const device = getDevicePreset('iphone-16');
/** The phone's body around its screen. */
const BEZEL = 24;

const fit = () => Math.min(innerWidth / (device.width + BEZEL), innerHeight / (device.height + BEZEL));

function Play() {
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);
  return (
    <PhonePreview
      flow={flow}
      device={device}
      scale={scale}
      selectedScreenId={screen ?? flow.entryScreenId}
      interactive={!screen}
      resetSignal={0}
    />
  );
}

createRoot(document.getElementById('root')!).render(<Play />);
