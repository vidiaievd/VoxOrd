import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import type { Word } from '../../../db/words';
import { useTranslation } from '../../../i18n';
import {
  fitWordSize,
  isNorwegian,
  shownForms,
  shownPartOfSpeech,
  splitExample,
  splitLead,
  withArticle,
} from '../../../lib/cardText';
import { partOfSpeechLabel } from '../../../lib/partOfSpeech';
import { useTheme } from '../../../providers/ThemeProvider';
import { CARD_GUTTER, CARD_PADDING } from './layout';

interface TextPartProps {
  word: Word;
  /** For a ground the default colour does not read on. */
  color?: string;
  centered?: boolean;
}

/** The word, as large as fits without breaking it; its article or «å» is quieter. */
export function WordTitle({ word, color, centered }: TextPartProps) {
  const { colors, typography } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const text = withArticle(word);
  const { lead, rest } = splitLead(text, word);
  const size = fitWordSize(text, width - 2 * (CARD_GUTTER + CARD_PADDING), fontScale);
  return (
    <Text
      accessibilityLabel={text}
      style={{
        fontFamily: typography.cardTitleMedium.fontFamily,
        fontSize: size,
        lineHeight: Math.round(size * 1.18),
        letterSpacing: -0.02 * size,
        textAlign: centered ? 'center' : undefined,
        color: color ?? colors.text,
      }}
    >
      {lead ? <Text style={{ color: colors.accent400 }}>{`${lead} `}</Text> : null}
      {rest}
    </Text>
  );
}

/** «noun»; nothing where the part of speech is not known. */
export function WordKind({ word, color, centered }: TextPartProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const pos = shownPartOfSpeech(word);
  if (!pos) return null;
  return (
    <Text style={[typography.body, { color: color ?? colors.neutral500, textAlign: centered ? 'center' : undefined }]}>
      {partOfSpeechLabel(pos, t)}
    </Text>
  );
}

/** The inflected forms side by side, each whole; long ones go under one another. */
export function WordForms({ word, color, centered }: TextPartProps) {
  const { colors, typography } = useTheme();
  const forms = shownForms(word);
  if (forms.length === 0) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: 16,
        justifyContent: centered ? 'center' : 'flex-start',
      }}
    >
      {forms.map(form => (
        <Text key={form} style={[typography.cardTitle, { lineHeight: 23, color: color ?? colors.neutral400 }]}>
          {form}
        </Text>
      ))}
    </View>
  );
}

/** The example sentence with the word itself brought out. */
export function ExampleLine({ sentence, word, color, centered }: TextPartProps & { sentence: string }) {
  const { colors, typography } = useTheme();
  const parts = splitExample(sentence, word);
  return (
    <Text
      numberOfLines={3}
      style={[
        typography.cardTitle,
        { lineHeight: 22, color: color ?? colors.neutral300, textAlign: centered ? 'center' : undefined },
      ]}
    >
      {parts ? (
        <>
          {parts.before}
          <Text style={{ fontFamily: typography.cardTitleMedium.fontFamily, color: colors.accent300 }}>{parts.hit}</Text>
          {parts.after}
        </>
      ) : (
        sentence
      )}
    </Text>
  );
}

/** What a covered answer asks for: the meaning, or the word in its language. */
export function useRecallPrompt(word: Word, reverse: boolean): string {
  const { t } = useTranslation();
  if (!reverse) return t('card.recallMeaning');
  return t(isNorwegian(word.languageCode) ? 'card.sayInNorwegian' : 'card.sayInLanguage');
}
