import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { useModal } from '../../providers/ModalProvider';
import { useTranslation } from '../../i18n';
import type { ReaderGlossaryEntry } from '../../api/lessons';
import type { WordCaptureSource } from '../../api/personalVocabulary';
import type { LessonParagraph } from '../../api/types';
import type { ColorScheme } from '../../theme/colors';
import { Icon, Spinner, type IconName } from '../../components/ui';
import { radii } from '../../theme/spacing';
import { isTimed, type DialoguePlayer } from '../../hooks/useDialoguePlayer';
import { lineSegments } from '../../lib/text/dialogueLine';
import { plainText, readerBlocks, type Inline, type ReaderBlock } from '../../lib/text/readerBlocks';
import { sentenceAt, wordRuns } from '../../lib/text/wordRuns';
import { useReaderCapture } from './captureContext';
import { LINE_HEIGHT, ParagraphView, speakerTone } from './ParagraphView';
import { WaveDivider } from './WaveDivider';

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
 * one line, the lesson's words underlined. At the right edge of every line stand its two buttons,
 * always in the same place: ▷ plays the line alone, 文A opens its translation under it. No colours
 * follow the recording and no pronunciation is drawn; the sounding line shows ❚❚.
 *
 * What stands before the recording's token is the task, told in the learner's language: a rule
 * parts it from the dialogue. A remark («Ingrid sover.») is in italics and quieter than a line.
 */
export function DialogueView({ paragraphs, glossary, player, fontSize }: DialogueViewProps) {
  const lines = useMemo(() => paragraphs.map(p => readerBlocks(p.target)), [paragraphs]);
  const entries = useMemo(() => new Map(glossary.map(e => [e.id, e])), [glossary]);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());

  // -1 without a recording: then nothing tells the task from the dialogue.
  const recordingAt = lines.findIndex(blocks => blocks.length === 0);
  const hasTask = lines.slice(0, Math.max(recordingAt, 0)).some(blocks => blocks.length > 0);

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
        if (blocks.length === 0) {
          return hasTask && i === recordingAt ? <WaveDivider key={i} /> : null;
        }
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
        return (
          <DialogueLine
            key={i}
            paragraph={paragraph}
            index={i}
            block={line}
            entries={entries}
            fontSize={fontSize}
            isTask={i < recordingAt}
            play={
              isTimed(paragraph)
                ? {
                    on: player.current === i,
                    loading: player.loading === i,
                    failed: player.failed === i,
                    toggle: () => player.toggleLine(i),
                  }
                : null
            }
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
  /** Part of the task, not of the dialogue: its words are not the language being learned. */
  isTask: boolean;
  /** Null for a line without its time in the recording, and for a remark. */
  play: { on: boolean; loading: boolean; failed: boolean; toggle: () => void } | null;
  translationOpen: boolean;
  onToggleTranslation: () => void;
}

function DialogueLine({
  paragraph,
  index,
  block,
  entries,
  fontSize,
  isTask,
  play,
  translationOpen,
  onToggleTranslation,
}: DialogueLineProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const styles = makeStyles(colors, fontSize);
  const isTurn = block.kind === 'turn';
  const isRemark = !isTurn && !isTask;
  const words = plainText(block.inlines);

  return (
    <View>
      <View style={layout.line}>
        <Text style={[styles.text, isRemark && styles.remark]}>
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
            capturable={!isTask}
          />
        </Text>
        {(isTurn || paragraph.translation) && (
          <View style={layout.buttons}>
            {play && (
              <LineButton
                icon={play.on ? 'Pause' : 'Play'}
                label={`${
                  play.on ? t('lessonReader.narration.pause') : t('lessonReader.narration.play')
                }: ${words}`}
                active={play.on}
                loading={play.loading}
                onPress={play.toggle}
              />
            )}
            {paragraph.translation ? (
              <LineButton
                icon="Translate"
                label={`${
                  translationOpen
                    ? t('lessonReader.hideLineTranslation')
                    : t('lessonReader.showLineTranslation')
                }: ${words}`}
                active={translationOpen}
                expanded={translationOpen}
                onPress={onToggleTranslation}
              />
            ) : (
              // Its place is kept, so every ▷ stands under the one above.
              <View style={layout.buttonPlace} />
            )}
          </View>
        )}
      </View>
      {play?.failed && (
        <Text style={[typography.meta, { color: colors.neutral400 }]}>
          {t('lessonReader.narration.error')}
        </Text>
      )}
      {paragraph.translation && translationOpen ? (
        <Text style={styles.translation}>{paragraph.translation}</Text>
      ) : null}
    </View>
  );
}

/** One of a line's two buttons: outlined, so it reads as a button; coloured while it is on. */
function LineButton({
  icon,
  label,
  active,
  loading = false,
  expanded,
  onPress,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  loading?: boolean;
  expanded?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      hitSlop={BUTTON_HIT_SLOP}
      onPress={onPress}
      style={({ pressed }) => [
        layout.buttonPlace,
        layout.button,
        { borderColor: active ? colors.accentBase : colors.neutral700 },
        pressed && { backgroundColor: colors.surface },
      ]}
    >
      {loading ? (
        <Spinner size={16} color={colors.neutral400} />
      ) : (
        <Icon name={icon} size={16} color={active ? colors.accent300 : colors.neutral400} />
      )}
    </Pressable>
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
  capturable,
}: {
  markdown: string;
  inlines: Inline[];
  words: NonNullable<LessonParagraph['words']>;
  paragraphIndex: number;
  entries: ReadonlyMap<string, ReaderGlossaryEntry>;
  /** Whether a word of it may join «My words». */
  capturable: boolean;
}) {
  const { colors } = useTheme();
  const { show, config } = useModal();
  const reader = useReaderCapture();
  const capture = capturable ? reader : null;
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

const BUTTON_SIZE = 32;
const BUTTON_GAP = 8;
/** The finger gets 42 points in height and 40 in width, and never the neighbour's. */
const BUTTON_HIT_SLOP = { top: 5, bottom: 5, left: 4, right: 4 };

const layout = StyleSheet.create({
  lines: { gap: 10 },
  line: { flexDirection: 'row', alignItems: 'flex-start' },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: BUTTON_GAP,
    width: BUTTON_SIZE * 2 + BUTTON_GAP,
    marginLeft: 12,
  },
  buttonPlace: { width: BUTTON_SIZE, height: BUTTON_SIZE },
  button: {
    borderWidth: 1,
    borderRadius: radii.plate,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speaker: { fontWeight: '700' },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  lessonWord: { textDecorationLine: 'underline' },
});

const makeStyles = (colors: ColorScheme, fontSize: number) => {
  const lineHeight = LINE_HEIGHT[fontSize] ?? Math.round(fontSize * 1.65);
  return StyleSheet.create({
    text: {
      flex: 1,
      fontSize,
      lineHeight,
      // The first line of words stands level with the middle of the buttons.
      paddingTop: Math.max(0, (BUTTON_SIZE - lineHeight) / 2),
      color: colors.neutral200,
    },
    remark: { fontStyle: 'italic', color: colors.neutral500 },
    // Upright: italics are the narrator's.
    translation: { marginTop: 2, fontSize: 15, lineHeight: 22, color: colors.neutral400 },
  });
};
