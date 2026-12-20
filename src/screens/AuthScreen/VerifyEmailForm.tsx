import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { authService, VerifyCodeError, type VerifyCodeRefusal } from '../../api/auth';
import { isServerOutOfReach } from '../../api/isNetworkError';
import { connectivity } from '../../services/connectivity';
import { normalizeCode, RESEND_PAUSE_SECONDS } from '../../lib/registration';
import { makeFormStyles } from './formStyles';

type Problem = VerifyCodeRefusal | { kind: 'offline' } | { kind: 'unknown' };

interface Props {
  email: string;
  /** The letter went out just now (registration, a sign-in refused): «send again» waits a minute. */
  justSent: boolean;
  onChangeEmail: () => void;
  /** Back to the password — `confirmed` when the address turned out confirmed already. */
  onSignIn: (confirmed: boolean) => void;
}

/**
 * «Check your email» (plan 97, step 15): the six-digit code from the letter opens a mobile
 * session at once — no password again. The code is sent when the sixth digit is in. «Send
 * again» waits out the server's minute; the link in the letter is the way when the code cannot
 * be checked.
 */
export function VerifyEmailForm({ email, justSent, onChangeEmail, onSignIn }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = makeFormStyles(colors);

  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resent, setResent] = useState(false);
  const [wait, setWait] = useState(justSent ? RESEND_PAUSE_SECONDS : 0);
  const inFlight = useRef(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function verify(value: string) {
    if (inFlight.current || value.length !== 6) return;
    inFlight.current = true;
    setIsVerifying(true);
    setProblem(null);
    try {
      await connectivity.recheck();
      await authService.verifyEmailCode(email, value);
      // authStore flips to 'signedIn'; the navigator leaves this screen.
    } catch (e) {
      if (e instanceof VerifyCodeError) {
        if (e.refusal.kind === 'signIn') {
          onSignIn(true);
          return;
        }
        setProblem(e.refusal);
        setCode('');
      } else {
        setProblem(isServerOutOfReach(e) ? { kind: 'offline' } : { kind: 'unknown' });
      }
    } finally {
      inFlight.current = false;
      setIsVerifying(false);
    }
  }

  async function resend() {
    if (wait > 0) return;
    setWait(RESEND_PAUSE_SECONDS);
    setResent(false);
    setProblem(null);
    try {
      await connectivity.recheck();
      await authService.resendVerification(email);
      setResent(true);
      setCode('');
    } catch (e) {
      setWait(0);
      setProblem(isServerOutOfReach(e) ? { kind: 'offline' } : { kind: 'unknown' });
    }
  }

  function onChange(raw: string) {
    const next = normalizeCode(raw);
    setCode(next);
    setProblem(null);
    if (next.length === 6) verify(next);
  }

  const problemText =
    problem === null
      ? null
      : problem.kind === 'invalid'
        ? t('auth.verify.invalid', { count: problem.attemptsLeft })
        : problem.kind === 'expired'
          ? t('auth.verify.expired')
          : problem.kind === 'unavailable'
            ? t('auth.verify.unavailable')
            : problem.kind === 'offline'
              ? t('auth.verify.offline')
              : t('auth.register.problem.refused');

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.form}>
          <Text style={styles.heading} accessibilityRole="header">
            {t('auth.verify.title')}
          </Text>
          <Text style={styles.body}>
            {justSent ? t('auth.verify.sentTo', { email }) : t('auth.signIn.notVerified', { email })}
          </Text>

          <TextInput
            style={[styles.input, styles.codeInput]}
            value={code}
            onChangeText={onChange}
            placeholder="••••••"
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={12}
            accessibilityLabel={t('auth.verify.codeLabel')}
            editable={!isVerifying}
            autoFocus
            testID="verify-code"
          />

          {problemText && (
            <Text style={styles.error} accessibilityRole="alert" testID="verify-problem">
              {problemText}
            </Text>
          )}
          {resent && !problemText && <Text style={styles.notice}>{t('auth.verify.resent')}</Text>}

          <TouchableOpacity
            style={[styles.button, (code.length !== 6 || isVerifying) && styles.buttonDisabled]}
            onPress={() => verify(code)}
            disabled={code.length !== 6 || isVerifying}
            activeOpacity={0.8}
            testID="verify-submit"
          >
            {isVerifying ? (
              <ActivityIndicator color={colors.textInverted} />
            ) : (
              <Text style={styles.buttonText}>{t('auth.verify.submit')}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.centered}
            onPress={resend}
            disabled={wait > 0}
            accessibilityRole="button"
            testID="verify-resend"
          >
            <Text style={[styles.link, wait > 0 && { color: colors.textMuted }]}>
              {wait > 0 ? t('auth.verify.resendIn', { seconds: wait }) : t('auth.verify.resend')}
            </Text>
          </TouchableOpacity>

          <View style={styles.linkRow}>
            <Text style={styles.link} onPress={onChangeEmail} accessibilityRole="button">
              {t('auth.verify.changeEmail')}
            </Text>
            <Text style={styles.linkRowText}>·</Text>
            <Text style={styles.link} onPress={() => onSignIn(false)} accessibilityRole="button">
              {t('auth.verify.backToSignIn')}
            </Text>
          </View>
          <Text style={styles.footnote}>{t('auth.verify.linkFallback')}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
