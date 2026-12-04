import React, { useMemo } from 'react';
import { Text, View, type StyleProp, type TextStyle } from 'react-native';
import { readerBlocks, type Inline, type ReaderBlock } from '../../lib/text/readerBlocks';
import { useTheme } from '../../providers/ThemeProvider';

/**
 * A lesson text shown under an exercise (`multiple_choice_group` with `showText`), drawn with
 * the reader's own block parser: dialogue turns, quoted documents, lists, bold and italic.
 * Printed as it came, the author's Markdown reached the learner — `> **Backend-utvikler søkes…**`,
 * `**Erik:**` and hard line breaks (plan 91, finding 1.8-60; the web fixed the same in 1.8-10).
 * No glossary, prosody or word capture here: the passage is a reference, the questions are the work.
 */
export function PassageMarkdown({
  markdown,
  textStyle,
}: {
  markdown: string;
  textStyle: StyleProp<TextStyle>;
}) {
  const blocks = useMemo(() => readerBlocks(markdown), [markdown]);
  return (
    <View testID="passage-markdown" style={{ gap: 10 }}>
      {blocks.map((block, i) => (
        <PassageBlock key={i} block={block} textStyle={textStyle} />
      ))}
    </View>
  );
}

function PassageBlock({
  block,
  textStyle,
}: {
  block: ReaderBlock;
  textStyle: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  switch (block.kind) {
    case 'text':
      return (
        <Text style={textStyle}>
          <Inlines inlines={block.inlines} />
        </Text>
      );
    case 'heading':
      return (
        <Text style={[textStyle, { fontWeight: '700', color: colors.text }]}>
          <Inlines inlines={block.inlines} />
        </Text>
      );
    case 'turn':
      return (
        <Text style={textStyle}>
          <Text style={{ fontWeight: '700', color: colors.text }}>{block.speaker}: </Text>
          <Inlines inlines={block.inlines} />
        </Text>
      );
    case 'list':
      return (
        <View style={{ gap: 4 }}>
          {block.items.map((item, i) => (
            <Text key={i} style={textStyle}>
              {'•  '}
              <Inlines inlines={item} />
            </Text>
          ))}
        </View>
      );
    case 'table':
      return (
        <View style={{ gap: 4 }}>
          {[...(block.header ? [block.header] : []), ...block.rows].map((row, i) => (
            <Text key={i} style={textStyle}>
              {row.map((cell, j) => (
                <Text key={j}>
                  {j > 0 ? '  ·  ' : ''}
                  <Inlines inlines={cell} />
                </Text>
              ))}
            </Text>
          ))}
        </View>
      );
    case 'image':
      return block.alt ? <Text style={[textStyle, { fontStyle: 'italic' }]}>{block.alt}</Text> : null;
    case 'document':
      return (
        <View
          style={{
            borderLeftWidth: 2,
            borderLeftColor: colors.neutral700,
            paddingLeft: 12,
            gap: 8,
          }}
        >
          {block.blocks.map((inner, i) => (
            <PassageBlock key={i} block={inner} textStyle={textStyle} />
          ))}
        </View>
      );
  }
}

function Inlines({ inlines }: { inlines: Inline[] }) {
  return (
    <>
      {inlines.map((part, i) => (
        <Text
          key={i}
          style={{
            fontWeight: part.bold ? '700' : undefined,
            fontStyle: part.italic ? 'italic' : undefined,
          }}
        >
          {part.text}
        </Text>
      ))}
    </>
  );
}
