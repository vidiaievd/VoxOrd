import React, { useContext, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Image } from 'react-native';
import { ColorScheme } from '../../theme/colors';
import { useTheme } from '../../providers/ThemeProvider';
import { useModal } from '../../providers/ModalProvider';
import type { LessonParagraph } from '../../api/types';
import type { LessonTextSpan, ReaderGlossaryEntry } from '../../api/lessons';
import { placeSpanMarks, type SpanMark } from '../../lib/text/spanMarks';
import { getMediaAsset } from '../../api/media';
import { tokenizeGlossary } from '../../utils/tokenizeGlossary';
import { sentenceAt, wordRuns } from '../../lib/text/wordRuns';
import type { WordCaptureSource } from '../../api/personalVocabulary';
import {
  ReaderCaptureContext,
  ReaderTextStyleContext,
  useReaderCapture,
  useReaderTextStyle,
  type ReaderCapture,
  type ReaderTextStyle,
} from './captureContext';
import { Icon } from '../../components/ui';
import { withAlpha } from '../../components/ui/color';
import { useTranslation } from '../../i18n';
import { readerBlocks, type Inline, type ReaderBlock } from '../../lib/text/readerBlocks';
import { inlineOffsets, inlinesText } from '../../lib/prosody/blockOffsets';
import { ProsodyText } from '../../components/prosody/ProsodyText';
import type { TextProsody } from '../../api/prosody';
import type { ProsodyLens } from '../../store/settingsStore';

/** The pronunciation drawn on a paragraph: one lens of the layer made for exactly its text. */
export interface ParagraphProsody {
  lens: ProsodyLens;
  data: TextProsody;
}

interface ProsodyRun {
  prosody: ParagraphProsody;
  /** Index among the paragraph's words of the first word of each run of text. */
  offsets: Map<Inline[], number>;
}

const ProsodyRunContext = React.createContext<ProsodyRun | null>(null);

/** The author's notes placed on a paragraph, and what opens one. */
interface SpanRun {
  placed: Map<Inline[], SpanMark[]>;
  open: (span: LessonTextSpan) => void;
}

const SpanRunContext = React.createContext<SpanRun | null>(null);

/** A run of text drawn with the pronunciation, or `null` when it cannot be placed in the layer. */
function ProsodyInlines({
  inlines,
  style,
}: {
  inlines: Inline[];
  style: { fontSize?: number; color?: string };
}) {
  const run = React.useContext(ProsodyRunContext);
  const offset = run?.offsets.get(inlines);
  if (!run || offset === undefined) return null;
  return (
    <ProsodyText
      text={inlinesText(inlines)}
      layer={run.prosody.data.layer}
      sounds={run.prosody.data.sounds}
      lens={run.prosody.lens}
      tokenOffset={offset}
      fontSize={style.fontSize ?? 17}
      color={style.color ?? '#ffffff'}
    />
  );
}

interface ParagraphViewProps {
  paragraph: LessonParagraph;
  /** Position of the paragraph in the text — where a word saved from it was met. */
  paragraphIndex: number;
  glossaryIndex: Map<string, ReaderGlossaryEntry>;
  /** Size in points and colour by narration progress. */
  textStyle: ReaderTextStyle;
  /** Set when the learner reads with the pronunciation on and this paragraph has a layer. */
  prosody?: ParagraphProsody | null;
  /** The author's notes anchored to this paragraph. */
  spans?: readonly LessonTextSpan[];
  onOpenSpan?: (span: LessonTextSpan) => void;
}

/**
 * One paragraph of a text lesson, drawn from the blocks its Markdown holds — dialogue turns,
 * a quoted document, lists, a table, an image — with the glossary's words tappable inside
 * every run of text, and the paragraph's translation behind the eye.
 */
