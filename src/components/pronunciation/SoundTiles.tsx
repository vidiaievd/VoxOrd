import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import type { ColorScheme } from '../../theme/colors';
import {
  growOf,
  startsSyllable,
  toneOf,
  type TileTone,
} from '../../lib/pronunciationTrainer/wordView';
import type { SoundMark } from '../../lib/pronunciationTrainer/waves';
import type { WaveTrack } from './DualWave';

/* ─────────────────────────────────────────────────────────────────────────
 * «Sounds» — what stands under a word instead of a wave (platform plan 91, pronunciation phase 4 /
 * W1; VoxOrd phase 9, M1). The web's `sound-tiles.tsx` on the phone.
 *
 * Tiles in the order the sounds were said, the width of each in proportion to its share of the word
 * (a long vowel is a wide tile), the colour by Azure's score; the reference's row above the
 * learner's, grouped by syllable when every sound knows its own. The same two tracks as `DualWave`,
 * so a screen switches between the views without new data. A tile opens its sound when the server
 * named it (`atomId`).
 * ────────────────────────────────────────────────────────────────────── */

export interface SoundTilesProps {
  reference: WaveTrack | null;
  attempt: WaveTrack | null;
  /** The track sounding now, by its key. */
  playing: string | null;
  onPlay: (key: string) => void;
  /** Opens the card of a sound (`nb:kj`). */
  onOpenSound?: (atomId: string) => void;
  disabled?: boolean;
}

export function SoundTiles({
  reference,
  attempt,
  playing,
  onPlay,
  onOpenSound,
  disabled = false,
}: SoundTilesProps) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <View style={styles.box} testID="sound-tiles">
      {[reference, attempt].map(track =>
        track === null ? null : (
          <View key={track.key} style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={track.label}
              accessibilityState={{ disabled, selected: playing === track.key }}
              disabled={disabled}
              onPress={() => onPlay(track.key)}
              hitSlop={6}
              testID={`wave-${track.key}`}
            >
              <Text style={[styles.label, playing === track.key && styles.labelOn]}>
                {playing === track.key ? '■ ' : '▶ '}
                {track.label}
              </Text>
            </Pressable>
            <View style={styles.tiles} testID={`tiles-${track.key}`}>
              {track.marks.map((m, i) => (
                <Tile
                  key={`${m.atMs}-${m.symbol}`}
                  mark={m}
                  newSyllable={startsSyllable(track.marks, i)}
                  onOpenSound={onOpenSound}
                  styles={styles}
                  colors={colors}
                />
              ))}
            </View>
          </View>
        ),
      )}
    </View>
  );
}

function toneColors(tone: TileTone, colors: ColorScheme): { background: string; text: string } {
  switch (tone) {
    case 'clear':
      return { background: `${colors.success}33`, text: colors.text };
    case 'near':
      return { background: `${colors.warning}1f`, text: colors.text };
    case 'weak':
      return { background: colors.accent800, text: colors.accent200 };
    default:
      return { background: colors.neutral800, text: colors.text };
  }
}

function Tile({
  mark,
  newSyllable,
  onOpenSound,
  styles,
  colors,
}: {
  mark: SoundMark;
  newSyllable: boolean;
  onOpenSound?: (atomId: string) => void;
  styles: ReturnType<typeof makeStyles>;
  colors: ColorScheme;
}) {
  const tone = toneOf(mark);
  const c = toneColors(tone, colors);
  const symbol = mark.symbol === '' ? '·' : mark.symbol;
  const body = (
    <>
      <Text style={[styles.symbol, { color: c.text }]}>{symbol}</Text>
      {mark.accuracy !== undefined && mark.accuracy !== null ? (
        <Text style={[styles.score, { color: c.text }]}>{Math.round(mark.accuracy)}</Text>
      ) : null}
    </>
  );
  const frame = [
    styles.tile,
    { backgroundColor: c.background },
    newSyllable && styles.syllableStart,
    { flexGrow: growOf(mark) },
  ];
  return mark.atomId !== undefined && onOpenSound !== undefined ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={symbol}
      onPress={() => onOpenSound(mark.atomId!)}
      style={frame}
      testID="sound-tile"
      // Read by tests: the tile's tone and whether it opens a syllable.
      accessibilityHint={tone}
    >
      {body}
    </Pressable>
  ) : (
    <View style={frame} testID="sound-tile" accessibilityHint={tone}>
      {body}
    </View>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    box: { gap: 12 },
    row: { gap: 4 },
    label: { fontSize: 12, color: colors.neutral500 },
    labelOn: { color: colors.text, fontWeight: '600' },
    tiles: { flexDirection: 'row', gap: 4 },
    tile: {
      flexBasis: 0,
      minWidth: 26,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 6,
      paddingHorizontal: 2,
      paddingVertical: 6,
    },
    syllableStart: { marginLeft: 8 },
    symbol: { fontSize: 15 },
    score: { fontSize: 10, opacity: 0.8 },
  });
