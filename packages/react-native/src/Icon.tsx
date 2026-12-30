import React, { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';

/** People see the built-in icon when the picture takes longer than this. Before that, nothing, so it doesn't flash. */
const WAIT_MS = 600;

/** An icon from a flow's `iconUrl`, in one color. `glyph` stands in for a picture that is late or can't be loaded. */
export function Icon({ url, glyph, size, color }: { url: string | undefined; glyph: string | undefined; size: number; color: string }) {
  if (!url) return glyph ? <Text style={{ fontSize: size, color }}>{glyph}</Text> : null;
  // A picture of its own for each address, so nothing stays from the one before.
  return <Picture key={url} url={url} glyph={glyph} size={size} color={color} />;
}

function Picture({ url, glyph, size, color }: { url: string; glyph: string | undefined; size: number; color: string }) {
  const [state, setState] = useState<'waiting' | 'late' | 'ready'>('waiting');
  const late = () => setState((now) => (now === 'ready' ? now : 'late'));
  useEffect(() => {
    const timer = setTimeout(late, WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {state === 'late' && glyph ? <Text allowFontScaling={false} style={{ fontSize: size, lineHeight: size * 1.2, color }}>{glyph}</Text> : null}
      <Image
        source={{ uri: url }}
        tintColor={color}
        resizeMode="contain"
        onLoad={() => setState('ready')}
        onError={late}
        style={{ position: 'absolute', width: size, height: size, opacity: state === 'ready' ? 1 : 0 }}
      />
    </View>
  );
}
