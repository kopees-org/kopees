import React, { useEffect, useState } from 'react';
import type { ColorMode, VectorIconName } from '@kopees/core';
import { VectorIcon } from './VectorIcons';

const loaded = new Set<string>();

/** An element's icon: the picture at `url` in the text's color, or the built-in one when it's late or missing, as on a phone. */
export function IconShape({ url, name, size, colorMode }: { url: string | undefined; name: VectorIconName | undefined; size: number; colorMode: ColorMode }) {
  const [now, setNow] = useState<{ url: string; ready: boolean }>();
  useEffect(() => {
    if (!url || loaded.has(url)) return;
    let stopped = false;
    const tell = (ready: boolean) => {
      if (ready) loaded.add(url);
      if (!stopped) setNow({ url, ready });
    };
    const late = setTimeout(() => tell(false), 600);
    const image = new Image();
    // As the mask below asks for it, so it's one download.
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      clearTimeout(late);
      tell(true);
    };
    image.onerror = () => tell(false);
    image.src = url;
    return () => {
      stopped = true;
      clearTimeout(late);
    };
  }, [url]);

  if (url && (loaded.has(url) || (now?.url === url && now.ready))) {
    const mask = `url(${JSON.stringify(url)}) center / contain no-repeat`;
    return <span aria-hidden="true" style={{ flexShrink: 0, width: size, height: size, background: 'currentColor', WebkitMask: mask, mask }} />;
  }
  if (url && now?.url !== url) return <span style={{ flexShrink: 0, width: size, height: size }} />;
  return name ? <VectorIcon name={name} size={size} colorMode={colorMode} /> : null;
}
