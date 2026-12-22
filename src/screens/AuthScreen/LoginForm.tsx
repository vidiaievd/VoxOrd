import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
} from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { authService, MfaNotSupportedError } from '../../api/auth';
import { ApiError } from '../../api/client';
import { isServerOutOfReach } from '../../api/isNetworkError';
import { connectivity } from '../../services/connectivity';
import { useModal } from '../../providers/ModalProvider';
import { biometryAvailable, setBiometricSignIn } from '../../api/biometric';
import { biometricStore } from '../../store/biometricStore';
import { useToast } from '../../components/ui';
import { webPageUrl } from '../../lib/legal';
import { makeFormStyles } from './formStyles';

interface Props {
  /** The address to start from — the one just confirmed or registered. */
  initialEmail?: string;
  /** Shown above the fields (the address turned out confirmed: sign in). */
  notice?: string | null;
  onCreateAccount?: () => void;
  /** The password was right but the address is not confirmed yet: ask for the code. */
  onNeedsVerification?: (email: string) => void;
}

export function LoginForm({ initialEmail = '', notice, onCreateAccount, onNeedsVerification }: Props = {}) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const styles = makeFormStyles(colors);

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { show } = useModal();
  const toast = useToast();

  const canSubmit = email.trim().length > 0 && password.length > 0 && !isSubmitting;

  async function handleSubmit() {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError(null);
    try {
      // A verdict «offline» from before Wi-Fi came back is checked again first (1.8-177).
      await connectivity.recheck();
      const { deletionCancelled } = await authService.login(email.trim(), password);
      // The toast lives above the navigator, so it is still on screen once this form is gone.
      if (deletionCancelled) toast.show(t('account.deletionCancelled'));
      // Asked once, right after the password worked: the moment it is worth the most.
      // The sheet lives above the navigator, so it outlasts this form.
      if (!biometricStore.wasOffered() && (await biometryAvailable())) {
        await biometricStore.set({ offered: true });
        show({
          type: 'confirm',
          title: t('auth.biometric.offerTitle'),
          message: t('auth.biometric.offerMessage'),
          confirmLabel: t('auth.biometric.offerConfirm'),
          cancelLabel: t('auth.biometric.offerLater'),
          onConfirm: () => {
            setBiometricSignIn(true);
          },
        });
      }
      // On success authStore flips to 'signedIn' and the navigator leaves this screen;
      // nothing else to do here.
    } catch (e) {
      if (e instanceof MfaNotSupportedError) {
        setError(t('courses.loginMfaNotSupported'));
      } else if (e instanceof ApiError && e.code === 'EMAIL_NOT_VERIFIED' && onNeedsVerification) {
        onNeedsVerification(email.trim());
      } else if (isServerOutOfReach(e)) {
        // Not the client's own «Offline, not sent: <path>» (1.8-177).
        setError(t('auth.signIn.offline'));
      } else if (e instanceof ApiError) {
        setError(e.message);
      } else {
        setError(String(e));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.form}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder={t('courses.loginEmail')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          editable={!isSubmitting}
        />
        <TextInput
          style={styles.input}
          value={password}
          onChangeText={setPassword}
          placeholder={t('courses.loginPassword')}
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="password"
          editable={!isSubmitting}
          onSubmitEditing={handleSubmit}
          returnKeyType="done"
        />

        {error && <Text style={styles.error}>{error}</Text>}

        <TouchableOpacity
          style={[styles.button, !canSubmit && styles.buttonDisabled]}
          onPress={handleSubmit}
          disabled={!canSubmit}
          activeOpacity={0.8}
        >
          {isSubmitting ? (
            <ActivityIndicator color={colors.textInverted} />
          ) : (
            <Text style={styles.buttonText}>{t('courses.loginSubmit')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.centered}
          // Reset happens on the website (plan 97, Р1): the letter's link leads there anyway.
          onPress={() => Linking.openURL(webPageUrl(language, 'forgot-password')).catch(() => {})}
          accessibilityRole="link"
          testID="login-forgot-password"
        >
          <Text style={styles.link}>{t('auth.signIn.forgotPassword')}</Text>
        </TouchableOpacity>

        {onCreateAccount && (
          <View style={styles.linkRow}>
            <Text style={styles.linkRowText}>{t('auth.signIn.noAccount')}</Text>
            <Text style={styles.link} onPress={onCreateAccount} accessibilityRole="button" testID="login-create-account">
              {t('auth.signIn.createAccount')}
            </Text>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
