import React, { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { ColorScheme } from '../../theme/colors';
import { useAuth } from '../../hooks/useAuth';
import { usePendingSyncOf } from '../../hooks/usePendingSync';
import { authService } from '../../api/auth';
import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';
import { VerifyEmailForm } from './VerifyEmailForm';

/** Which way in is on screen (plan 97): the password, a new account, or the code from the letter. */
type Mode =
  | { kind: 'signIn'; email?: string; confirmed?: boolean }
  | { kind: 'register' }
  | { kind: 'verify'; email: string; justSent: boolean };

/**
 * What stands before the app until there is a session: the stored one coming back, a way to
 * sign in, or — when the server could not be reached and a session is still stored — «no
 * connection» with a retry rather than a password the learner already gave.
 *
 * A session locked behind the fingerprint gets «unlock» — the prompt again — and a way to
 * give it up for the password.
 *
 * Signing in used to live on the Courses tab, which was a strange place for it: every screen
 * of the app is the learner's courses now, so there is nothing to show before it.
 */
export function AuthScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const { status, offline, endedSession } = useAuth();
  const [retrying, setRetrying] = useState(false);
  const [mode, setMode] = useState<Mode>({ kind: 'signIn' });
  const unsent = usePendingSyncOf(endedSession?.id ?? null);

  const retry = async () => {
    setRetrying(true);
    try {
      await authService.restore();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* The longer forms keep the brand small, so the fields fit above the keyboard. */}
      <View style={[styles.brand, mode.kind !== 'signIn' && styles.brandCompact]}>
        <Text style={styles.title}>Voxamica</Text>
        <Text style={styles.subtitle}>{t('auth.subtitle')}</Text>
      </View>

      {status === 'restoring' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : status === 'locked' ? (
        <View style={styles.center}>
          <Text style={styles.offlineTitle}>{t('auth.biometric.lockedTitle')}</Text>
          <Text style={styles.offlineBody}>{t('auth.biometric.lockedBody')}</Text>
          <TouchableOpacity style={styles.retry} onPress={retry} disabled={retrying}>
            {retrying ? (
              <ActivityIndicator size="small" color={colors.textInverted} />
            ) : (
              <Text style={styles.retryText}>{t('auth.biometric.unlock')}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => authService.forgetLockedSession()}
          >
            <Text style={styles.secondaryText}>{t('auth.biometric.usePassword')}</Text>
          </TouchableOpacity>
        </View>
      ) : offline ? (
        <View style={styles.center}>
          <Text style={styles.offlineTitle}>{t('auth.offlineTitle')}</Text>
          <Text style={styles.offlineBody}>{t('auth.offlineBody')}</Text>
          <TouchableOpacity style={styles.retry} onPress={retry} disabled={retrying}>
            {retrying ? (
              <ActivityIndicator size="small" color={colors.textInverted} />
            ) : (
              <Text style={styles.retryText}>{t('courses.retry')}</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {mode.kind === 'signIn' && endedSession && (
            <View style={styles.notice} accessibilityRole="alert" testID="session-ended-notice">
              <Text style={styles.noticeTitle}>{t('auth.sessionEndedTitle')}</Text>
              <Text style={styles.noticeBody}>
                {unsent > 0
                  ? endedSession.email
                    ? t('auth.sessionEndedUnsent', { count: unsent, email: endedSession.email })
                    : t('auth.sessionEndedUnsentNoEmail', { count: unsent })
                  : t('auth.sessionEndedBody')}
              </Text>
            </View>
          )}
          {mode.kind === 'register' ? (
            <RegisterForm
              onRegistered={(email) => setMode({ kind: 'verify', email, justSent: true })}
              onSignIn={() => setMode({ kind: 'signIn' })}
            />
          ) : mode.kind === 'verify' ? (
            <VerifyEmailForm
              email={mode.email}
              justSent={mode.justSent}
              onChangeEmail={() => setMode({ kind: 'register' })}
              onSignIn={(confirmed) => setMode({ kind: 'signIn', email: mode.email, confirmed })}
            />
          ) : (
            <LoginForm
              key={mode.email ?? ''}
              initialEmail={mode.email}
              notice={mode.confirmed ? t('auth.verify.signInRequired') : null}
              onCreateAccount={() => setMode({ kind: 'register' })}
              onNeedsVerification={(email) => setMode({ kind: 'verify', email, justSent: false })}
            />
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    brand: {
      alignItems: 'center',
      paddingTop: 72,
      paddingHorizontal: 24,
    },
    brandCompact: {
      paddingTop: 24,
    },
    title: {
      fontSize: 34,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    subtitle: {
      marginTop: 8,
      fontSize: 15,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    offlineTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
      textAlign: 'center',
    },
    offlineBody: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
    notice: {
      marginTop: 24,
      marginHorizontal: 24,
      padding: 14,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    noticeTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 4,
    },
    noticeBody: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 20,
    },
    retry: {
      marginTop: 18,
      minWidth: 140,
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 12,
      backgroundColor: colors.accent,
    },
    retryText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textInverted,
    },
    secondary: {
      marginTop: 12,
      paddingVertical: 10,
    },
    secondaryText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.accent,
    },
  });
