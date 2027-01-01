import { useSettings } from '../../../hooks/useSettings';
import { isExperimentOn } from '../../../lib/experiments';
import type { CardFace } from './face';
import { FlipFace } from './flip/FlipFace';
import { HalvesFace } from './halves/HalvesFace';

export type { CardFace, CardFaceProps } from './face';

/**
 * The only place that reads the `cardHalves` flag. When the trial ends: return the winner here,
 * delete the other's folder, the flag in `lib/experiments` and its two strings.
 */
export function useCardFace(): CardFace {
  const { experiments } = useSettings();
  return isExperimentOn('cardHalves', experiments) ? HalvesFace : FlipFace;
}
