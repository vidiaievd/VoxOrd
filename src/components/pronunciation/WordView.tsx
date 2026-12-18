import React, { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import type { ColorScheme } from '../../theme/colors';
import {
  pickView,
  readWordView,
  rememberWordView,
  subscribeWordView,
  viewsOf,
  type WordViewKind,
} from '../../lib/pronunciationTrainer/wordView';
import { DualWave, type DualWaveProps } from './DualWave';
import { SoundTiles } from './SoundTiles';

/* ─────────────────────────────────────────────────────────────────────────
 * What is drawn under a word: «Sounds» tiles or the «Wave» (platform plan 91, pronunciation phase 4
 * / W1, OQ-145; VoxOrd phase 9, M1). «Sounds» is the default; a view shows only if there is data
 * for it — the tiles need a timed sound on either track, the wave needs peaks — and a lone view has
 * no switch. The choice is kept on this phone.
 * ────────────────────────────────────────────────────────────────────── */

export interface WordViewProps extends DualWaveProps {
  /** Opens the card of a sound a tile names. */
  onOpenSound?: (atomId: string) => void;
}

export function WordView({ onOpenSound, ...wave }: WordViewProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const chosen = useSyncExternalStore(subscribeWordView, readWordView, () => null);
  const views = viewsOf(wave.reference, wave.attempt);
  const view = pickView(chosen, views);

  return (
    <View style={styles.box} testID="word-view">
      {views.length > 1 && view !== null ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('soundSession.view.label')}
          style={styles.switch}
          testID="word-view-switch"
        >
          {views.map(v => (
            <Pressable
              key={v}
              accessibilityRole="radio"
              accessibilityState={{ checked: view === v }}
              onPress={() => rememberWordView(v)}
              style={[styles.chip, view === v && styles.chipOn]}
              testID={`word-view-${v}`}
            >
              <Text style={[styles.chipText, view === v && styles.chipTextOn]}>
                {v === 'sounds' ? t('soundSession.view.sounds') : t('soundSession.view.wave')}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {view === 'sounds' ? (
        <SoundTiles
          reference={wave.reference}
          attempt={wave.attempt}
          playing={wave.playing}
          onPlay={wave.onPlay}
          onOpenSound={onOpenSound}
          disabled={wave.disabled}
        />
      ) : (
        // Nothing has data yet (a wave with no peaks): the wave component draws what there is.
        <DualWave {...wave} />
      )}
    </View>
  );
}

export type { WordViewKind };

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    box: { gap: 8 },
    switch: { flexDirection: 'row', gap: 6, alignSelf: 'flex-start' },
    chip: {
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.neutral700,
      paddingHorizontal: 12,
      paddingVertical: 4,
    },
    chipOn: { borderColor: colors.accentBase, backgroundColor: colors.accent800 },
    chipText: { fontSize: 12, color: colors.neutral500 },
    chipTextOn: { color: colors.text, fontWeight: '600' },
  });
