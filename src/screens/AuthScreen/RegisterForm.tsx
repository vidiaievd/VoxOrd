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
  ScrollView,
} from 'react-native';
import { useTranslation } from '../../i18n';
import { useTheme } from '../../providers/ThemeProvider';
import { authService } from '../../api/auth';
import { ApiError } from '../../api/client';
import { isServerOutOfReach } from '../../api/isNetworkError';
import { connectivity } from '../../services/connectivity';
import { Icon } from '../../components/ui';
import { webPageUrl } from '../../lib/legal';
import { registerProblem, type RegisterProblem } from '../../lib/registration';
import { makeFormStyles } from './formStyles';

type Problem = RegisterProblem | 'emailTaken' | 'refused' | 'offline';

interface Props {
  /** The account is made and the letter on its way: ask for the code next. */
  onRegistered: (email: string) => void;
  onSignIn: () => void;
}

/**
 * A learner's account (plan 97, step 14): email, the password once with «show», the terms and
 * the privacy policy (opened on the website), «I am 18 or older». Name and languages are asked
 * by the onboarding after the first sign-in. Teachers and tutors sign up on the website.
 */
export function RegisterForm({ onRegistered, onSignIn }: Props) {
  const { t, language } = useTranslation();
  const { colors } = useTheme();
  const styles = makeFormStyles(colors);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const open = (page: string) => Linking.openURL(webPageUrl(language, page)).catch(() => {});

  async function handleSubmit() {
    if (isSubmitting) return;
    const found = registerProblem({ email, password, acceptedTerms, ageConfirmed });
    if (found) {
      setProblem(found);
      return;
    }
    setIsSubmitting(true);
    setProblem(null);
    const address = email.trim();
    try {
      await connectivity.recheck();
      await authService.register({ email: address, password, locale: language });
      onRegistered(address);
    } catch (e) {
      if (isServerOutOfReach(e)) setProblem('offline');
      else if (e instanceof ApiError && e.code === 'USER_ALREADY_EXISTS') setProblem('emailTaken');
      else setProblem('refused');
    } finally {
      setIsSubmitting(false);
    }
  }

  const [before, between, after] = splitAround(t('auth.register.acceptTerms'));

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.form}>
          <Text style={styles.heading} accessibilityRole="header">
            {t('auth.register.title')}
          </Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              setProblem(null);
            }}
            placeholder={t('auth.register.email')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            editable={!isSubmitting}
            testID="register-email"
          />
          <View style={styles.passwordRow}>
            <TextInput
              style={[styles.input, styles.passwordInput]}
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setProblem(null);
              }}
              placeholder={t('auth.register.password')}
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!revealed}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              autoComplete="new-password"
              editable={!isSubmitting}
              testID="register-password"
            />
            <TouchableOpacity
              style={styles.reveal}
              onPress={() => setRevealed((r) => !r)}
              accessibilityRole="button"
            >
              <Text style={styles.link}>
                {revealed ? t('auth.register.hidePassword') : t('auth.register.showPassword')}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.hint}>{t('auth.register.passwordHint')}</Text>

          <CheckRow
            checked={acceptedTerms}
            onToggle={() => {
              setAcceptedTerms((v) => !v);
              setProblem(null);
            }}
            label={t('auth.register.acceptTerms', {
              terms: t('auth.register.terms'),
              privacy: t('auth.register.privacy'),
            })}
            styles={styles}
            testID="register-terms"
          >
            {before}
            <Text style={styles.link} onPress={() => open('terms')} accessibilityRole="link">
              {t('auth.register.terms')}
            </Text>
            {between}
            <Text style={styles.link} onPress={() => open('privacy')} accessibilityRole="link">
              {t('auth.register.privacy')}
            </Text>
            {after}
          </CheckRow>
          <CheckRow
            checked={ageConfirmed}
            onToggle={() => {
              setAgeConfirmed((v) => !v);
              setProblem(null);
            }}
            label={t('auth.register.ageConfirmed')}
            styles={styles}
            testID="register-age"
          >
            {t('auth.register.ageConfirmed')}
          </CheckRow>

          {problem && (
            <Text style={styles.error} accessibilityRole="alert" testID="register-problem">
              {t(`auth.register.problem.${problem}`)}
            </Text>
          )}

          <TouchableOpacity
            style={[styles.button, isSubmitting && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={isSubmitting}
            activeOpacity={0.8}
            testID="register-submit"
          >
            {isSubmitting ? (
              <ActivityIndicator color={colors.textInverted} />
            ) : (
              <Text style={styles.buttonText}>{t('auth.register.submit')}</Text>
            )}
          </TouchableOpacity>

          <View style={styles.linkRow}>
            <Text style={styles.linkRowText}>{t('auth.register.haveAccount')}</Text>
            <Text style={styles.link} onPress={onSignIn} accessibilityRole="button">
              {t('auth.register.signIn')}
            </Text>
          </View>
          <Text style={styles.footnote}>{t('auth.register.teacherNote')}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/**
 * The consent sentence around its two links: «I accept the {terms} and the {privacy}» → the text
 * before the first, between them and after the second. A translation that moved the links keeps
 * working as long as both placeholders are in it, in this order.
 */
export function splitAround(sentence: string): [string, string, string] {
  const terms = sentence.indexOf('{terms}');
  const privacy = sentence.indexOf('{privacy}');
  if (terms < 0 || privacy < terms) return [sentence, '', ''];
  return [
    sentence.slice(0, terms),
    sentence.slice(terms + '{terms}'.length, privacy),
    sentence.slice(privacy + '{privacy}'.length),
  ];
}

function CheckRow({
  checked,
  onToggle,
  label,
  styles,
  testID,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  styles: ReturnType<typeof makeFormStyles>;
  testID: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.checkRow}>
      <TouchableOpacity
        onPress={onToggle}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked }}
        hitSlop={10}
        testID={testID}
      >
        <View style={[styles.checkBox, checked && styles.checkBoxOn]}>
          {checked && <Icon name="Check" size={14} color={colors.textInverted} />}
        </View>
      </TouchableOpacity>
      <Text style={styles.checkLabel} onPress={onToggle}>
        {children}
      </Text>
    </View>
  );
}
