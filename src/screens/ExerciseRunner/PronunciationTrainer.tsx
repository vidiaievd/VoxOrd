import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { ApiError } from '../../api/client';
import { isLocalAttempt } from '../../api/exercises';
import { deleteMediaAsset, fetchMediaAsset, uploadRecording } from '../../api/media';
import type { PrecheckResult } from '../../api/precheck';
import {
  fetchTrainerReference,
  fetchTrainerWords,
  type TrainerWord,
  type TrainerWords,
} from '../../api/pronunciationTrainer';
import { checkSentence } from '../../api/sentenceCheck';
import type { WaveTrack } from '../../components/pronunciation/DualWave';
import { WordView } from '../../components/pronunciation/WordView';
import { TheoryButton } from '../../components/pronunciation/TheoryButton';
import { useTheory } from '../../components/pronunciation/TheoryModal';
import { teachesTheory } from '../../lib/pronunciationTheory/theory';
import { SoundCardModal } from '../SoundSessionScreen/SoundCardModal';
import { useWavePlayer, type WaveSoundFactory } from '../../hooks/useWavePlayer';
import { useTranslation } from '../../i18n';
import { tokenize } from '../../kernel/text';
import { AUTO_STOP_POLL_MS, createAutoStop, WORD_TIMING } from '../../lib/pronunciationTrainer/autoStop';
import { useRoomEar } from '../../hooks/useRoomEar';
import {
  heardWord,
  referenceMarks,
  sharedScaleMs,
  slicePeaks,
  WEAK_BELOW,
  type HeardWord,
} from '../../lib/pronunciationTrainer/waves';
import { useTheme } from '../../providers/ThemeProvider';
import type { RecorderPort } from '../../services/recorder';
import { trainerCache as defaultCache, type CachedReference, type TrainerCache } from '../../services/trainerCache';
import type { ColorScheme } from '../../theme/colors';
import { PrecheckPanel } from './PrecheckPanel';
import { recordingFilename } from './templates/readAloud';

/* ─────────────────────────────────────────────────────────────────────────
 * The pronunciation trainer of a reading (platform plan 95, П-8; VoxOrd phase 2, steps 7–10).
 *
 * A screen of its own over the runner — a full-screen modal, since the navigator holds one
 * screen and leaving the runner would lose the takes of the hand-in. One word at a time:
 * «Listen» plays the word alone by Azure Finn (from the phone once fetched), «Say it» records a
 * try, which goes up as a `submission_recording` of the attempt, is heard through
 * `sentence-checks` with the word as the sentence and deleted at once — never handed in. The
 * two waves are drawn on one grid; a tap on either plays it with the cursor running along.
 *
 * «Say it» stops by itself once the word is said and the room is quiet again (step 13a); a try
 * with no voice in it is thrown away unsent. The button still stops it by hand.
 *
 * The weak words come first (the server's last review); a try heard as unclear here marks the
 * word too, since the server keeps no tries. Without the network the trainer opens from what
 * the phone kept: «Listen» works, «Say it» says why it does not.
 * ────────────────────────────────────────────────────────────────────── */

/** media-service makes the speech variant after finalize; the model hears nothing before it. */
const READY_POLL_MS = 700;
const READY_POLLS = 30;
const SETTLED = new Set(['READY', 'FAILED', 'DELETED']);

/** «Slower» (Q9): the reference and the try both. */
type Speed = 1 | 0.75;

async function untilProcessed(assetId: string): Promise<{ peaks: number[] | null; durationMs: number | null }> {
  for (let i = 0; i < READY_POLLS; i++) {
    try {
      const asset = await fetchMediaAsset(assetId);
      if (asset.status === undefined || SETTLED.has(asset.status)) {
        return { peaks: asset.peaks ?? null, durationMs: asset.durationMs ?? null };
      }
    } catch {
      return { peaks: null, durationMs: null };
    }
    await new Promise<void>(resolve => setTimeout(resolve, READY_POLL_MS));
  }
  return { peaks: null, durationMs: null };
}

/** The last try of a word: the file on this phone and what came of it. */
interface Try {
  path: string;
  /** The whole recording, ms. */
  totalMs: number;
  /** Loudness over the whole recording: the server's peaks, else the recorder's envelope. */
  peaks: number[];
  heard: HeardWord | null;
  result: PrecheckResult | null;
}

type RefState =
  | { state: 'loading' }
  | { state: 'ready'; reference: CachedReference }
  | { state: 'offline' }
  | { state: 'failed' };

