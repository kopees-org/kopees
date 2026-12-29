import React, { memo, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  ALT_UNIT_LABELS,
  formatPicked,
  headingFont,
  pickerSteps,
  pickerSticker,
  pickerStepOf,
  pickerValue,
  pickerValueAt,
  readableOn,
  type NumberPicker as Picker,
  type Theme,
} from '@kopees/core';
import { Text } from './fonts.js';
import { Sticker } from './Stickers.js';

const TICK = 10;
const TALL = 350;
const KNOB = 38;

interface Colors {
  text: string;
  muted: string;
  accent: string;
  track: string;
}

/** The marks of a ruler. Up to a few hundred views, so they're drawn once and then only scrolled. */
const Marks = memo(function Marks({ picker, tall, color }: { picker: Picker; tall: boolean; color: string }) {
  const steps = pickerSteps(picker);
  return (
    <>
      {Array.from({ length: steps + 1 }, (_, i) => {
        const step = tall ? steps - i : i;
        const major = step % 10 === 0;
        const length = major ? 46 : step % 5 === 0 ? 32 : 20;
        return (
          <View key={i} style={tall ? { height: TICK, justifyContent: 'center', alignItems: 'flex-end' } : { width: TICK, height: 74, alignItems: 'center' }}>
            <View style={{ ...(tall ? { width: length, height: 2 } : { height: length, width: 2 }), borderRadius: 1, backgroundColor: color, opacity: major ? 0.9 : 0.35 }} />
            {major ? (
              <Text allowFontScaling={false} style={[styles.mark, { color }, tall ? { right: 54, top: -3 } : { top: 54, left: (TICK - 48) / 2 }]}>{pickerValueAt(picker, step)}</Text>
            ) : null}
          </View>
        );
      })}
    </>
  );
});

function Ruler({ picker, value, colors, onMove, onSettle }: { picker: Picker; value: number; colors: Colors; onMove: (value: number) => void; onSettle: (value: number) => void }) {
  const tall = picker.style === 'tall_ruler';
  const steps = pickerSteps(picker);
  const [length, setLength] = useState(tall ? TALL : 0);
  // Only what a finger started counts: a ruler also "scrolls" when it's put in place.
  const touched = useRef(false);
  const last = useRef(value);
  const start = useRef(pickerStepOf(picker, value) * TICK).current;
  const from = tall ? steps * TICK - start : start;
  const side = Math.max(0, (length - TICK) / 2);

  const read = (offset: number) => pickerValueAt(picker, (tall ? steps * TICK - offset : offset) / TICK);
  const settle = (offset: number) => {
    if (!touched.current) return;
    last.current = read(offset);
    onSettle(last.current);
  };

  return (
    <View style={tall ? { width: 128, height: TALL } : { marginHorizontal: -22, height: 82 }} onLayout={({ nativeEvent: { layout } }) => setLength(tall ? layout.height : layout.width)}>
      {length > 0 ? (
        <ScrollView
          horizontal={!tall}
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          snapToInterval={TICK}
          decelerationRate="fast"
          contentOffset={tall ? { x: 0, y: from } : { x: from, y: 0 }}
          contentContainerStyle={tall ? { paddingVertical: side } : { paddingHorizontal: side }}
          scrollEventThrottle={32}
          onScrollBeginDrag={() => { touched.current = true; }}
          onScroll={({ nativeEvent: { contentOffset } }) => {
            const next = read(tall ? contentOffset.y : contentOffset.x);
            if (!touched.current || next === last.current) return;
            last.current = next;
            onMove(next);
          }}
          onScrollEndDrag={({ nativeEvent }) => {
            const speed = nativeEvent.velocity?.[tall ? 'y' : 'x'] ?? 0;
            if (Math.abs(speed) < 0.05) settle(nativeEvent.contentOffset[tall ? 'y' : 'x']);
          }}
          onMomentumScrollEnd={({ nativeEvent }) => settle(nativeEvent.contentOffset[tall ? 'y' : 'x'])}
        >
          <Marks picker={picker} tall={tall} color={colors.text} />
        </ScrollView>
      ) : null}
      <View
        pointerEvents="none"
        style={[styles.needle, { backgroundColor: colors.accent }, tall ? { right: 0, top: TALL / 2 - 2, width: 74, height: 4 } : { left: '50%', marginLeft: -2, top: -8, width: 4, height: 62 }]}
      />
    </View>
  );
}

