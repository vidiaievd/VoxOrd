import React, { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { useTheme } from '../../providers/ThemeProvider';
import type { ColorScheme } from '../../theme/colors';
import { normalise, type SoundMark } from '../../lib/pronunciationTrainer/waves';

/* ─────────────────────────────────────────────────────────────────────────
 * Two waves on one time grid (platform plan 95, П-8 items 4–5, Q5; VoxOrd phase 2, step 8).
 *
 * The reference above, the learner's try below, both from 0 on the same scale — `scaleMs` is
 * the width, so a longer sound is a longer wave (*takk* against *tak*). Sounds are marked on
 * their starts with the NB Uttale symbol; a weak sound of the try is banded. A tap on a wave
 * plays it, and while it plays a cursor runs along it (`position`, ms into the wave). With
 * `onPlaySound` a sound's symbol is a button of its own (the pronunciation session, platform plan
 * 91, П-24: that sound, in both waves).
 * ────────────────────────────────────────────────────────────────────── */

export interface WaveTrack {
  key: string;
  label: string;
  /** Loudness, evenly spread over `lengthMs`. */
  peaks: number[];
  lengthMs: number;
  marks: SoundMark[];
}

export interface DualWaveProps {
  reference: WaveTrack | null;
  attempt: WaveTrack | null;
  scaleMs: number;
  /** The wave sounding now, by its key. */
  playing: string | null;
  position: Animated.Value;
  onPlay: (key: string) => void;
  /** A wave cannot be played now (recording, checking). */
  disabled?: boolean;
  /** A tap on a sound's symbol; without it the symbols are only labels. */
  onPlaySound?: (trackKey: string, mark: SoundMark) => void;
}

const WAVE_HEIGHT = 56;
const GRID_MS = 100;

export function DualWave({
  reference,
  attempt,
  scaleMs,
  playing,
  position,
  onPlay,
  disabled = false,
  onPlaySound,
}: DualWaveProps) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View style={styles.box} onLayout={onLayout} testID="dual-wave">
      {[reference, attempt].map((track, row) =>
        track === null ? null : (
          <WaveRow
            key={track.key}
            track={track}
            width={width}
            scaleMs={scaleMs}
            playing={playing === track.key}
            position={position}
            onPlay={() => onPlay(track.key)}
            onPlaySound={onPlaySound === undefined ? undefined : mark => onPlaySound(track.key, mark)}
            disabled={disabled}
            tint={row === 0 ? colors.accentBase : colors.text}
            styles={styles}
            colors={colors}
          />
        ),
      )}
      <Text style={styles.scale}>{formatSeconds(scaleMs)}</Text>
    </View>
  );
}

