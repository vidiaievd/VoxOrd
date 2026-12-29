import { useTranslation } from '../i18n';
import { nextStep } from '../lib/nextItem';
import { openContentItem } from '../lib/openContentItem';
import type { UnitContentsItem } from '../api/types';
import type { Screen } from '../navigation/screens';
import { useUnitContents } from './useUnitContents';

export interface NextStepState {
  /** The screen of the unit's next step; null when there is none or the unit is not known yet. */
  screen: Screen | null;
  /** «Next · Word list», or «Done» when the material is the unit's last. */
  label: string;
}

/** What «Next» under a material leads to, by its unit's own order (cached from the unit screen). */
export function useNextStep(
  place: { unitId: string; courseId: string },
  contentType: UnitContentsItem['contentType'],
  contentId: string,
): NextStepState {
  const { t } = useTranslation();
  const contents = useUnitContents(place.unitId).data;
  const next = contents ? nextStep(contents, contentType, contentId) : null;
  const screen = next && contents ? openContentItem(next, contents, place) : null;
  if (!next || !screen) return { screen: null, label: t('lessonReader.finish') };
  return {
    screen,
    label: next.title ? t('lessonReader.nextStep', { item: next.title }) : t('lessonReader.next'),
  };
}
