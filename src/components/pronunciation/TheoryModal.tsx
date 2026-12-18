import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { useTranslation } from '../../i18n';
import {
  readLastTab,
  rememberTab,
  REPORT_TAB_SCRIPT,
  startTab,
  tabOfAtom,
  tabOfMessage,
  theoryNames,
  theoryUri,
  type TheoryTab,
  type TheoryTarget,
} from '../../lib/pronunciationTheory/theory';
import { typography } from '../../theme/typography';
import { useTheme } from '../../providers/ThemeProvider';

/* ─────────────────────────────────────────────────────────────────────────
 * The pronunciation theory pop-up (platform plan 91-pronunciation, phase 9, step 4 / T3) — the web's
 * `TheoryDialog` on the phone: the web's own pages in a WebView, from the app's assets, opened on
 * the tab that explains a sound. «Back» closes it and the learner is where they were; the tab they
 * left it on is where «Theory» without a sound reopens.
 * ────────────────────────────────────────────────────────────────────── */

export interface TheoryModalProps {
  target: TheoryTarget | null;
  onClose: () => void;
  /** «Sound card» beside the title — a sound's card opens next to the theory, not instead of it. */
  onOpenCard?: (atomId: string) => void;
}

export function TheoryModal({ target, onClose, onOpenCard }: TheoryModalProps) {
  const { t, language } = useTranslation();
  const { colors, isDark } = useTheme();
  const names = theoryNames(language);
  const shown = useRef<TheoryTab | null>(null);
  const [tab, setTab] = useState<TheoryTab | null>(null);
  const [broken, setBroken] = useState(false);

  // The tab to open on is decided once per opening: the page then moves on its own.
  useEffect(() => {
    if (target === null) {
      setTab(null);
      return;
    }
    let live = true;
    setBroken(false);
    shown.current = null;
    void readLastTab().then(last => {
      if (live) setTab(startTab(target, last));
    });
    return () => {
      live = false;
    };
  }, [target]);

  const close = useCallback(() => {
    if (shown.current !== null) rememberTab(shown.current);
    onClose();
  }, [onClose]);

  const card = target?.withCard && target.atomId !== undefined ? target.atomId : null;

  return (
    <Modal visible={target !== null} animationType="slide" onRequestClose={close} statusBarTranslucent>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pronunciationTheory.close')}
            onPress={close}
            hitSlop={8}
            testID="theory-close"
          >
            <Text style={[typography.body, { color: colors.text }]}>✕</Text>
          </Pressable>
          <Text style={[typography.cardTitle, { color: colors.text, flex: 1 }]} accessibilityRole="header">
            {names.title}
          </Text>
          {card !== null && onOpenCard !== undefined ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpenCard(card)}
              hitSlop={8}
              testID="theory-card-link"
            >
              <Text style={[typography.secondary, { color: colors.accentBase }]}>
                {t('pronunciationTheory.card')} ›
              </Text>
            </Pressable>
          ) : null}
        </View>
        {broken ? (
          <Text accessibilityRole="alert" style={[typography.secondary, { color: colors.neutral400, padding: 16 }]}>
            {t('pronunciationTheory.missing')}
          </Text>
        ) : tab !== null ? (
          <WebView
            testID="theory-webview"
            source={{ uri: theoryUri({ locale: language, dark: isDark, tab }) }}
            originWhitelist={['file://*']}
            allowFileAccess
            allowingReadAccessToURL="file:///android_asset/"
            javaScriptEnabled
            domStorageEnabled={false}
            mediaPlaybackRequiresUserAction
            injectedJavaScriptBeforeContentLoaded={REPORT_TAB_SCRIPT}
            onMessage={e => {
              const now = tabOfMessage(e.nativeEvent.data);
              if (now !== null) shown.current = now;
            }}
            onError={() => setBroken(true)}
            onHttpError={() => setBroken(true)}
            style={{ flex: 1, backgroundColor: colors.bg }}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

/** A pop-up owned by the component that opens it: `open(target)`, and `element` placed anywhere in its tree. */
export function useTheory(onOpenCard?: (atomId: string) => void): {
  open: (target?: TheoryTarget) => void;
  element: ReactNode;
  /** Whether a sound's tile should open the theory (the theory names it) rather than only its card. */
  names: (atomId: string) => boolean;
} {
  const [target, setTarget] = useState<TheoryTarget | null>(null);
  const open = useCallback((next: TheoryTarget = {}) => setTarget(next), []);
  const element = <TheoryModal target={target} onClose={() => setTarget(null)} onOpenCard={onOpenCard} />;
  return { open, element, names: atomId => tabOfAtom(atomId) !== null };
}