type Phase = 'idle' | 'rec' | 'sending' | 'checking';

type Load =
  | { state: 'loading' }
  | { state: 'ready'; data: TrainerWords }
  | { state: 'offline' }
  | { state: 'failed' };

export interface PronunciationTrainerProps {
  exerciseId: string;
  attemptId: string;
  /** Every passage of the exercise — the words are shown as written there. */
  prompts: { id: string; text: string }[];
  /** A fresh microphone; the session's own recorder is not shared. */
  createPort: () => RecorderPort;
  /** For tests: the port the room's «ear» listens through. */
  createEarPort?: () => RecorderPort;
  canListen?: () => Promise<boolean>;
  onClose: () => void;
  /** For tests. */
  cache?: TrainerCache;
  sound?: WaveSoundFactory;
}

const wordKey = (w: TrainerWord) => `${w.itemId}:${w.word}`;

export function PronunciationTrainer({
  exerciseId,
  attemptId,
  prompts,
  createPort,
  createEarPort,
  canListen,
  onClose,
  cache = defaultCache,
  sound,
}: PronunciationTrainerProps) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const net = useNetInfo();
  const online = net.isConnected !== false;
  const local = isLocalAttempt(attemptId);

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [index, setIndex] = useState(0);
  const [refs, setRefs] = useState<Record<string, RefState>>({});
  const [tries, setTries] = useState<Record<string, Try>>({});
  /** Words a try of this visit heard as unclear — the server keeps no tries (step 4). */
  const [weakHere, setWeakHere] = useState<Set<string>>(() => new Set());
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [cardAtomId, setCardAtomId] = useState<string | null>(null);
  const theory = useTheory(setCardAtomId);
  const openSound = (atomId: string) => (theory.names(atomId) ? theory.open({ atomId, withCard: true }) : setCardAtomId(atomId));
  const player = useWavePlayer(sound);
  const port = useRef<RecorderPort | null>(null);
  // The room between tries: the next try is judged against it (plan 91, phase 9, M2).
  const ear = useRoomEar({ listening: phase === 'idle', createPort: createEarPort, canListen });
  const live = useRef(true);
  /** A try is being finished — the automatic stop and the button must not both send it. */
  const stopping = useRef(false);
  /** The latest `finish` / `giveUp`, for the automatic stop's timer. */
  const onAuto = useRef<{ stop: () => void; silent: () => void }>({ stop: () => undefined, silent: () => undefined });

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      port.current?.cancel();
      // Closing the port deletes every try file of this visit.
      port.current?.close();
      port.current = null;
    };
  }, []);

  /* ── The words ─────────────────────────────────────────────────────── */

  const loadWords = useCallback(async () => {
    setLoad({ state: 'loading' });
    const kept = await cache.words(exerciseId);
    if (local) {
      setLoad(kept ? { state: 'ready', data: kept } : { state: 'offline' });
      return;
    }
    try {
      const data = await fetchTrainerWords(exerciseId, attemptId);
      await cache.keepWords(exerciseId, data);
      if (live.current) setLoad({ state: 'ready', data });
    } catch (e) {
      if (!live.current) return;
      if (kept) setLoad({ state: 'ready', data: kept });
      else setLoad(e instanceof ApiError && e.status !== null && e.status < 500 ? { state: 'failed' } : { state: 'offline' });
    }
  }, [attemptId, cache, exerciseId, local]);

  useEffect(() => {
    void loadWords();
  }, [loadWords]);

  const words = load.state === 'ready' ? load.data.words : [];
  const lang = load.state === 'ready' ? load.data.language : 'nb';
  const current = words[Math.min(index, Math.max(0, words.length - 1))];
  const currentKey = current ? wordKey(current) : null;

  /** The word as the passage writes it — «Oslo», not «oslo». */
  const written = useMemo(() => {
    if (!current) return '';
    const text = prompts.find(p => p.id === current.itemId)?.text ?? '';
    return tokenize(text).find(tok => tok.w.toLowerCase() === current.word)?.w ?? current.word;
  }, [current, prompts]);

  /* ── The reference ─────────────────────────────────────────────────── */

  const loadReference = useCallback(
    async (word: TrainerWord) => {
      const key = wordKey(word);
      setRefs(all => ({ ...all, [key]: { state: 'loading' } }));
      let next: RefState;
      try {
        if (!online || local) {
          const kept = await cache.lookup(lang, word.word);
          next = kept ? { state: 'ready', reference: kept } : { state: 'offline' };
        } else {
          const reference = await cache.reference(lang, word.word, () =>
            fetchTrainerReference(exerciseId, attemptId, word.itemId, word.word),
          );
          next = { state: 'ready', reference };
        }
      } catch {
        const kept = await cache.lookup(lang, word.word).catch(() => null);
        next = kept ? { state: 'ready', reference: kept } : { state: 'failed' };
      }
      if (live.current) setRefs(all => ({ ...all, [key]: next }));
    },
    [attemptId, cache, exerciseId, lang, local, online],
  );

  const refState = currentKey ? refs[currentKey] : undefined;
  useEffect(() => {
    if (!current || refState !== undefined) return;
    void loadReference(current);
  }, [current, refState, loadReference]);

  // The network came back: a word that could not be fetched is asked again.
  useEffect(() => {
    if (online && current && refState?.state === 'offline') void loadReference(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  /* ── A try ─────────────────────────────────────────────────────────── */

  function go(to: number) {
    if (phase !== 'idle') return;
    player.stop();
    setIndex(to);
    setError(null);
  }

  async function begin() {
    if (!current) return;
    player.stop();
    setError(null);
    if (port.current === null) {
      const next = createPort();
      const opened = await next.open();
      if (opened !== 'ok') {
        next.close();
        setError(t(opened === 'denied' ? 'exerciseRunner.readAloud.trainer.micDenied' : 'exerciseRunner.readAloud.trainer.micMissing'));
        return;
      }
      port.current = next;
    }
    if ((await port.current.start()) !== 'ok') {
      setError(t('exerciseRunner.readAloud.trainer.micMissing'));
      return;
    }
    setPhase('rec');
  }

  /** No voice in the try: nothing to send, nothing to draw (step 13a). */
  function giveUp() {
    if (stopping.current) return;
    port.current?.cancel();
    setPhase('idle');
    setError(t('exerciseRunner.readAloud.trainer.nothingHeard'));
  }

  async function finish() {
    const active = port.current;
    const word = current;
    if (active === null || !word || stopping.current) return;
    stopping.current = true;
    const key = wordKey(word);
    setPhase('sending');
    let assetId: string | null = null;
    try {
      const capture = await active.stop();
      if (capture === null) throw new Error('No take');
      const recorded: Try = {
        path: capture.path,
        totalMs: capture.seconds * 1000,
        peaks: capture.envelope,
        heard: null,
        result: null,
      };
      ({ assetId } = await uploadRecording({
        path: capture.path,
        mimeType: capture.mimeType,
        size: capture.size,
        attemptId,
        filename: recordingFilename(word.itemId, 0, capture.mimeType),
      }));
      setPhase('checking');
      const processed = await untilProcessed(assetId);
      if (processed.peaks !== null && processed.peaks.length > 0 && processed.durationMs) {
        recorded.peaks = processed.peaks;
        recorded.totalMs = processed.durationMs;
      }
      try {
        const result = await checkSentence(exerciseId, attemptId, {
          itemId: word.itemId,
          sentence: written,
          recordingAssetId: assetId,
          explanationLanguage: language,
        });
        if (result.ai.status === 'refused' && result.ai.reason === 'no_speech') {
          // The server found no voice once the silence was cut; the wave stays (Q3).
          setError(t('exerciseRunner.readAloud.trainer.nothingHeard'));
        } else {
          recorded.result = result;
        }
        recorded.heard = heardWord(result.feedback?.words ?? [], word.word, recorded.totalMs);
        const unclear =
          (recorded.heard?.accuracy !== null && recorded.heard?.accuracy !== undefined && recorded.heard.accuracy < WEAK_BELOW) ||
          (recorded.heard?.marks.some(m => m.weak) ?? false);
        if (unclear) setWeakHere(all => new Set(all).add(key));
      } catch (e) {
        if (e instanceof ApiError && (e.status === 403 || e.status === 409)) setClosed(true);
        else setError(t('exerciseRunner.readAloud.trainer.failed'));
      }
      // The wave and «listen to yourself» stay even when the try was not heard (Q3).
      if (live.current) setTries(all => ({ ...all, [key]: recorded }));
    } catch {
      setError(t('exerciseRunner.readAloud.trainer.failed'));
    } finally {
      // A try is not a hand-in: the recording never stays, and a failed delete costs storage only.
      if (assetId !== null) deleteMediaAsset(assetId).catch(() => undefined);
      stopping.current = false;
      if (live.current) setPhase('idle');
    }
  }

  onAuto.current = { stop: () => void finish(), silent: giveUp };

  // The automatic stop listens while a try records.
  useEffect(() => {
    if (phase !== 'rec') return;
    const began = Date.now();
    const auto = createAutoStop(WORD_TIMING, ear.heard(began));
    const timer = setInterval(() => {
      const active = port.current;
      if (active === null) return;
      const verdict = auto.feed(active.loudness(), Date.now() - began);
      if (verdict === 'go') return;
      clearInterval(timer);
      if (verdict === 'stop') onAuto.current.stop();
      else onAuto.current.silent();
    }, AUTO_STOP_POLL_MS);
    return () => clearInterval(timer);
  }, [phase, ear]);

  /* ── The waves ─────────────────────────────────────────────────────── */

  const reference = refState?.state === 'ready' && refState.reference.status === 'ok' ? refState.reference : null;
  const attempt = currentKey ? tries[currentKey] : undefined;
  const span = attempt?.heard?.span ?? { fromMs: 0, toMs: attempt?.totalMs ?? 0 };

  const refTrack: WaveTrack | null = reference
    ? {
        key: 'reference',
        label: t('exerciseRunner.readAloud.trainer.reference'),
        peaks: reference.peaks,
        lengthMs: reference.durationMs,
        marks: referenceMarks(reference.sounds),
      }
    : null;
  const tryTrack: WaveTrack | null = attempt
    ? {
        key: 'try',
        label: t('exerciseRunner.readAloud.trainer.yours'),
        peaks: slicePeaks(attempt.peaks, attempt.totalMs, span),
        lengthMs: span.toMs - span.fromMs,
        marks: attempt.heard?.marks ?? [],
      }
    : null;
  const scaleMs = sharedScaleMs(refTrack?.lengthMs, tryTrack?.lengthMs);

  function playWave(key: string) {
    if (player.key === key) {
      player.stop();
      return;
    }
    if (key === 'reference' && reference) {
      void player.play({ key, url: reference.url, speed });
    } else if (key === 'try' && attempt) {
      void player.play({ key, url: attempt.path, fromMs: span.fromMs, toMs: span.toMs, speed });
    }
  }

  /* ── The screen ────────────────────────────────────────────────────── */

  const recording = phase === 'rec';
  const working = phase === 'sending' || phase === 'checking';
  const canSay = online && !local && !closed;
  const weak = current ? current.weak || weakHere.has(wordKey(current)) : false;
  /** The model answered, but the word is not in what it heard: nothing about it was measured. */
  const untimed = attempt !== undefined && attempt.result?.ai.status === 'ok' && attempt.heard === null;

  let body: React.ReactNode;
  if (load.state === 'loading') {
    body = <ActivityIndicator color={colors.accentBase} style={styles.center} />;
  } else if (load.state === 'offline' || load.state === 'failed') {
    body = (
      <View style={styles.center}>
        <Text style={styles.note}>
          {t(load.state === 'offline' ? 'exerciseRunner.readAloud.trainer.offlineNoWords' : 'exerciseRunner.readAloud.trainer.loadFailed')}
        </Text>
        <Pressable accessibilityRole="button" style={styles.ghost} onPress={() => void loadWords()}>
          <Text style={styles.ghostText}>{t('exerciseRunner.readAloud.trainer.retry')}</Text>
        </Pressable>
      </View>
    );
  } else if (!current) {
    body = <Text style={[styles.note, styles.center]}>{t('exerciseRunner.readAloud.trainer.empty')}</Text>;
  } else {
    body = (
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.position}>
          {t('exerciseRunner.readAloud.trainer.position', { n: index + 1, total: words.length })}
        </Text>
        <View style={styles.wordRow}>
          <Text style={styles.word} accessibilityRole="header">
            {written}
          </Text>
          {weak ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{t('exerciseRunner.readAloud.trainer.weak')}</Text>
            </View>
          ) : null}
        </View>

        <ReferenceLine
          state={refState}
          playing={player.key === 'reference'}
          loading={player.loading && player.key === 'reference'}
          speed={speed}
          onListen={() => playWave('reference')}
          onSpeed={() => setSpeed(s => (s === 1 ? 0.75 : 1))}
          onRetry={() => current && void loadReference(current)}
          disabled={recording || working}
          t={t}
          styles={styles}
          colors={colors}
        />

        {refTrack || tryTrack ? (
          <>
            <WordView
              reference={refTrack}
              attempt={tryTrack}
              scaleMs={scaleMs}
              playing={player.key}
              position={player.position}
              onPlay={playWave}
              disabled={recording || working}
              onOpenSound={openSound}
            />
            <Text style={styles.hint}>{t('exerciseRunner.readAloud.trainer.tapHint')}</Text>
          </>
        ) : null}

        {attempt?.heard?.accuracy !== null && attempt?.heard?.accuracy !== undefined ? (
          <Text style={styles.score}>
            {t('exerciseRunner.readAloud.trainer.score', { score: Math.round(attempt.heard.accuracy) })}
          </Text>
        ) : null}
        {untimed ? <Text style={styles.note}>{t('exerciseRunner.readAloud.trainer.notTimed')}</Text> : null}

        {closed ? (
          <Text style={styles.note}>{t('exerciseRunner.readAloud.trainer.closed')}</Text>
        ) : !canSay ? (
          <Text style={styles.note}>{t('exerciseRunner.readAloud.trainer.offline')}</Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(recording ? 'exerciseRunner.readAloud.trainer.stop' : 'exerciseRunner.readAloud.trainer.say')}
            disabled={working}
            onPress={() => void (recording ? finish() : begin())}
            style={[styles.say, recording && styles.sayLive, working && styles.off]}
          >
            {working ? (
              <View style={styles.sayRow}>
                <ActivityIndicator size="small" color={colors.accentBase} />
                <Text style={styles.sayText}>
                  {t(phase === 'sending' ? 'exerciseRunner.readAloud.trainer.sending' : 'exerciseRunner.readAloud.trainer.checking')}
                </Text>
              </View>
            ) : (
              <Text style={styles.sayText}>
                {t(recording ? 'exerciseRunner.readAloud.trainer.stop' : 'exerciseRunner.readAloud.trainer.say')}
              </Text>
            )}
          </Pressable>
        )}
        {error !== null ? <Text style={styles.note}>{error}</Text> : null}

        {/* An unmeasured word has no remarks to make — «it reads well» would be a lie (step 13a). */}
        {attempt?.result && !untimed ? <PrecheckPanel result={attempt.result} /> : null}
      </ScrollView>
    );
  }

  const idle = phase === 'idle';
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => idle && onClose()}>
      <View style={styles.screen}>
        <View style={styles.head}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('exerciseRunner.readAloud.trainer.close')}
            disabled={!idle}
            onPress={onClose}
            hitSlop={8}
            style={[styles.step, !idle && styles.off]}
          >
            <Text style={styles.stepText}>✕</Text>
          </Pressable>
          <Text style={styles.title}>{t('exerciseRunner.readAloud.trainer.title')}</Text>
          {load.state === 'ready' && teachesTheory(load.data.language) ? <TheoryButton /> : null}
        </View>
        <View style={styles.flex}>{body}</View>
        {words.length > 1 ? (
          <View style={styles.nav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('exerciseRunner.readAloud.trainer.previous')}
              disabled={index === 0 || !idle}
              onPress={() => go(index - 1)}
              style={[styles.step, styles.flex, (index === 0 || !idle) && styles.off]}
            >
              <Text style={styles.stepText}>‹</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('exerciseRunner.readAloud.trainer.next')}
              disabled={index >= words.length - 1 || !idle}
              onPress={() => go(index + 1)}
              style={[styles.step, styles.flex, (index >= words.length - 1 || !idle) && styles.off]}
            >
              <Text style={styles.stepText}>›</Text>
            </Pressable>
          </View>
        ) : null}
        {theory.element}
        <SoundCardModal
          atomId={cardAtomId}
          backLabel={t('exerciseRunner.readAloud.trainer.title')}
          onClose={() => setCardAtomId(null)}
        />
      </View>
    </Modal>
  );
}

