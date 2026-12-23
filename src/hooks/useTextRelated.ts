import { useEffect, useMemo, useState } from 'react';
import type { TextGrammarExample } from '../api/lessons';
import {
  courseHomeResource,
  lessonExercisesResource,
  lessonGrammarResource,
  unitContentsResource,
  type CourseResource,
} from '../lib/courseResources';
import { readCachedAny } from '../lib/swrCache';
import { ruleIdsOf, unitExercisesOf, unitsBeside } from '../lib/textRelated';
import { useUiLanguage } from '../i18n';
import { useSwrResource } from './useSwrResource';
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

/** The cached copy when there is one: this only looks for where a rule stands. */
async function cachedOrLoaded<T>(resource: CourseResource<T>): Promise<T> {
  return (await readCachedAny<T>([resource.key])) ?? resource.load();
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

  // Rules standing in another unit of the level, looked for only when this one lacks them.
  const [elsewhere, setElsewhere] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!contents) return;
    const here = new Set(ruleIdsOf(contents));
    const missing = new Set(
      examples.flatMap(e => e.rules.map(r => r.ruleId)).filter(id => !here.has(id)),
    );
    if (missing.size === 0) return;
    let cancelled = false;
    (async () => {
      const course = await cachedOrLoaded(courseHomeResource(courseId));
      for (const unit of unitsBeside(course, unitId)) {
        const other = await cachedOrLoaded(unitContentsResource(unit.id)).catch(() => null);
        if (cancelled) return;
        for (const ruleId of other ? ruleIdsOf(other) : []) {
          if (missing.delete(ruleId)) setElsewhere(found => ({ ...found, [ruleId]: unit.id }));
        }
        if (missing.size === 0) return;
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contents, examples, courseId, unitId]);

  return useMemo(() => {
    const here = new Set(contents ? ruleIdsOf(contents) : []);
    return {
      grammar: examples.map(example => {
        const rule = example.rules.find(r => here.has(r.ruleId) || elsewhere[r.ruleId]);
        return {
          atomId: example.atomId,
          title: example.title!,
          rule: rule
            ? {
                ruleId: rule.ruleId,
                unitId: here.has(rule.ruleId) ? unitId : elsewhere[rule.ruleId]!,
              }
            : null,
        };
      }),
      exerciseIds: contents && linked ? unitExercisesOf(contents, linked) : [],
    };
  }, [contents, examples, elsewhere, linked, unitId]);
}