function Slider({ picker, value, colors, onMove, onSettle }: { picker: Picker; value: number; colors: Colors; onMove: (value: number) => void; onSettle: (value: number) => void }) {
  const width = useRef(1);
  const [ready, setReady] = useState(0);
  const from = useRef(0);
  const last = useRef(value);
  const latest = useRef({ picker, onMove, onSettle });
  latest.current = { picker, onMove, onSettle };
  const share = pickerStepOf(picker, value) / pickerSteps(picker);

  const pan = useMemo(() => {
    const move = (x: number) => {
      const next = pickerValueAt(latest.current.picker, ((x - KNOB / 2) / Math.max(1, width.current - KNOB)) * pickerSteps(latest.current.picker));
      if (next === last.current) return;
      last.current = next;
      latest.current.onMove(next);
    };
    const end = () => latest.current.onSettle(last.current);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        from.current = nativeEvent.locationX;
        move(from.current);
      },
      onPanResponderMove: (_event, { dx }) => move(from.current + dx),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  return (
    <View
      {...pan.panHandlers}
      // Dragging this isn't a swipe on the screen.
      onTouchStart={(e) => e.stopPropagation()}
      style={styles.slider}
      onLayout={({ nativeEvent: { layout } }) => {
        width.current = layout.width;
        setReady(layout.width);
      }}
    >
      <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.track }]} />
      <View pointerEvents="none" style={[styles.track, { width: KNOB / 2 + share * Math.max(0, ready - KNOB), right: undefined, backgroundColor: colors.accent }]} />
      <View pointerEvents="none" style={[styles.knob, { left: share * Math.max(0, ready - KNOB), borderColor: colors.accent }]} />
    </View>
  );
}

export function NumberPicker({ picker, answer, theme, colors, label, onMove, onSettle }: {
  picker: Picker;
  answer: unknown;
  theme: Theme;
  colors: Colors;
  label: string;
  /** While it moves. */
  onMove: (value: number) => void;
  /** Once it stops. */
  onSettle: (value: number) => void;
}) {
  const [alt, setAlt] = useState(false);
  const value = pickerValue(picker, answer);
  const { number, unit } = formatPicked(picker, value, alt);
  const share = pickerStepOf(picker, value) / pickerSteps(picker);
  const tall = picker.style === 'tall_ruler';
  const sticker = pickerSticker(tall ? { ...picker, stickers: picker.stickers?.slice(0, 1) } : picker, value);
  const hasAlt = picker.altUnit !== 'none';

  const readout = (
    <View style={styles.readout}>
      <Text font={headingFont(theme)} allowFontScaling={false} style={[styles.number, tall && { fontSize: 52, lineHeight: 60 }, { color: colors.text }]}>{number}</Text>
      {unit ? <Text style={[styles.unit, { color: colors.muted }]}>{unit}</Text> : null}
    </View>
  );
  const control =
    picker.style === 'slider' ? (
      <Slider picker={picker} value={value} colors={colors} onMove={onMove} onSettle={onSettle} />
    ) : (
      <Ruler picker={picker} value={value} colors={colors} onMove={onMove} onSettle={onSettle} />
    );

  return (
    <View style={{ gap: 18 }}>
      {hasAlt ? (
        <View style={[styles.units, { backgroundColor: colors.track }]}>
          {[picker.unit, ALT_UNIT_LABELS[picker.altUnit as keyof typeof ALT_UNIT_LABELS]].map((name, i) => {
            const picked = alt === (i === 1);
            return (
              <Pressable
                key={name}
                accessibilityRole="radio"
                accessibilityState={{ checked: picked }}
                accessibilityLabel={name}
                hitSlop={8}
                onPress={() => setAlt(i === 1)}
                style={[styles.unitChoice, picked && { backgroundColor: colors.accent }]}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: picked ? readableOn(colors.accent) : colors.text }}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: `${number} ${unit}`.trim() }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const change = nativeEvent.actionName === 'increment' ? 1 : nativeEvent.actionName === 'decrement' ? -1 : 0;
          if (change) onSettle(pickerValueAt(picker, pickerStepOf(picker, value) + change));
        }}
        style={tall ? styles.tall : { gap: 22 }}
      >
        {tall ? (
          <>
            <View style={{ flex: 1, height: TALL, alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
              {readout}
              {sticker ? <Sticker sticker={sticker} size={150 + share * 110} theme={theme} outline /> : null}
            </View>
            {control}
          </>
        ) : (
          <>
            {sticker ? <View style={{ alignItems: 'center' }}><Sticker sticker={sticker} size={132} theme={theme} outline /></View> : null}
            {readout}
            {control}
          </>
        )}
      </View>
      {picker.minLabel || picker.maxLabel ? (
        <View style={styles.ends}>
          <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>{picker.minLabel}</Text>
          <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '600' }}>{picker.maxLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 },
  number: { fontSize: 72, lineHeight: 82, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 22, fontWeight: '700' },
  units: { flexDirection: 'row', alignSelf: 'center', borderRadius: 999, padding: 4 },
  unitChoice: { minWidth: 58, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  mark: { position: 'absolute', width: 48, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  needle: { position: 'absolute', borderRadius: 2 },
  tall: { flexDirection: 'row', alignItems: 'center' },
  slider: { height: 48, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 14, borderRadius: 7 },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 6, backgroundColor: '#FFFFFF' },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
