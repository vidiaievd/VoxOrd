import React from 'react';
import { Text, View } from 'react-native';
import type { FeedbackWord } from '../../api/precheck';
import type { TakeEnvelope } from '../../api/soundSession';
import type { TakeRecording } from '../../hooks/useSoundSession';
import { DualWave, type WaveTrack } from '../../components/pronunciation/DualWave';
import { useWavePlayer, type PlayRequest, type WaveSoundFactory } from '../../hooks/useWavePlayer';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import {
  heardWord,
  matchingMark,
  referenceMarks,
  sharedScaleMs,
  slicePeaks,
  soundSpan,
  type SoundMark,
} from '../../lib/pronunciationTrainer/waves';
import type { WordReference } from './useWordClips';

/* ─────────────────────────────────────────────────────────────────────────
 * The word alone ↔ my take, after a verdict (platform plan 91, П-24).
 *
 * The reading trainer's two waves (plan 95), as they are: above, the word alone (П-23) with its
 * sounds on its time axis; below, the learner's take cut to the word practised (the take is a whole
 * carrier frame — `heardWord` finds the word in what Azure timed), its sounds named and the weak
 * ones banded. A tap on a wave plays it; a tap on a sound plays that sound in the word alone, then
 * in the take. The toneme is not drawn here: its verdict has the two syllables' arrows (`ToneSyllablesChart`).
 *
 * The take's wave is the verdict's envelope (10 ms frames, 1.8-107, 1.8-121) when the engine sent one: the
 * phone's own envelope (100 ms) or media's 100 peaks leave the word a dozen bars against the word
 * alone's hundred. All are on the axis of the whole recording: the same span cuts the word out.
 * ────────────────────────────────────────────────────────────────────── */

export interface TakeComparisonProps {
  /** The take on this phone; null — the verdict came back after leaving (1.8-103). */
  recording: TakeRecording | null;
  reference: WordReference | null;
  /** What the take's review timed. */
  words: readonly FeedbackWord[];
  /** The verdict's loudness of the take; null or absent — the recording's own peaks. */
  envelope?: TakeEnvelope | null;
  /** For tests. */
  sound?: WaveSoundFactory;
}

export function TakeComparison({ recording, reference, words, envelope = null, sound }: TakeComparisonProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const player = useWavePlayer(sound);

  const mine = recording !== null && recording.totalMs > 0 ? recording : null;
  if (reference === null && mine === null) return null;

  const heard = mine !== null && mine.word !== null ? heardWord(words, mine.word, mine.totalMs) : null;
  const span = heard?.span ?? { fromMs: 0, toMs: mine?.totalMs ?? 0 };
  const refMarks = referenceMarks(reference?.sounds ?? null);
  const tryMarks = heard?.marks ?? [];

  const refTrack: WaveTrack | null =
    reference === null
      ? null
      : {
          key: 'reference',
          label: t('soundSession.compare.reference'),
          peaks: reference.peaks,
          lengthMs: reference.durationMs,
          marks: refMarks,
        };
  const tryTrack: WaveTrack | null =
    mine === null
      ? null
      : {
          key: 'try',
          label: t('soundSession.compare.yours'),
          peaks:
            envelope !== null
              ? slicePeaks(envelope.levels, envelope.levels.length * envelope.stepMs, span)
              : slicePeaks(mine.peaks, mine.totalMs, span),
          lengthMs: span.toMs - span.fromMs,
          marks: tryMarks,
        };
  const scaleMs = sharedScaleMs(refTrack?.lengthMs, tryTrack?.lengthMs);

  const playWave = (key: string) => {
    if (player.key === key) {
      player.stop();
      return;
    }
    if (key === 'reference' && reference !== null) {
      void player.play({ key, url: reference.clipUrl, speed: 1 });
    } else if (key === 'try' && mine !== null) {
      void player.play({ key, url: mine.path, fromMs: span.fromMs, toMs: span.toMs, speed: 1 });
    }
  };

  /** The sound in the word alone, then in the take; whichever has it. No cursor: it is a sliver. */
  const playSound = (trackKey: string, mark: SoundMark) => {
    const refMark = trackKey === 'reference' ? mark : matchingMark(tryMarks, mark, refMarks);
    const tryMark = trackKey === 'try' ? mark : matchingMark(refMarks, mark, tryMarks);
    const plays: PlayRequest[] = [];
    if (refMark !== null && reference !== null) {
      plays.push({ key: 'reference-sound', url: reference.clipUrl, speed: 1, ...soundSpan(refMark, 0, reference.durationMs) });
    }
    if (tryMark !== null && mine !== null) {
      plays.push({
        key: 'try-sound',
        url: mine.path,
        speed: 1,
        ...soundSpan(tryMark, span.fromMs, span.toMs - span.fromMs),
      });
    }
    const [first, second] = plays;
    if (first === undefined) return;
    void player.play(second === undefined ? first : { ...first, onEnd: () => void player.play(second) });
  };

  return (
    <View style={{ gap: 6 }} testID="take-comparison">
      <DualWave
        reference={refTrack}
        attempt={tryTrack}
        scaleMs={scaleMs}
        playing={player.key}
        position={player.position}
        onPlay={playWave}
        onPlaySound={refMarks.length > 0 || tryMarks.length > 0 ? playSound : undefined}
      />
      <Text style={[typography.meta, { color: colors.neutral500 }]}>
        {/* A step without a word alone (no reference) plays a sound in the take only: say so. */}
        {refMarks.length > 0
          ? t('soundSession.compare.hintSounds')
          : tryMarks.length > 0
          ? t('soundSession.compare.hintSoundsMine')
          : t('soundSession.compare.hint')}
      </Text>
    </View>
  );
}
