import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';

/**
 * Something the learner may look at, one tap away (platform plan 903): the author's hint or the
 * note under a sentence found wrong. Closed at first — reading it is their choice.
 */
export function HintToggle({
  lines,
  show,
  hide,
}: {
  lines: readonly string[];
  /** The button's words while closed, and while open. */
  show: string;
  hide: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  if (lines.length === 0) return null;
  return (
    <View style={{ marginTop: 4 }}>
      <TouchableOpacity
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
      >
        <Text style={{ fontSize: 13, fontWeight: '500', color: colors.accentBase }}>{open ? hide : show}</Text>
      </TouchableOpacity>
      {open
        ? lines.map((line, i) => (
            <Text key={i} style={{ fontSize: 14, lineHeight: 20, color: colors.neutral400, marginTop: 2 }}>
              {line}
            </Text>
          ))
        : null}
    </View>
  );
}