export function ParagraphView({
  paragraph,
  paragraphIndex,
  glossaryIndex,
  textStyle,
  prosody = null,
  spans,
  onOpenSpan,
}: ParagraphViewProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors, textStyle);
  const [showTranslation, setShowTranslation] = useState(false);
  const blocks = useMemo(() => readerBlocks(paragraph.target), [paragraph.target]);
  const textCapture = useReaderCapture();
  const capture = useMemo<ReaderCapture | null>(
    () => (textCapture ? { ...textCapture, paragraphIndex } : null),
    [textCapture, paragraphIndex],
  );

  const run = useMemo<ProsodyRun | null>(
    () => (prosody ? { prosody, offsets: inlineOffsets(paragraph.target, blocks) } : null),
    [prosody, paragraph.target, blocks],
  );

  const spanRun = useMemo<SpanRun | null>(
    () =>
      spans && spans.length > 0 && onOpenSpan
        ? { placed: placeSpanMarks(paragraph.target, blocks, spans), open: onOpenSpan }
        : null,
    [spans, onOpenSpan, paragraph.target, blocks],
  );

  // A paragraph that held only media the reader plays elsewhere — the narration's token.
  if (blocks.length === 0) return null;

  return (
    <ReaderCaptureContext.Provider value={capture}>
      <ReaderTextStyleContext.Provider value={textStyle}>
      <ProsodyRunContext.Provider value={run}>
      <SpanRunContext.Provider value={spanRun}>
      <View style={[styles.paragraph, textStyle.tone === 'current' && styles.paragraphCurrent]}>
        {blocks.map((block, i) => (
          <BlockView key={i} block={block} glossaryIndex={glossaryIndex} />
        ))}

        {paragraph.translation && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                showTranslation ? t('lessonReader.hideTranslation') : t('lessonReader.showTranslation')
              }
              accessibilityState={{ expanded: showTranslation }}
              onPress={() => setShowTranslation(v => !v)}
              hitSlop={8}
              style={styles.toggle}
            >
              <Icon
                name="Translate"
                size={18}
                color={showTranslation ? colors.accent300 : colors.neutral500}
              />
            </Pressable>
            {showTranslation && <Text style={styles.translation}>{paragraph.translation}</Text>}
          </>
        )}
      </View>
      </SpanRunContext.Provider>
      </ProsodyRunContext.Provider>
      </ReaderTextStyleContext.Provider>
    </ReaderCaptureContext.Provider>
  );
}

function BlockView({
  block,
  glossaryIndex,
}: {
  block: ReaderBlock;
  glossaryIndex: Map<string, ReaderGlossaryEntry>;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors, useReaderTextStyle());

  switch (block.kind) {
    case 'text':
      return (
        <DrawnRun inlines={block.inlines} textStyle={styles.target} wrapStyle={styles.gap}>
          <Text style={[styles.target, styles.gap]}>
            <Inlines inlines={block.inlines} glossaryIndex={glossaryIndex} />
          </Text>
        </DrawnRun>
      );

    case 'heading':
      return (
        <DrawnRun inlines={block.inlines} textStyle={styles.heading} wrapStyle={styles.gap}>
          <Text style={[styles.heading, styles.gap]}>
            <Inlines inlines={block.inlines} glossaryIndex={glossaryIndex} />
          </Text>
        </DrawnRun>
      );

    case 'turn': {
      const tone = speakerTone(block.speaker, colors);
      return (
        <View style={[styles.turn, styles.gap, { borderLeftColor: tone }]}>
          <Text style={[styles.speaker, { color: tone }]}>{block.speaker}</Text>
          <DrawnRun inlines={block.inlines} textStyle={styles.target}>
            <Text style={styles.target}>
              <Inlines inlines={block.inlines} glossaryIndex={glossaryIndex} />
            </Text>
          </DrawnRun>
        </View>
      );
    }

    case 'list':
      return (
        <View style={styles.gap}>
          {block.items.map((item, i) => (
            <View key={i} style={styles.listItem}>
              <Text style={styles.bullet}>•</Text>
              <DrawnRun inlines={item} textStyle={styles.target} wrapStyle={styles.listText}>
                <Text style={[styles.target, styles.listText]}>
                  <Inlines inlines={item} glossaryIndex={glossaryIndex} />
                </Text>
              </DrawnRun>
            </View>
          ))}
        </View>
      );

    case 'table':
      return <TableView block={block} glossaryIndex={glossaryIndex} />;

    case 'image':
      return <LessonImage mediaId={block.mediaId} alt={block.alt} />;

    case 'document':
      return (
        <View style={[styles.document, styles.gap]}>
          {block.blocks.map((inner, i) => (
            <BlockView key={i} block={inner} glossaryIndex={glossaryIndex} />
          ))}
        </View>
      );
  }
}

