import React, { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { useModal } from '../../providers/ModalProvider';
import type { ReaderGlossaryEntry } from '../../api/lessons';
import type { WordCaptureSource } from '../../api/personalVocabulary';
import type { LessonParagraph } from '../../api/types';
import { lineSegments } from '../../lib/text/dialogueLine';
import { plainText, type Inline } from '../../lib/text/readerBlocks';
import { sentenceAt, wordRuns } from '../../lib/text/wordRuns';
import { useReaderCapture } from './captureContext';
import { NotedText } from './NotedText';

/**
 * The words of a line. A lesson word opens its card — either piece of a split phrase the same
 * one; any other word offers «Add to my words», as in a text (plan 75).
 */
export function LineText({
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
            <NotedText
              key={segment.start}
              inlines={inlines}
              text={segment.text}
              offset={segment.start}
              draw={text => (
                <Text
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
                  {text}
                </Text>
              )}
            />
          );
        }
        return (
          <NotedText
            key={segment.start}
            inlines={inlines}
            text={segment.text}
            offset={segment.start}
            draw={(text, start) => (
              <Text style={emphasis}>
                {capture
                  ? wordRuns(text).map(run =>
                      run.isWord ? (
                        <Text
                          key={run.start}
                          onPress={() => {
                            const from = sourceAt(start + run.start);
                            if (from) show({ type: 'addWord', surfaceForm: run.text, source: from });
                          }}
                        >
                          {run.text}
                        </Text>
                      ) : (
                        run.text
                      ),
                    )
                  : text}
              </Text>
            )}
          />
        );
      })}
    </>
  );
}

const layout = StyleSheet.create({
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  lessonWord: { textDecorationLine: 'underline' },
});
