import React from 'react';
import { Text, View } from 'react-native';
import { Icon, PressableScale, Spinner, type IconName } from '../../../components/ui';
import { useTranslation } from '../../../i18n';
import { useTheme } from '../../../providers/ThemeProvider';
import type { CardFaceProps } from '../faces/face';

interface PillProps {
  icon: IconName;
  label: string;
  accessibilityLabel?: string;
  active?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

function Pill({ icon, label, accessibilityLabel, active, busy, disabled, onPress }: PillProps) {
  const { colors, typography } = useTheme();
  const fg = active ? colors.textInverted : colors.text;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={{
        height: 46,
        paddingLeft: 14,
        paddingRight: 17,
        borderRadius: 23,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: active ? colors.accentBase : colors.neutral800,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {busy ? <Spinner size={20} color={fg} /> : <Icon name={icon} size={20} color={fg} />}
      <Text style={[typography.cardTitle, { color: fg }]}>{label}</Text>
    </PressableScale>
  );
}

/** «Listen» and, once the answer is open, «Say it» (platform plan 106, К1 and К4). */
export function SoundRow({
  sound,
  mic,
  withMic,
  centered,
}: Pick<CardFaceProps, 'sound' | 'mic'> & { withMic: boolean; centered?: boolean }) {
  const { t } = useTranslation();
  const recording = mic.phase === 'rec';
  if (!sound.canSay && !(withMic && mic.shown)) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: centered ? 'center' : 'flex-start' }}>
      {sound.canSay ? (
        <Pill icon="SpeakerHigh" label={t('reviewSession.listen')} disabled={recording} onPress={sound.say} />
      ) : null}
      {withMic && mic.shown ? (
        <Pill
          icon={recording ? 'Stop' : 'Microphone'}
          label={t(recording ? 'exerciseRunner.readAloud.trainer.stop' : 'card.say.sayIt')}
          accessibilityLabel={t(recording ? 'exerciseRunner.readAloud.trainer.stop' : 'card.say.sayAndCheck')}
          active={recording}
          busy={mic.phase === 'sending' || mic.phase === 'checking'}
          onPress={mic.press}
        />
      ) : null}
    </View>
  );
}
