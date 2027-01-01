import React, { useContext } from 'react';
import { Text } from 'react-native';
import type { LessonTextSpan } from '../../api/lessons';
import { withAlpha } from '../../components/ui/color';
import { useTranslation } from '../../i18n';
import type { Inline } from '../../lib/text/readerBlocks';
import type { SpanMark } from '../../lib/text/spanMarks';
import { useTheme } from '../../providers/ThemeProvider';

/** The author's notes placed on a paragraph, and what opens one. */
export interface SpanRun {
  placed: Map<Inline[], SpanMark[]>;
  open: (span: LessonTextSpan) => void;
}

export const SpanRunContext = React.createContext<SpanRun | null>(null);

/**
 * A stretch of a run of text with the author's notes on it: a noted phrase is tinted and
 * followed by the sign that opens the note. What the words themselves do is up to `draw`.
 */
export function NotedText({
  inlines,
  text,
  offset,
  draw,
}: {
  /** The run the stretch belongs to — the notes are placed by it. */
  inlines: Inline[];
  text: string;
  /** Where the stretch begins in the run's plain text. */
  offset: number;
  draw: (piece: string, start: number) => React.ReactNode;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const spanRun = useContext(SpanRunContext);
  const marks = spanRun?.placed.get(inlines) ?? [];
  const hueOf = (mark: SpanMark) =>
    mark.span.kind === 'grammar' ? colors.success : colors.warning;

  // Cut where a note begins or ends, so its phrase alone is tinted.
  const end = offset + text.length;
  const cuts = [...new Set(marks.flatMap(mark => [mark.start, mark.end]))]
    .filter(at => at > offset && at < end)
    .sort((a, b) => a - b);
  const bounds = [offset, ...cuts, end];

  return (
    <>
      {bounds.slice(0, -1).map((from, i) => {
        const to = bounds[i + 1]!;
        const inside = marks.find(mark => mark.start <= from && to <= mark.end);
        const piece = draw(text.slice(from - offset, to - offset), from);
        return (
          <React.Fragment key={from}>
            {inside ? (
              <Text style={{ backgroundColor: withAlpha(hueOf(inside), 0.22) }}>{piece}</Text>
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
      })}
    </>
  );
}
