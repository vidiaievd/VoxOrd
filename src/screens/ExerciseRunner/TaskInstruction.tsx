import React from 'react';
import { StyleSheet, Text } from 'react-native';
import type { ExerciseDisplay } from '../../api/types';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';

/**
 * The task of an exercise, for the bodies that have no place of their own for it (platform plan
 * 107, П1). Left out when the body already shows the same words.
 */
export function TaskInstruction({ display }: { display: ExerciseDisplay }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const text = taskText(display);
  return text === '' ? null : <Text style={styles.task}>{text}</Text>;
}

/** The learner-language instruction, or '' when there is none or the content repeats it. */
export function taskText(display: ExerciseDisplay): string {
  const text = display.instructions?.[0]?.instructionText?.trim() ?? '';
  const content = (display.content ?? {}) as Record<string, unknown>;
  const shown = [content.context, content.note, content.question];
  // `text_order` draws the author's instruction where it has no context of its own.
  if (display.templateCode === 'text_order' && !content.context) shown.push(content.instruction);
  return shown.some((value) => typeof value === 'string' && value.trim() === text) ? '' : text;
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    task: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.neutral200,
      marginBottom: 14,
    },
  });
