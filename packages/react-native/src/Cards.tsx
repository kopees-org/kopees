import React, { useContext, useState } from 'react';
import { Animated, Image, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { driftOrder, headingFont, readableOn, type Block, type Theme } from '@kopees/core';
import { Text } from './fonts.js';
import { ReduceMotionContext } from './motion.js';
import { Sticker, useRounds } from './Stickers.js';

/** Space at the sides of a screen's content. Drifting cards reach the edges of the phone. */
const SIDE = 22;
const GAP = 12;
const COLUMNS_HEIGHT = 380;
/** Points per second: slow enough to read. */
const DRIFT_SPEED = 13;

type Feature = Extract<Block, { type: 'feature_list' }>['items'][number];
type Review = Extract<Block, { type: 'social_proof' }>['testimonials'][number];
type Layout = 'grid' | 'carousel' | 'marquee' | 'columns';

interface Look {
  theme: Theme;
  surface: string;
  border: string;
  text: string;
  radius: number;
  t: (text: string) => string;
}

/** One endless row or column. The second copy follows the first, then it starts over unseen. */
function Drift({ axis, back, children }: { axis: 'x' | 'y'; back: boolean; children: React.ReactNode }) {
  const [length, setLength] = useState(0);
  const round = useRounds(Math.max(1, (length / DRIFT_SPEED) * 1000), length === 0);
  const travel = round.interpolate({ inputRange: [0, 1], outputRange: back ? [-length, 0] : [0, -length] });
  const sideways = axis === 'x';
  const lane = { flexDirection: sideways ? 'row' : 'column', gap: GAP, ...(sideways ? { paddingRight: GAP } : { paddingBottom: GAP }) } as const;
  return (
    <Animated.View style={{ flexDirection: sideways ? 'row' : 'column', transform: sideways ? [{ translateX: travel }] : [{ translateY: travel }] }}>
      <View style={lane} onLayout={({ nativeEvent: { layout } }) => setLength(Math.round(sideways ? layout.width : layout.height))}>
        {children}
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={lane}>
        {children}
      </View>
    </Animated.View>
  );
}

function Carousel({ cards, width, color }: { cards: React.ReactNode[]; width: number; color: string }) {
  const [page, setPage] = useState(0);
  return (
    <View style={{ gap: 14 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={width + GAP}
        style={styles.edgeToEdge}
        contentContainerStyle={{ gap: GAP, paddingHorizontal: SIDE }}
        scrollEventThrottle={64}
        onScroll={({ nativeEvent }) => setPage(Math.max(0, Math.min(cards.length - 1, Math.round(nativeEvent.contentOffset.x / (width + GAP)))))}
      >
        {cards}
      </ScrollView>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.dots}>
        {cards.map((_, i) => <View key={i} style={{ width: i === page ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: color, opacity: i === page ? 1 : 0.3 }} />)}
      </View>
    </View>
  );
}

/** Lays out cards in one of the ways that isn't a plain list. */
function CardSet<T>({ items, layout, dots, card }: { items: T[]; layout: Layout; dots: string; card: (item: T, key: number, width: number, layout: Layout) => React.ReactNode }) {
  const { width: window } = useWindowDimensions();
  const reduceMotion = useContext(ReduceMotionContext);
  const inner = window - SIDE * 2;
  const half = (inner - GAP) / 2;

  // Nothing moves by itself with "reduce motion" on, so people swipe or see a grid instead.
  const shown: Layout = !reduceMotion ? layout : layout === 'marquee' ? 'carousel' : layout === 'columns' ? 'grid' : layout;

  if (shown === 'carousel') {
    const width = Math.min(340, inner * 0.86);
    return <Carousel cards={items.map((item, i) => card(item, i, width, shown))} width={width} color={dots} />;
  }
  if (shown === 'grid') {
    // An odd one out comes first, over the full width.
    return <View style={styles.grid}>{items.map((item, i) => card(item, i, items.length % 2 === 1 && i === 0 ? inner : half, shown))}</View>;
  }
  if (shown === 'marquee') {
    const rows = items.length > 3 ? 2 : 1;
    return (
      <View style={[styles.edgeToEdge, { gap: GAP, overflow: 'hidden' }]}>
        {Array.from({ length: rows }, (_, row) => (
          <Drift key={row} axis="x" back={row === 1}>
            {driftOrder(items, row, 4).map((item, i) => card(item, i, 0, shown))}
          </Drift>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.columns}>
      {[0, 1].map((column) => (
        <View key={column} style={{ width: half }}>
          <Drift axis="y" back={column === 1}>
            {driftOrder(items, column, 4).map((item, i) => card(item, i, half, shown))}
          </Drift>
        </View>
      ))}
    </View>
  );
}

export function FeatureCards({ items, layout, look, dots }: { items: Feature[]; layout: Layout; look: Look; dots: string }) {
  return (
    <CardSet
      items={items}
      layout={layout}
      dots={dots}
      card={(item, key, width, shown) => {
        const color = item.color ? readableOn(item.color) : look.text;
        const big = shown === 'carousel';
        const row = shown === 'marquee';
        const wide = shown === 'grid' && items.length % 2 === 1 && key === 0;
        const art = big ? 190 : row ? 72 : wide ? 92 : 78;
        return (
          <View
            key={key}
            style={[
              styles.card,
              { width: row ? 172 : width, borderRadius: look.radius + 6, backgroundColor: item.color ?? look.surface, borderColor: look.border, borderWidth: item.color ? 0 : 1 },
              wide && styles.wide,
              big && { minHeight: 330, justifyContent: 'space-between', padding: 24 },
            ]}
          >
            {item.photo ? (
              <Image
                accessibilityIgnoresInvertColors
                source={{ uri: item.photo }}
                resizeMode="cover"
                style={wide ? styles.photoWide : { height: big ? 236 : 116, margin: big ? -24 : -16, marginBottom: 0, borderTopLeftRadius: look.radius + 6, borderTopRightRadius: look.radius + 6, backgroundColor: look.border }}
              />
            ) : <View style={big ? styles.centered : null}><Sticker sticker={item.sticker ?? item.icon} size={art} theme={look.theme} outline={Boolean(item.color)} /></View>}
            <View style={[{ gap: 4 }, wide && { flex: 1 }]}>
              <Text font={headingFont(look.theme)} style={{ fontSize: big ? 26 : wide ? 19 : 16, lineHeight: big ? 31 : wide ? 24 : 20, fontWeight: '800', color }}>{look.t(item.title)}</Text>
              {item.description ? <Text style={{ fontSize: big ? 16 : 13, lineHeight: big ? 22 : 18, color: item.color ? color : look.theme.textSecondary }}>{look.t(item.description)}</Text> : null}
            </View>
          </View>
        );
      }}
    />
  );
}

const AVATAR_COLORS = ['#FFD66B', '#FF9DBB', '#9BE3C0', '#A9C5FF'];

export function ReviewCards({ items, layout, look, dots, stars }: { items: Review[]; layout: Exclude<Layout, 'grid'>; look: Look; dots: string; stars: string }) {
  return (
    <CardSet
      items={items}
      layout={layout}
      dots={dots}
      card={(item, key, width, shown) => {
        const color = item.color ? readableOn(item.color) : look.text;
        const big = shown === 'carousel';
        const avatar = big ? 48 : 34;
        return (
          <View
            key={key}
            style={[styles.card, { width: shown === 'marquee' ? 264 : width, padding: big ? 24 : 16, gap: big ? 16 : 10, borderRadius: look.radius + 6, backgroundColor: item.color ?? look.surface, borderColor: look.border, borderWidth: item.color ? 0 : 1 }]}
          >
            <Text accessibilityLabel="5 stars" style={{ color: item.color ? color : stars, fontSize: big ? 18 : 13, letterSpacing: 2 }}>★★★★★</Text>
            <Text font={big ? headingFont(look.theme) : undefined} style={{ color, fontSize: big ? 21 : 14, lineHeight: big ? 29 : 20, fontWeight: big ? '700' : '500' }}>“{look.t(item.quote)}”</Text>
            <View style={styles.person}>
              <View style={[styles.avatar, { width: avatar, height: avatar, borderRadius: avatar / 2, backgroundColor: item.color ? '#FFFFFF' : AVATAR_COLORS[items.indexOf(item) % AVATAR_COLORS.length] }]}>
                {item.sticker ? <Sticker sticker={item.sticker} size={avatar * 0.72} theme={look.theme} /> : <Text style={styles.initial}>{item.author.slice(0, 1)}</Text>}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color, fontSize: big ? 15 : 13, fontWeight: '700' }}>{item.author}</Text>
                {item.role ? <Text numberOfLines={1} style={{ color: item.color ? color : look.theme.textSecondary, fontSize: big ? 13 : 11 }}>{item.role}</Text> : null}
              </View>
            </View>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  edgeToEdge: { marginHorizontal: -SIDE },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  columns: { flexDirection: 'row', gap: GAP, height: COLUMNS_HEIGHT, overflow: 'hidden' },
  card: { padding: 16, gap: 12 },
  wide: { flexDirection: 'row', alignItems: 'center' },
  photoWide: { width: 92, height: 92, borderRadius: 14 },
  centered: { alignItems: 'center', paddingTop: 8 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 16, fontWeight: '800', color: '#17181A' },
});