/**
 * A run of text: drawn with its pronunciation when the learner has it on and the run can be
 * placed in the layer, otherwise as it always is (`children`, with the glossary tappable).
 */
function DrawnRun({
  inlines,
  textStyle,
  wrapStyle,
  children,
}: {
  inlines: Inline[];
  textStyle: object;
  wrapStyle?: object;
  children: React.ReactNode;
}) {
  const run = React.useContext(ProsodyRunContext);
  if (!run || run.offsets.get(inlines) === undefined) return <>{children}</>;
  return (
    <View style={wrapStyle}>
      <ProsodyInlines inlines={inlines} style={StyleSheet.flatten(textStyle)} />
    </View>
  );
}

/**
 * A run of text with its bold and italic. A glossary word opens its card; in a text every
 * other word opens «Add to my words» (plan 75), with the sentence it stands in.
 */
function Inlines({
  inlines,
  glossaryIndex,
}: {
  inlines: Inline[];
  glossaryIndex: Map<string, ReaderGlossaryEntry>;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors, useReaderTextStyle());
  const { show, config } = useModal();
  const capture = useReaderCapture();
  const blockText = useMemo(() => inlines.map((inline) => inline.text).join(''), [inlines]);

  const sourceAt = (offset: number): WordCaptureSource | null =>
    capture
      ? {
          targetLanguage: capture.targetLanguage,
          sourceVariantId: capture.variantId,
          sourceParagraph: capture.paragraphIndex,
          contextSentence: sentenceAt(blockText, offset) || null,
        }
      : null;

  const { t } = useTranslation();
  const spanRun = useContext(SpanRunContext);
  const marks = spanRun?.placed.get(inlines) ?? [];
  // A token is cut where a note begins or ends, so its phrase alone is tinted.
  const cuts = marks.flatMap(mark => [mark.start, mark.end]).sort((a, b) => a - b);
  const hueOf = (mark: SpanMark) =>
    mark.span.kind === 'grammar' ? colors.success : colors.warning;

  /** One piece of a token: a glossary word, or words each opening «Add to my words». */
  const drawPiece = (
    text: string,
    offset: number,
    entry: ReaderGlossaryEntry | null | undefined,
    tapped: string,
  ) => {
    if (entry) {
      const source = sourceAt(offset);
      const selected = config?.type === 'glossary' && config.entry === entry;
      return (
        <Text
          style={selected ? styles.glossaryWordSelected : styles.glossaryWord}
          onPress={() =>
            show({
              type: 'glossary',
              entry,
              ...(source ? { capture: { surfaceForm: tapped, source } } : {}),
            })
          }
        >
          {text}
        </Text>
      );
    }
    if (!capture) return <Text>{text}</Text>;
    return (
      <Text>
        {wordRuns(text).map((run, k) =>
          run.isWord ? (
            <Text
              key={k}
              onPress={() => {
                const source = sourceAt(offset + run.start);
                if (source) show({ type: 'addWord', surfaceForm: run.text, source });
              }}
            >
              {run.text}
            </Text>
          ) : (
            run.text
          ),
        )}
      </Text>
    );
  };

  let inlineStart = 0;
  return (
    <>
      {inlines.map((inline, i) => {
        const emphasis = [inline.bold && styles.bold, inline.italic && styles.italic];
        const start = inlineStart;
        inlineStart += inline.text.length;
        let tokenStart = start;
        return (
          <Text key={i} style={emphasis}>
            {tokenizeGlossary(inline.text, glossaryIndex).map((token, j) => {
              const offset = tokenStart;
              const end = offset + token.text.length;
              tokenStart = end;
              const bounds = [offset, ...cuts.filter(at => at > offset && at < end), end];
              return bounds.slice(0, -1).map((from, p) => {
                const to = bounds[p + 1]!;
                const text = token.text.slice(from - offset, to - offset);
                const inside = marks.find(mark => mark.start <= from && to <= mark.end);
                const piece = drawPiece(text, from, token.entry, token.text);
                return (
                  <React.Fragment key={`${j}:${p}`}>
                    {inside ? (
                      <Text style={{ backgroundColor: withAlpha(hueOf(inside), 0.22) }}>
                        {piece}
                      </Text>
                    ) : (
                      piece
                    )}
                    {marks
                      .filter(mark => mark.end === to)
                      .map(mark => (
                        <Text
                          key={mark.span.id}
                          accessibilityRole="button"
                          accessibilityLabel={
                            mark.span.kind === 'grammar'
                              ? t('lessonReader.showRule')
                              : t('lessonReader.showNote')
                          }
                          suppressHighlighting
                          style={{ color: hueOf(mark) }}
                          onPress={() => spanRun!.open(mark.span)}
                        >
                          {' \u24D8'}
                        </Text>
                      ))}
                  </React.Fragment>
                );
              });
            })}
          </Text>
        );
      })}
    </>
  );
}