function WaveRow({
  track,
  width,
  scaleMs,
  playing,
  position,
  onPlay,
  onPlaySound,
  disabled,
  tint,
  styles,
  colors,
}: {
  track: WaveTrack;
  width: number;
  scaleMs: number;
  playing: boolean;
  position: Animated.Value;
  onPlay: () => void;
  onPlaySound?: (mark: SoundMark) => void;
  disabled: boolean;
  tint: string;
  styles: ReturnType<typeof makeStyles>;
  colors: ColorScheme;
}) {
  const pxPerMs = width > 0 ? width / scaleMs : 0;
  const drawn = Math.max(1, Math.min(width, track.lengthMs * pxPerMs));
  const peaks = normalise(track.peaks);
  const bar = peaks.length > 0 ? drawn / peaks.length : 0;
  const mid = WAVE_HEIGHT / 2;
  const grid: number[] = [];
  for (let ms = GRID_MS; ms < scaleMs; ms += GRID_MS) grid.push(ms * pxPerMs);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={track.label}
      accessibilityState={{ disabled, selected: playing }}
      disabled={disabled}
      onPress={onPlay}
      style={styles.row}
      testID={`wave-${track.key}`}
    >
      <Text style={styles.label}>{track.label}</Text>
      <View style={styles.wave}>
        {width > 0 ? (
          <Svg width={width} height={WAVE_HEIGHT}>
            {grid.map(x => (
              <Line key={x} x1={x} x2={x} y1={0} y2={WAVE_HEIGHT} stroke={colors.neutral800} strokeWidth={1} />
            ))}
            {track.marks
              .filter(m => m.weak)
              .map(m => (
                <Rect
                  key={`band-${m.atMs}`}
                  x={Math.max(0, m.atMs * pxPerMs)}
                  y={0}
                  width={Math.max(2, m.durationMs * pxPerMs)}
                  height={WAVE_HEIGHT}
                  fill={colors.accent800}
                />
              ))}
            {peaks.map((p, i) => {
              const h = Math.max(1.5, p * (WAVE_HEIGHT - 6));
              return (
                <Rect
                  key={i}
                  x={i * bar}
                  y={mid - h / 2}
                  width={Math.max(1, bar * 0.7)}
                  height={h}
                  rx={Math.min(1.5, bar * 0.35)}
                  fill={tint}
                  opacity={0.85}
                />
              );
            })}
            {track.marks.map(m => (
              <Line
                key={`mark-${m.atMs}`}
                x1={m.atMs * pxPerMs}
                x2={m.atMs * pxPerMs}
                y1={0}
                y2={WAVE_HEIGHT}
                stroke={m.weak ? colors.accentBase : colors.neutral600}
                strokeWidth={m.weak ? 1.5 : 1}
              />
            ))}
          </Svg>
        ) : null}
        {playing && pxPerMs > 0 ? (
          <Animated.View
            pointerEvents="none"
            testID={`cursor-${track.key}`}
            style={[
              styles.cursor,
              { transform: [{ translateX: Animated.multiply(position, pxPerMs) }] },
            ]}
          />
        ) : null}
      </View>
      {track.marks.length > 0 && width > 0 ? (
        <View style={styles.symbols}>
          {track.marks.map(m =>
            m.symbol === '' ? null : onPlaySound !== undefined ? (
              <Pressable
                key={`sym-${m.atMs}`}
                accessibilityRole="button"
                accessibilityLabel={m.symbol}
                disabled={disabled}
                hitSlop={8}
                onPress={() => onPlaySound(m)}
                testID={`sound-${track.key}-${m.atMs}`}
                style={[styles.symbolButton, { left: Math.min(width - 14, Math.max(0, m.atMs * pxPerMs + 2)) }]}
              >
                <Text style={[styles.symbolText, m.weak && styles.symbolWeak]}>{m.symbol}</Text>
              </Pressable>
            ) : (
              <Text
                key={`sym-${m.atMs}`}
                style={[
                  styles.symbol,
                  m.weak && styles.symbolWeak,
                  { left: Math.min(width - 14, Math.max(0, m.atMs * pxPerMs + 2)) },
                ]}
              >
                {m.symbol}
              </Text>
            ),
          )}
        </View>
      ) : null}
    </Pressable>
  );
}

/** «0,6 s» — the width of the grid. */
function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    box: { gap: 10 },
    row: { gap: 4 },
    label: { fontSize: 12, color: colors.neutral500 },
    wave: { height: WAVE_HEIGHT, overflow: 'hidden' },
    cursor: {
      position: 'absolute',
      left: 0,
      top: 0,
      width: 2,
      height: WAVE_HEIGHT,
      backgroundColor: colors.accent300,
    },
    symbols: { height: 18 },
    symbol: { position: 'absolute', top: 0, fontSize: 13, color: colors.neutral400 },
    symbolButton: { position: 'absolute', top: 0 },
    symbolText: { fontSize: 13, color: colors.neutral400 },
    symbolWeak: { color: colors.accentBase, fontWeight: '700', textDecorationLine: 'underline' },
    scale: { fontSize: 11, color: colors.neutral600, alignSelf: 'flex-end' },
  });
