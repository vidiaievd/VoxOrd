import { useMemo } from 'react';
import type { TextGrammarExample } from '../api/lessons';
import {
  lessonExercisesResource,
  lessonGrammarResource,
} from '../lib/courseResources';
import { unitExercisesOf } from '../lib/textRelated';
import { useUiLanguage } from '../i18n';
import { useSwrResource } from './useSwrResource';
import { useRuleUnits } from './useRuleUnits';
import { useUnitContents } from './useUnitContents';

export interface TextGrammarLink {
  atomId: string;
  title: string;
  /** The rule to open and the unit it stands in; null when the course has none. */
  rule: { ruleId: string; unitId: string } | null;
}

export interface TextRelated {
  grammar: TextGrammarLink[];
  /** The exercises written to the text that stand in its unit. */
  exerciseIds: string[];
}

/**
 * What stands under a text (platform plan 101, step 41a): the grammar it is there to show
 * and the exercises written to it. Empty while unknown, and when it cannot be read — the
 * text itself never waits for this.
 */
export function useTextRelated(lessonId: string, unitId: string, courseId: string): TextRelated {
  const uiLanguage = useUiLanguage();
  const grammarResource = useMemo(
    () => lessonGrammarResource(lessonId, uiLanguage),
    [lessonId, uiLanguage],
  );
  const exercisesResource = useMemo(() => lessonExercisesResource(lessonId), [lessonId]);
  const grammar = useSwrResource<TextGrammarExample[]>(
    grammarResource.key,
    grammarResource.load,
    grammarResource.fallbackKeys,
  ).data;
  const linked = useSwrResource<string[]>(exercisesResource.key, exercisesResource.load).data;
  const contents = useUnitContents(unitId).data;

  const examples = useMemo(
    () => (grammar ?? []).filter(example => !example.broken && example.title),
    [grammar],
  );

  const ruleUnits = useRuleUnits(
    examples.flatMap(e => e.rules.map(r => r.ruleId)),
    unitId,
    courseId,
  );

  return useMemo(
    () => ({
      grammar: examples.map(example => {
        const rule = example.rules.find(r => ruleUnits.has(r.ruleId));
        return {
          atomId: example.atomId,
          title: example.title!,
          rule: rule ? { ruleId: rule.ruleId, unitId: ruleUnits.get(rule.ruleId)! } : null,
        };
      }),
      exerciseIds: contents && linked ? unitExercisesOf(contents, linked) : [],
    }),
    [contents, examples, ruleUnits, linked],
  );
}
