import React, { createContext, useContext, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { radii } from '../../theme/spacing';
import { ChoiceOption, Icon } from '../../components/ui';
import { useTranslation } from '../../i18n';
import { languageName, PICKER_LANGUAGES } from '../../lib/intake/languageNames';

/** A small pill: one of several (radio) or several of many (checkbox). */
export function Chip({
  label,
  selected,
  onPress,
  disabled,
  role = 'checkbox',
  testID,
  secondary,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  role?: 'radio' | 'checkbox';
  testID?: string;
  /** A chosen chip of the second rank (an extra interest): outlined instead of filled. */
  secondary?: boolean;
}) {
  const { colors, typography } = useTheme();
  const filled = selected && !secondary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled && !selected}
      accessibilityRole={role}
      accessibilityState={{ checked: selected, disabled: !!disabled && !selected }}
      testID={testID}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: radii.pillSmall,
        borderWidth: 1,
        borderColor: selected ? colors.accentBase : colors.neutral700,
        backgroundColor: filled ? colors.accent900 : 'transparent',
        opacity: disabled && !selected ? 0.4 : 1,
      }}
    >
      <Text style={[typography.cardTitle, { color: selected ? colors.accent200 : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

/** A card-sized option with an optional second line (levels). */
export function Option({
  title,
  description,
  selected,
  onPress,
  role = 'radio',
  testID,
}: {
  title: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  role?: 'radio' | 'checkbox';
  testID?: string;
}) {
  const { colors, typography } = useTheme();
  if (!description) {
    return (
      <View testID={testID}>
        <ChoiceOption label={title} state={selected ? 'selected' : 'idle'} onPress={onPress} role={role} />
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      testID={testID}
      style={{
        borderRadius: radii.plate,
        borderWidth: 1,
        borderColor: selected ? colors.accentBase : colors.neutral700,
        backgroundColor: selected ? colors.accent900 : 'transparent',
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}
    >
      <Text style={[typography.cardTitleMedium, { color: colors.text }]}>{title}</Text>
      <Text style={[typography.secondary, { color: colors.neutral400, marginTop: 2 }]}>{description}</Text>
    </Pressable>
  );
}

export function Label({ children, hint }: { children: string; hint?: string }) {
  const { colors, typography } = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Text style={[typography.cardTitleMedium, { color: colors.text }]}>{children}</Text>
      {hint ? <Text style={[typography.meta, { color: colors.neutral400 }]}>{hint}</Text> : null}
    </View>
  );
}

/**
 * Brings a problem line into view when it appears (1.8-117): «Next» refused by a field below the
 * fold otherwise looks like a button that does nothing. The flow's scroll view provides it.
 */
export const RevealProblemContext = createContext<((line: React.ComponentRef<typeof Text>) => void) | null>(null);

export function ProblemText({ children }: { children?: string | null }) {
  const { colors, typography } = useTheme();
  const reveal = useContext(RevealProblemContext);
  const ref = useRef<React.ComponentRef<typeof Text>>(null);
  if (!children) return null;
  return (
    <Text
      ref={ref}
      onLayout={() => {
        if (ref.current) reveal?.(ref.current);
      }}
      style={[typography.secondary, { color: colors.danger }]}
      accessibilityRole="alert"
    >
      {children}
    </Text>
  );
}

export function Field({
  value,
  onChangeText,
  placeholder,
  maxLength,
  testID,
  editable = true,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  testID?: string;
  editable?: boolean;
}) {
  const { colors, typography } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.neutral500}
      maxLength={maxLength}
      editable={editable}
      testID={testID}
      style={[
        typography.body,
        {
          color: colors.text,
          borderWidth: 1,
          borderColor: colors.neutral700,
          borderRadius: radii.plate,
          paddingHorizontal: 14,
          paddingVertical: 12,
          opacity: editable ? 1 : 0.5,
        },
      ]}
    />
  );
}

/**
 * A language chosen from the list (`PICKER_LANGUAGES`) in a sheet. Shows the chosen one's name;
 * `excluded` codes are not offered.
 */
export function LanguageSelect({
  value,
  onChange,
  placeholder,
  excluded = [],
  testID,
}: {
  value: string;
  onChange: (code: string) => void;
  placeholder: string;
  excluded?: readonly string[];
  testID?: string;
}) {
  const { colors, typography } = useTheme();
  const { t, language } = useTranslation();
  const [open, setOpen] = useState(false);
  const offered = PICKER_LANGUAGES.filter((c) => !excluded.includes(c) || c === value);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        testID={testID}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.neutral700,
          borderRadius: radii.plate,
          paddingHorizontal: 14,
          paddingVertical: 12,
        }}
      >
        <Text style={[typography.body, { flex: 1, color: value ? colors.text : colors.neutral500 }]}>
          {value ? languageName(value, language) : placeholder}
        </Text>
        <Icon name="CaretDown" size={16} color={colors.neutral400} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={() => setOpen(false)} />
        <View
          style={{
            maxHeight: '70%',
            backgroundColor: colors.surface,
            borderTopLeftRadius: radii.card,
            borderTopRightRadius: radii.card,
            paddingTop: 16,
          }}
        >
          <Text style={[typography.cardTitleMedium, { color: colors.text, paddingHorizontal: 18, marginBottom: 8 }]}>
            {t('intake.languages.pickTitle')}
          </Text>
          <FlatList
            data={offered}
            keyExtractor={(c) => c}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onChange(item);
                  setOpen(false);
                }}
                accessibilityRole="button"
                style={{ paddingHorizontal: 18, paddingVertical: 14, flexDirection: 'row', alignItems: 'center' }}
              >
                <Text style={[typography.body, { flex: 1, color: colors.text }]}>{languageName(item, language)}</Text>
                {item === value ? <Icon name="Check" size={16} color={colors.accent300} /> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}
