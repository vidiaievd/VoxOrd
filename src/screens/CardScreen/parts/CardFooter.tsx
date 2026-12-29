import React from 'react';
import { Text, View } from 'react-native';
import { Icon, PressableScale, type IconName } from '../../../components/ui';
import type { SwipeDirection } from '../../../hooks/useCard';
import { useTranslation } from '../../../i18n';
import { useTheme } from '../../../providers/ThemeProvider';
import { CARD_GUTTER } from './layout';

function FooterButton({
  label,
  icon,
  accent,
  disabled,
  onPress,
}: {
  label: string;
  icon?: IconName;
  accent?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors, typography } = useTheme();
  const fg = accent ? colors.textInverted : colors.text;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 56,
        paddingHorizontal: 12,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        backgroundColor: accent ? colors.accentBase : colors.neutral800,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {icon ? <Icon name={icon} size={22} color={fg} /> : null}
      <Text numberOfLines={1} style={[typography.cardTitleMedium, { color: fg }]}>
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * Under the card, in reach of the thumb: first the answer, then the learner's verdict on it — the
 * accessible way to do what a swipe does. The two verdicts are filled on purpose, unlike `Button`:
 * they are pressed once per card and must be found without looking.
 */
export function CardFooter({
  revealed,
  reverse,
  disabled,
  onReveal,
  onDecide,
}: {
  revealed: boolean;
  reverse: boolean;
  disabled: boolean;
  onReveal: () => void;
  onDecide: (direction: SwipeDirection) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingTop: 16, paddingHorizontal: CARD_GUTTER, paddingBottom: 16 }}>
      {revealed ? (
        <>
          <FooterButton
            label={t('card.repeat')}
            icon="ArrowCounterClockwise"
            disabled={disabled}
            onPress={() => onDecide('left')}
          />
          <FooterButton label={t('card.learned')} icon="Check" accent disabled={disabled} onPress={() => onDecide('right')} />
        </>
      ) : (
        <FooterButton label={t(reverse ? 'card.showWord' : 'card.showTranslation')} accent onPress={onReveal} />
      )}
    </View>
  );
}
