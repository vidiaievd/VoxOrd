import { StyleSheet } from 'react-native';
import { ColorScheme } from '../../theme/colors';

/** The look the forms before the app share: sign in, create an account, the code. */
export const makeFormStyles = (colors: ColorScheme) =>
  StyleSheet.create({
    flex: {
      flex: 1,
      justifyContent: 'center',
    },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingVertical: 24,
    },
    form: {
      paddingHorizontal: 24,
    },
    heading: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 12,
    },
    body: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 20,
      marginBottom: 16,
    },
    hint: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 17,
      marginTop: -6,
      marginBottom: 12,
    },
    input: {
      backgroundColor: colors.backgroundInput,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: colors.textPrimary,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    passwordRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    passwordInput: {
      flex: 1,
    },
    reveal: {
      marginLeft: 8,
      marginBottom: 12,
      paddingHorizontal: 8,
      paddingVertical: 14,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
      marginBottom: 12,
      lineHeight: 18,
    },
    notice: {
      color: colors.textSecondary,
      fontSize: 13,
      marginBottom: 12,
      lineHeight: 18,
    },
    button: {
      backgroundColor: colors.accent,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
    },
    buttonDisabled: {
      opacity: 0.5,
    },
    buttonText: {
      color: colors.textInverted,
      fontSize: 15,
      fontWeight: '700',
    },
    link: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.accent,
    },
    linkRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 18,
    },
    linkRowText: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    centered: {
      alignSelf: 'center',
      marginTop: 14,
      paddingVertical: 6,
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      marginBottom: 12,
    },
    checkBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    checkBoxOn: {
      borderColor: colors.accent,
      backgroundColor: colors.accent,
    },
    checkLabel: {
      flex: 1,
      fontSize: 14,
      color: colors.textPrimary,
      lineHeight: 20,
    },
    codeInput: {
      textAlign: 'center',
      fontSize: 26,
      letterSpacing: 10,
      fontWeight: '700',
    },
    footnote: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 17,
      marginTop: 16,
      textAlign: 'center',
    },
  });
