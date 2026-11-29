import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LearnerKey, LearnerKeyCriterion } from '../../api/learnerKey';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';

interface LearnerKeyPanelProps {
  learnerKey: LearnerKey;
  /**
   * Whether the rubric is drawn. Off beside a verdict — the graded card already shows the
   * criteria with the marks the reviewer gave; on for work the learner rates themselves.
   */
  showRubric: boolean;
}

/**
 * The author's answer, as the learner compares their own with it (platform plan 91, 1a.5; the
 * web's `LearnerKeyPanel`). One panel for the six free-form templates; each draws only what its
 * key carries.
 */
export function LearnerKeyPanel({ learnerKey, showRubric }: LearnerKeyPanelProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <View style={styles.panel} accessibilityLabel={t('exerciseRunner.selfReview.keyTitle')}>
      <Text style={styles.overline}>{t('exerciseRunner.selfReview.keyTitle')}</Text>
      <View style={styles.body}>
        <KeyBody learnerKey={learnerKey} showRubric={showRubric} styles={styles} />
      </View>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function KeyBody({ learnerKey, showRubric, styles }: LearnerKeyPanelProps & { styles: Styles }) {
  const { t } = useTranslation();

  switch (learnerKey.templateCode) {
    case 'writing_task': {
      const key = learnerKey as Extract<LearnerKey, { templateCode: 'writing_task' }>;
      return (
        <>
          {key.model !== null ? (
            <Text style={styles.text} testID="key-model">
              {key.model}
            </Text>
          ) : null}
          {key.points.length > 0 ? (
            <View style={styles.group}>
              <Text style={styles.label}>{t('exerciseRunner.selfReview.points')}</Text>
              {key.points.map(p => (
                <Text key={p.id} style={styles.text}>
                  {'•  '}
                  {p.text}
                  {p.required ? <Text style={styles.muted}> {t('exerciseRunner.selfReview.required')}</Text> : null}
                </Text>
              ))}
            </View>
          ) : null}
          {showRubric && key.rubric !== null && key.rubric.length > 0 ? (
            <Rubric rubric={key.rubric} styles={styles} />
          ) : null}
        </>
      );
    }

    case 'error_correction': {
      const key = learnerKey as Extract<LearnerKey, { templateCode: 'error_correction' }>;
      return (
        <>
          {key.items.map(item => (
            <View key={item.id} style={styles.group}>
              <Text style={[styles.muted, styles.struck]}>{item.wrong}</Text>
              <Text style={styles.strong}>{item.corrected}</Text>
              <Alternatives list={item.alternatives} styles={styles} />
              {item.fixes
                .filter(f => f.note.trim() !== '')
                .map((f, i) => (
                  <Text key={i} style={styles.small}>
                    <Text style={styles.bold}>
                      {f.wrong} → {f.fix}
                    </Text>
                    {' — '}
                    {f.note}
                  </Text>
                ))}
            </View>
          ))}
        </>
      );
    }

    case 'read_aloud': {
      const key = learnerKey as Extract<LearnerKey, { templateCode: 'read_aloud' }>;
      const shown = key.prompts.filter(p => p.text !== undefined || p.model !== undefined);
      return (
        <>
          {shown.map(p => (
            <View key={p.id} style={styles.group}>
              {p.label.trim() !== '' ? <Text style={styles.label}>{p.label}</Text> : null}
              <Text style={styles.text}>{p.model ?? p.text}</Text>
            </View>
          ))}
          {showRubric && key.rubric !== null && key.rubric.length > 0 ? (
            <Rubric rubric={key.rubric} styles={styles} />
          ) : null}
        </>
      );
    }

    case 'short_answer': {
      const key = learnerKey as Extract<LearnerKey, { templateCode: 'short_answer' }>;
      return (
        <>
          {key.questions.map(q => (
            <View key={q.id} style={styles.group}>
              {q.prompt.trim() !== '' ? <Text style={styles.small}>{q.prompt}</Text> : null}
              <Text style={styles.strong}>{q.model}</Text>
              {q.why.trim() !== '' ? <Text style={styles.small}>{q.why}</Text> : null}
            </View>
          ))}
        </>
      );
    }

    default: {
      // translate_*
      const key = learnerKey as Extract<LearnerKey, { items: { source: string }[] }>;
      return (
        <>
          {key.items.map(item => (
            <View key={item.id} style={styles.group}>
              <Text style={styles.small}>{item.source}</Text>
              <Text style={styles.strong}>{item.target}</Text>
              <Alternatives list={item.alternatives} styles={styles} />
              {item.why !== null ? <Text style={styles.small}>{item.why}</Text> : null}
            </View>
          ))}
        </>
      );
    }
  }
}

function Alternatives({ list, styles }: { list: string[]; styles: Styles }) {
  const { t } = useTranslation();
  if (list.length === 0) return null;
  return (
    <Text style={styles.small}>
      {t('exerciseRunner.selfReview.alsoRight')} {list.join(' · ')}
    </Text>
  );
}

/** The criteria and their four levels, best first — what the three ratings are read against. Folded. */
function Rubric({ rubric, styles }: { rubric: LearnerKeyCriterion[]; styles: Styles }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.group}>
      <TouchableOpacity
        onPress={() => setOpen(o => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
      >
        <Text style={styles.label}>
          {open ? '▾ ' : '▸ '}
          {t('exerciseRunner.selfReview.rubric')}
        </Text>
      </TouchableOpacity>
      {open
        ? rubric.map(c => (
            <View key={c.id} style={styles.criterion}>
              <Text style={styles.bold}>{c.name}</Text>
              {c.desc.trim() !== '' ? <Text style={styles.small}>{c.desc}</Text> : null}
              {[...c.levels]
                .map((level, score) => ({ level, score }))
                .reverse()
                .filter(({ level }) => level.trim() !== '')
                .map(({ level, score }) => (
                  <Text key={score} style={styles.small}>
                    <Text style={styles.bold}>{score}</Text> — {level}
                  </Text>
                ))}
            </View>
          ))
        : null}
    </View>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    panel: {
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.neutral800,
      backgroundColor: colors.surface,
      padding: 14,
    },
    overline: {
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.neutral500,
    },
    body: { marginTop: 8, gap: 12 },
    group: { gap: 3 },
    criterion: { gap: 2, marginTop: 6 },
    label: { fontSize: 13, fontWeight: '500', color: colors.neutral400 },
    text: { fontSize: 14.5, lineHeight: 21, color: colors.text },
    strong: { fontSize: 14.5, lineHeight: 21, fontWeight: '600', color: colors.text },
    bold: { fontWeight: '600', color: colors.text },
    small: { fontSize: 13, lineHeight: 18, color: colors.neutral400 },
    muted: { fontSize: 13, color: colors.neutral500 },
    struck: { textDecorationLine: 'line-through' },
  });
