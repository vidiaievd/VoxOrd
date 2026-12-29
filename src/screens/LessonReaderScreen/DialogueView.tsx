import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { useModal } from '../../providers/ModalProvider';
import { useTranslation } from '../../i18n';
import type { ReaderGlossaryEntry } from '../../api/lessons';
import type { WordCaptureSource } from '../../api/personalVocabulary';
import type { LessonParagraph } from '../../api/types';
import type { ColorScheme } from '../../theme/colors';
import { Icon, Spinner } from '../../components/ui';
import { isTimed, type DialoguePlayer } from '../../hooks/useDialoguePlayer';
import { lineSegments } from '../../lib/text/dialogueLine';
import { plainText, readerBlocks, type Inline, type ReaderBlock } from '../../lib/text/readerBlocks';
import { sentenceAt, wordRuns } from '../../lib/text/wordRuns';
import { useReaderCapture } from './captureContext';
import { LINE_HEIGHT, ParagraphView, speakerTone } from './ParagraphView';

interface DialogueViewProps {
  paragraphs: readonly LessonParagraph[];
  glossary: readonly ReaderGlossaryEntry[];
  player: DialoguePlayer;
  fontSize: number;
}

type LineBlock = Extract<ReaderBlock, { kind: 'turn' | 'text' }>;

const NO_WORDS: NonNullable<LessonParagraph['words']> = [];
const NO_GLOSSARY: Map<string, ReaderGlossaryEntry> = new Map();

/** The one block of a paragraph that is a line or a remark; null for anything else in it. */
function lineOf(blocks: readonly ReaderBlock[]): LineBlock | null {
  const [only] = blocks;
  return blocks.length === 1 && (only?.kind === 'turn' || only?.kind === 'text') ? only : null;
}

/**
 * A dialogue lesson, laid out as in a textbook (platform plan 107): the speaker and the words on
 * one line, ▷ beside each line of the recording, the translation of a line behind a word that
 * appears once the line was played, the lesson's words underlined. Listening comes first — no
 * colours follow the recording and no pronunciation is drawn; the sounding line shows ❚❚.
 */
export function DialogueView({ paragraphs, glossary, player, fontSize }: DialogueViewProps) {
  const lines = useMemo(() => paragraphs.map(p => readerBlocks(p.target)), [paragraphs]);
  const entries = useMemo(() => new Map(glossary.map(e => [e.id, e])), [glossary]);
  /** The line the learner last played or stopped: its translation is on offer. */
  const [touched, setTouched] = useState<number | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());

  const toggleTranslation = (index: number) =>
    setOpened(prev => {
      const next = new Set(prev);
      if (!next.delete(index)) next.add(index);
      return next;
    });

  return (
    <View style={layout.lines}>
      {paragraphs.map((paragraph, i) => {
        const blocks = lines[i]!;
        // The recording's token: the player above has it.
        if (blocks.length === 0) return null;
        const line = lineOf(blocks);
        if (!line) {
          return (
            <ParagraphView
              key={i}
              paragraph={paragraph}
              paragraphIndex={i}
              glossaryIndex={NO_GLOSSARY}
              textStyle={{ fontSize, tone: 'plain' }}
            />
          );
        }
        const timed = isTimed(paragraph);
        return (
          <DialogueLine
            key={i}
            paragraph={paragraph}
            index={i}
            block={line}
            entries={entries}
            fontSize={fontSize}
            play={
              timed
                ? {
                    on: player.current === i,
                    loading: player.loading === i,
                    failed: player.failed === i,
                    toggle: () => {
                      setTouched(i);
                      player.toggleLine(i);
                    },
                  }
                : null
            }
            // Without ▷ there is nothing to press first.
            translationOffered={!timed || touched === i}
            translationOpen={opened.has(i)}
            onToggleTranslation={() => toggleTranslation(i)}
          />
        );
      })}
    </View>
  );
}

interface DialogueLineProps {
  paragraph: LessonParagraph;
  index: number;
  block: LineBlock;
  entries: ReadonlyMap<string, ReaderGlossaryEntry>;
  fontSize: number;
  /** Null for a line without its time in the recording, and for a remark. */
  play: { on: boolean; loading: boolean; failed: boolean; toggle: () => void } | null;
  translationOffered: boolean;
  translationOpen: boolean;
  onToggleTranslation: () => void;
}