/** A table, scrolled sideways when it is wider than the phone. */
function TableView({
  block,
  glossaryIndex,
}: {
  block: Extract<ReaderBlock, { kind: 'table' }>;
  glossaryIndex: Map<string, ReaderGlossaryEntry>;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors, useReaderTextStyle());
  const rows = block.header ? [block.header, ...block.rows] : block.rows;

  return (
    <ScrollView horizontal style={styles.gap} showsHorizontalScrollIndicator={false}>
      <View style={styles.table}>
        {rows.map((row, r) => (
          <View
            key={r}
            style={[
              styles.tableRow,
              r === 0 && block.header ? styles.tableHeader : null,
              r === rows.length - 1 && styles.tableRowLast,
            ]}
          >
            {row.map((cell, c) => (
              <View key={c} style={[styles.tableCell, c === 0 && styles.tableCellFirst]}>
                <Text
                  style={[styles.cellText, r === 0 && block.header ? styles.bold : null]}
                >
                  <Inlines inlines={cell} glossaryIndex={glossaryIndex} />
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

/** An image of the text, fetched by its media id; its URL is signed and fetched on show. */
function LessonImage({ mediaId, alt }: { mediaId: string; alt: string }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors, useReaderTextStyle());
  const [uri, setUri] = useState<string | null>(null);
  const [ratio, setRatio] = useState(16 / 9);

  useEffect(() => {
    let cancelled = false;
    getMediaAsset(mediaId)
      .then(asset => {
        if (cancelled) return;
        setUri(asset.url);
        Image.getSize(
          asset.url,
          (width, height) => {
            if (!cancelled && width > 0 && height > 0) setRatio(width / height);
          },
          () => undefined,
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  return (
    <View style={styles.gap}>
      {uri ? (
        <Image
          source={{ uri }}
          style={[styles.image, { aspectRatio: ratio }]}
          resizeMode="cover"
          accessibilityLabel={alt}
        />
      ) : (
        <View style={[styles.image, styles.imagePlaceholder, { aspectRatio: ratio }]} />
      )}
      {alt !== '' && <Text style={styles.caption}>{alt}</Text>}
    </View>
  );
}

/** One tone per speaker, the same wherever they speak in the text. */
function speakerTone(speaker: string, colors: ColorScheme): string {
  const tones = [colors.accent, colors.success, colors.warning, '#4aa3df', '#e0609a'];
  let hash = 0;
  for (const char of speaker) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
  return tones[hash % tones.length]!;
}

/** Line height that goes with a reader size: 15/24, 17/28, 20/32. */
const LINE_HEIGHT: Record<number, number> = { 15: 24, 17: 28, 20: 32 };

const makeStyles = (colors: ColorScheme, text: ReaderTextStyle) => {
  const tone = {
    plain: colors.neutral200,
    read: colors.neutral300,
    current: colors.text,
    unread: colors.neutral500,
  }[text.tone];
  return StyleSheet.create({
    // Every paragraph has the same frame, so marking the one being read moves no text:
    // the frame reaches into the screen's margin and is invisible until it is current.
    paragraph: {
      marginBottom: 8,
      marginHorizontal: -12,
      paddingLeft: 9,
      paddingRight: 12,
      paddingTop: 6,
      borderLeftWidth: 3,
      borderLeftColor: 'transparent',
      borderRadius: 10,
    },
    // The paragraph the narration is on (OQ-130 б): an accent bar and a faint ground.
    paragraphCurrent: {
      borderLeftColor: colors.accent,
      backgroundColor: colors.accent900,
    },
    gap: {
      marginBottom: 12,
    },
    target: {
      fontSize: text.fontSize,
      lineHeight: LINE_HEIGHT[text.fontSize] ?? Math.round(text.fontSize * 1.65),
      color: tone,
    },
    heading: {
      fontSize: text.fontSize + 3,
      lineHeight: (LINE_HEIGHT[text.fontSize] ?? 28) + 2,
      fontWeight: '700',
      color: tone === colors.neutral200 ? colors.text : tone,
    },
    bold: {
      fontWeight: '700',
    },
    italic: {
      fontStyle: 'italic',
    },
    // A dashed underline in neutral500; Android draws the line solid, as it ignores the style.
    glossaryWord: {
      textDecorationLine: 'underline',
      textDecorationStyle: 'dashed',
      textDecorationColor: colors.neutral500,
    },
    glossaryWordSelected: {
      backgroundColor: colors.accent800,
      color: colors.accent100,
      borderRadius: 4,
    },
    turn: {
      borderLeftWidth: 3,
      paddingLeft: 12,
    },
    speaker: {
      fontSize: 13,
      fontWeight: '800',
      letterSpacing: 0.3,
      marginBottom: 2,
    },
    listItem: {
      flexDirection: 'row',
      marginBottom: 4,
    },
    bullet: {
      fontSize: text.fontSize,
      lineHeight: LINE_HEIGHT[text.fontSize] ?? Math.round(text.fontSize * 1.65),
      color: colors.neutral500,
      width: 18,
    },
    listText: {
      flex: 1,
    },
    document: {
      padding: 14,
      paddingBottom: 2,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.neutral800,
      backgroundColor: colors.surface,
    },
    table: {
      borderWidth: 1,
      borderColor: colors.neutral800,
      borderRadius: 10,
      overflow: 'hidden',
    },
    tableRow: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: colors.neutral800,
    },
    tableRowLast: {
      borderBottomWidth: 0,
    },
    tableHeader: {
      backgroundColor: colors.surface,
    },
    tableCell: {
      width: 170,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderLeftWidth: 1,
      borderLeftColor: colors.neutral800,
    },
    tableCellFirst: {
      width: 120,
      borderLeftWidth: 0,
    },
    cellText: {
      fontSize: 15,
      lineHeight: 21,
      color: tone,
    },
    image: {
      width: '100%',
      borderRadius: 12,
    },
    imagePlaceholder: {
      backgroundColor: colors.surface,
    },
    caption: {
      marginTop: 6,
      fontSize: 13,
      color: colors.neutral500,
      textAlign: 'center',
    },
    toggle: {
      alignSelf: 'flex-start',
      marginTop: -2,
      marginBottom: 8,
    },
    translation: {
      marginBottom: 12,
      fontSize: 15,
      lineHeight: 22,
      color: colors.neutral400,
      fontStyle: 'italic',
    },
  });
};
