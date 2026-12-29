import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../providers/ThemeProvider';

const WAVE_WIDTH = 64;
const WAVE_HEIGHT = 12;
/** Five even half-swells about the line's own height: the same from either side. */
const WAVE = 'M2 6 q6 -9 12 0 t12 0 t12 0 t12 0 t12 0';

/** A rule across the page, broken in the middle by a wave: above it the task, below it the dialogue. */
export function WaveDivider() {
  const { colors } = useTheme();
  const rule = [styles.rule, { backgroundColor: colors.neutral700 }];
  return (
    <View
      testID="wave-divider"
      style={styles.row}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={rule} />
      <Svg width={WAVE_WIDTH} height={WAVE_HEIGHT} viewBox={`0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`}>
        <Path d={WAVE} fill="none" stroke={colors.accent500} strokeWidth={1.5} strokeLinecap="round" />
      </Svg>
      <View style={rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 10 },
  rule: { flex: 1, height: 1 },
});
