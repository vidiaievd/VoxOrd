import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { useTranslation } from '../../i18n';
import { radii } from '../../theme/spacing';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { Tag, type TagVariant } from '../../components/ui/Tag';
import type { UnitContentsItem } from '../../api/types';
import { contentIcon } from './contentIcon';
import { hasMistakes } from '../../lib/nextItem';
import type { OfflineBlock } from '../../lib/offlineAvailability';

interface ContentItemRowProps {
  item: UnitContentsItem;
  /** Opens the item; a locked item never calls it. */
  onPress?: () => void;
  /** Tap on a locked row: the screen says why with a toast. */
  onLockedPress?: () => void;
  /** The material is being fetched for the phone (spinner), or could not be (crossed cloud). */
  download?: 'fetching' | 'failed';
  /** Handed in on the phone, still waiting for the network (platform plan 91, 1.8-85). */
  queued?: boolean;
  /**
   * Offline, the material cannot open (`lib/offlineAvailability`): the row is dimmed with a
   * crossed cloud and its meta says why; `onPress` then only explains with a toast.
   */
  offline?: OfflineBlock | null;
}

const TAG_BY_STATUS: Record<UnitContentsItem['status'], TagVariant> = {
  completed: 'neutral',
  submitted: 'neutral',
  in_progress: 'accent',
  available: 'outline',
  locked: 'neutral',
};

/** «Text · 5 min», «Rule · mastery 40%» — the kind and what the payload knows about it. */
function useMeta(item: UnitContentsItem): string {
  const { t } = useTranslation();
  const minutes = item.durationMinutes;
  const withMinutes = (kind: string) =>
    minutes === null ? kind : `${kind} · ${t('unitContents.duration', { minutes })}`;
  switch (item.contentType) {
    case 'lesson':
      return withMinutes(
        item.lessonKind === 'guide'
          ? t('unitContents.kindGuide')
          : item.lessonKind === 'audio'
            ? t('unitContents.kindAudio')
            : item.lessonKind === 'dialogue'
              ? t('unitContents.kindDialogue')
              : t('unitContents.kindText'),
      );
    case 'vocabulary_list':
      return t('unitContents.kindWords');
    case 'grammar_rule':
      return item.masteryPercent === null
        ? t('unitContents.kindRule')
        : t('unitContents.metaRule', { percent: item.masteryPercent });
    case 'exercise':
      return withMinutes(t('unitContents.kindExercise'));
    default:
      return '';
  }
}

export function ContentItemRow({ item, onPress, onLockedPress, download, queued, offline }: ContentItemRowProps) {
  const { colors, typography } = useTheme();
  const { t } = useTranslation();
  const locked = item.status === 'locked';
  const mistakes = hasMistakes(item);
  const active = item.status === 'in_progress' && !mistakes;
  const kind = useMeta(item);
  const meta = queued
    ? t('unitContents.queuedForSync')
    : offline === 'needsNetwork'
      ? t('unitContents.needsNetwork')
      : offline === 'notSaved'
        ? t('unitContents.notOnPhone')
        : kind;
  const inactive = locked || Boolean(offline);

  const statusLabel = mistakes ? t('unitContents.statusMistakes', { percent: Math.round(item.lastScore ?? 0) }) : {
    completed: t('unitContents.statusCompleted'),
    submitted: t('unitContents.statusSubmitted'),
    in_progress: t('unitContents.statusInProgress'),
    available: t('unitContents.statusAvailable'),
    locked: t('unitContents.statusLocked'),
  }[item.status];
  const title = item.title ?? t('unitContents.untitled');
  const handler = locked ? onLockedPress : onPress;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={queued || offline ? `${title}, ${statusLabel}, ${meta}` : `${title}, ${statusLabel}`}
      accessibilityState={{ disabled: (locked && !onLockedPress) || Boolean(offline) }}
      disabled={!handler}
      onPress={handler}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 11,
        paddingHorizontal: 12,
        borderRadius: radii.plate,
        borderWidth: 1,
        borderColor: active ? colors.accent700 : 'transparent',
        backgroundColor: pressed ? colors.neutral900 : colors.surface,
        opacity: inactive ? 0.6 : 1,
      })}
    >
      <Icon name={contentIcon(item)} size={20} color={colors.neutral300} />
      <View style={{ flex: 1 }}>
        <Text style={[typography.body, { color: colors.text }]} numberOfLines={2}>
          {title}
        </Text>
        {meta !== '' && (
          <Text style={[typography.meta, { color: colors.neutral500 }]} numberOfLines={1}>
            {meta}
          </Text>
        )}
      </View>
      {download === 'fetching' && <Spinner size={16} color={colors.neutral400} />}
      {(download === 'failed' || offline) && <Icon name="CloudSlash" size={16} color={colors.neutral500} />}
      <Tag label={statusLabel} variant={mistakes ? 'outline' : TAG_BY_STATUS[item.status]} />
    </Pressable>
  );
}