function DialogueLine({
  paragraph,
  index,
  block,
  entries,
  fontSize,
  play,
  translationOffered,
  translationOpen,
  onToggleTranslation,
}: DialogueLineProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const styles = makeStyles(colors, fontSize);
  const isTurn = block.kind === 'turn';

  return (
    <View style={layout.line}>
      {isTurn && (
        <View style={layout.playColumn}>
          {play && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${
                play.on ? t('lessonReader.narration.pause') : t('lessonReader.narration.play')
              }: ${plainText(block.inlines)}`}
              hitSlop={PLAY_HIT_SLOP}
              onPress={play.toggle}
              style={[layout.play, { height: styles.text.lineHeight }]}
            >
              {play.loading ? (
                <Spinner size={16} color={colors.neutral400} />
              ) : (
                <Icon
                  name={play.on ? 'Pause' : 'Play'}
                  size={18}
                  color={play.on ? colors.accent300 : colors.neutral400}
                />
              )}
            </Pressable>
          )}
        </View>
      )}
      <View style={layout.body}>
        <Text style={styles.text}>
          {isTurn && (
            <Text style={[layout.speaker, { color: speakerTone(block.speaker, colors) }]}>
              {`${block.speaker}: `}
            </Text>
          )}
          <LineText
            markdown={paragraph.target}
            inlines={block.inlines}
            words={paragraph.words ?? NO_WORDS}
            paragraphIndex={index}
            entries={entries}
          />
        </Text>
        {play?.failed && (
          <Text style={[typography.meta, { color: colors.neutral400 }]}>
            {t('lessonReader.narration.error')}
          </Text>
        )}
        {paragraph.translation && (translationOpen || translationOffered) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              translationOpen
                ? `${t('lessonReader.hideLineTranslation')}: ${paragraph.translation}`
                : t('lessonReader.showLineTranslation')
            }
            accessibilityState={{ expanded: translationOpen }}
            hitSlop={8}
            onPress={onToggleTranslation}
            style={layout.translation}
          >
            <Text style={translationOpen ? styles.translation : styles.translationWord}>
              {translationOpen ? paragraph.translation : t('lessonReader.lineTranslation')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The words of a line. A lesson word opens its card — either piece of a split phrase the same
 * one; any other word offers «Add to my words», as in a text (plan 75).
 */
function LineText({
  markdown,
  inlines,
  words,
  paragraphIndex,
  entries,
}: {
  markdown: string;
  inlines: Inline[];
  words: NonNullable<LessonParagraph['words']>;
  paragraphIndex: number;
  entries: ReadonlyMap<string, ReaderGlossaryEntry>;
}) {
  const { colors } = useTheme();
  const { show, config } = useModal();
  const capture = useReaderCapture();
  const line = useMemo(() => plainText(inlines), [inlines]);
  const segments = useMemo(
    () => lineSegments(markdown, inlines, words),
    [markdown, inlines, words],
  );

  const sourceAt = (offset: number): WordCaptureSource | null =>
    capture
      ? {
          targetLanguage: capture.targetLanguage,
          sourceVariantId: capture.variantId,
          sourceParagraph: paragraphIndex,
          contextSentence: sentenceAt(line, offset) || null,
        }
      : null;

  return (
    <>
      {segments.map(segment => {
        const emphasis = [segment.bold && layout.bold, segment.italic && layout.italic];
        const entry = segment.itemId === null ? undefined : entries.get(segment.itemId);
        if (entry) {
          const source = sourceAt(segment.start);
          const selected = config?.type === 'glossary' && config.entry === entry;
          return (
            <Text
              key={segment.start}
              style={[
                emphasis,
                selected
                  ? { backgroundColor: colors.accent800, color: colors.accent100 }
                  : layout.lessonWord,
              ]}
              onPress={() =>
                show({
                  type: 'glossary',
                  entry,
                  // The item's own form: a piece of a phrase («ser») is another word.
                  ...(source ? { capture: { surfaceForm: entry.word, source } } : {}),
                })
              }
            >
              {segment.text}
            </Text>
          );
        }
        return (
          <Text key={segment.start} style={emphasis}>
            {capture
              ? wordRuns(segment.text).map(run =>
                  run.isWord ? (
                    <Text
                      key={run.start}
                      onPress={() => {
                        const source = sourceAt(segment.start + run.start);
                        if (source) show({ type: 'addWord', surfaceForm: run.text, source });
                      }}
                    >
                      {run.text}
                    </Text>
                  ) : (
                    run.text
                  ),
                )
              : segment.text}
          </Text>
        );
      })}
    </>
  );
}

/** ▷ is drawn as high as a line of text; the finger gets 44 points all the same. */
const PLAY_HIT_SLOP = { top: 8, bottom: 8, left: 12, right: 4 };

const layout = StyleSheet.create({
  lines: { gap: 10 },
  line: { flexDirection: 'row' },
  // Kept empty beside a line without its time, so the lines stand under one another.
  playColumn: { width: 30 },
  play: { justifyContent: 'center', alignItems: 'flex-start' },
  body: { flex: 1 },
  speaker: { fontWeight: '700' },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  lessonWord: { textDecorationLine: 'underline' },
  translation: { alignSelf: 'flex-start', paddingVertical: 2 },
});

const makeStyles = (colors: ColorScheme, fontSize: number) =>
  StyleSheet.create({
    text: {
      fontSize,
      lineHeight: LINE_HEIGHT[fontSize] ?? Math.round(fontSize * 1.65),
      color: colors.neutral200,
    },
    translationWord: { fontSize: 14, lineHeight: 20, color: colors.accent300 },
    translation: { fontSize: 15, lineHeight: 22, color: colors.neutral400, fontStyle: 'italic' },
  });
