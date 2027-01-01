import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../providers/ThemeProvider';
import {
  BUBBLE_PATH,
  DOT_PATH,
  LETTER_PATH,
  LOCKUP_RATIO,
  LOCKUP_VIEW_BOX,
  LOGO_COLORS,
  LOGO_NAME,
  NAME_PATH,
} from './logoShapes';

/** The brand's mark with its name; the name takes the text colour of the theme. */
export function Logo({ height = 44 }: { height?: number }) {
  const { colors } = useTheme();
  return (
    <Svg
      width={height * LOCKUP_RATIO}
      height={height}
      viewBox={LOCKUP_VIEW_BOX}
      accessible
      accessibilityRole="image"
      accessibilityLabel={LOGO_NAME}
    >
      <Path fill={LOGO_COLORS.bubble} d={BUBBLE_PATH} />
      <Path fill={LOGO_COLORS.letter} d={LETTER_PATH} />
      <Path fill={LOGO_COLORS.dot} d={DOT_PATH} />
      <Path fill={colors.textPrimary} d={NAME_PATH} />
    </Svg>
  );
}