/** «Listen» with its speed, or why there is nothing to listen to. */
function ReferenceLine({
  state,
  playing,
  loading,
  speed,
  onListen,
  onSpeed,
  onRetry,
  disabled,
  t,
  styles,
  colors,
}: {
  state: RefState | undefined;
  playing: boolean;
  loading: boolean;
  speed: number;
  onListen: () => void;
  onSpeed: () => void;
  onRetry: () => void;
  disabled: boolean;
  t: ReturnType<typeof useTranslation>['t'];
  styles: ReturnType<typeof makeStyles>;
  colors: ColorScheme;
}) {
  if (state === undefined || state.state === 'loading') {
    return (
      <View style={styles.sayRow}>
        <ActivityIndicator size="small" color={colors.accentBase} />
        <Text style={styles.note}>{t('exerciseRunner.readAloud.trainer.refLoading')}</Text>
      </View>
    );
  }
  if (state.state === 'offline') {
    return <Text style={styles.note}>{t('exerciseRunner.readAloud.trainer.offlineNoRef')}</Text>;
  }
  if (state.state === 'failed') {
    return (
      <View style={styles.sayRow}>
        <Text style={[styles.note, styles.flex]}>{t('exerciseRunner.readAloud.trainer.refFailed')}</Text>
        <Pressable accessibilityRole="button" style={styles.ghost} onPress={onRetry}>
          <Text style={styles.ghostText}>{t('exerciseRunner.readAloud.trainer.retry')}</Text>
        </Pressable>
      </View>
    );
  }
  if (state.reference.status === 'none') {
    return (
      <View style={styles.noRef}>
        <Text style={styles.note}>{t(noReferenceKey(state.reference.reason))}</Text>
        <Text style={styles.note}>{t('exerciseRunner.readAloud.trainer.noRefHint')}</Text>
      </View>
    );
  }
  return (
    <View style={styles.listenRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('exerciseRunner.readAloud.trainer.listen')}
        accessibilityState={{ selected: playing, disabled }}
        disabled={disabled}
        onPress={onListen}
        style={[styles.listen, styles.flex, disabled && styles.off]}
      >
        {loading ? <ActivityIndicator size="small" color={colors.text} /> : null}
        <Text style={styles.listenText}>
          {playing ? '■ ' : '▶ '}
          {t('exerciseRunner.readAloud.trainer.listen')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={t('exerciseRunner.readAloud.trainer.slower')}
        accessibilityState={{ checked: speed !== 1 }}
        onPress={onSpeed}
        style={[styles.speed, speed !== 1 && styles.speedOn]}
      >
        <Text style={styles.speedText}>0,75×</Text>
      </Pressable>
    </View>
  );
}

type NoRefKey =
  | 'exerciseRunner.readAloud.trainer.noRefTone'
  | 'exerciseRunner.readAloud.trainer.noRefLexicon'
  | 'exerciseRunner.readAloud.trainer.noRefAmbiguous'
  | 'exerciseRunner.readAloud.trainer.noRef';

/** Why there is no reference, in the learner's words. */
export function noReferenceKey(reason: string): NoRefKey {
  switch (reason) {
    case 'tone_mismatch':
    case 'tone_unsure':
      return 'exerciseRunner.readAloud.trainer.noRefTone';
    case 'not_in_lexicon':
      return 'exerciseRunner.readAloud.trainer.noRefLexicon';
    case 'tone_ambiguous':
      return 'exerciseRunner.readAloud.trainer.noRefAmbiguous';
    default:
      return 'exerciseRunner.readAloud.trainer.noRef';
  }
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    flex: { flex: 1 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
    title: { fontSize: 17, fontWeight: '600', color: colors.text },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24 },
    scroll: { padding: 16, gap: 14 },
    position: { fontSize: 12, color: colors.neutral500 },
    wordRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
    word: { fontSize: 40, fontWeight: '600', color: colors.text },
    badge: { borderRadius: 10, backgroundColor: colors.accent800, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { fontSize: 12, color: colors.text },
    listenRow: { flexDirection: 'row', gap: 10 },
    listen: {
      minHeight: 48,
      borderRadius: 14,
      backgroundColor: colors.accent800,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    listenText: { fontSize: 16, fontWeight: '500', color: colors.text },
    speed: {
      minWidth: 64,
      minHeight: 48,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.neutral800,
      alignItems: 'center',
      justifyContent: 'center',
    },
    speedOn: { borderColor: colors.accentBase, backgroundColor: colors.accent900 },
    speedText: { fontSize: 14, color: colors.text },
    noRef: { gap: 4 },
    hint: { fontSize: 12, color: colors.neutral600 },
    score: { fontSize: 15, color: colors.text },
    say: {
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.accentBase,
      minHeight: 52,
      paddingVertical: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sayLive: { backgroundColor: colors.accent900 },
    sayRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sayText: { fontSize: 16, fontWeight: '500', color: colors.accentBase },
    nav: { flexDirection: 'row', gap: 10, padding: 16 },
    step: {
      minWidth: 48,
      minHeight: 44,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.neutral800,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepText: { fontSize: 22, color: colors.text },
    ghost: {
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.neutral800,
      paddingHorizontal: 14,
      minHeight: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ghostText: { fontSize: 14, color: colors.text },
    off: { opacity: 0.5 },
    note: { fontSize: 13, color: colors.neutral400, lineHeight: 18 },
  });
