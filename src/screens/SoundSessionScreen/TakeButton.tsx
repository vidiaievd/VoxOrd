import React from 'react';
import { Text, View } from 'react-native';
import { Button } from '../../components/ui';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { LiveDot, Meter } from '../ExerciseRunner/ReadAloudParts';
import type { TakeRecorder } from './useTakeRecorder';

export interface TakeButtonProps {
  /** A take is being heard; the button waits. */
  sending: boolean;
  /** The session's microphone (`useTakeRecorder`): it outlives the step, the button does not. */
  recorder: TakeRecorder;
}

/**
 * The button that records a take (platform plan 86, VoxOrd step 15.3) and, while it records, the
 * sign that the phone is listening (platform plan 91, П-24): the level meter of `read_aloud`, a
 * pulsing dot and «Speak» until voice is heard, «Listening…» after. The take stops by itself
 * after the frame; the button still stops it by hand.
 */
export function TakeButton({ sending, recorder }: TakeButtonProps) {
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const meta = [typography.meta, { color: colors.neutral400 }];

  return (
    <>
      {recorder.recording ? (
        <View style={{ gap: 8 }} testID="take-listening">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <LiveDot />
            <Text accessibilityLiveRegion="polite" style={[typography.body, { color: colors.text }]}>
              {recorder.heard ? t('soundSession.record.listening') : t('soundSession.record.speak')}
            </Text>
          </View>
          <Meter levels={recorder.levels} live />
          <Text style={meta}>{t('soundSession.record.autoStop')}</Text>
        </View>
      ) : null}
      <Button
        block
        size={52}
        variant="primary"
        icon="Microphone"
        label={
          sending
            ? t('soundSession.record.hearing')
            : recorder.recording
            ? t('soundSession.record.stop')
            : t('soundSession.record.record')
        }
        busy={sending}
        busyLabel
        disabled={sending}
        onPress={() => {
          void (recorder.recording ? recorder.end() : recorder.begin());
        }}
      />
      {recorder.silent && !recorder.recording ? (
        <Text accessibilityRole="alert" style={meta}>
          {t('soundSession.record.nothingHeard')}
        </Text>
      ) : null}
      {recorder.mic !== null ? (
        <Text accessibilityRole="alert" style={meta}>
          {t(recorder.mic === 'denied' ? 'soundSession.record.micDenied' : 'soundSession.record.micMissing')}
        </Text>
      ) : null}
    </>
  );
}
