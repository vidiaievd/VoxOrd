import { useEffect, useMemo, useState } from 'react';
import { courseHomeResource, unitContentsResource, type CourseResource } from '../lib/courseResources';
import { readCachedAny } from '../lib/swrCache';
import { ruleIdsOf, unitsBeside } from '../lib/textRelated';
import { useUnitContents } from './useUnitContents';

/** The cached copy when there is one: this only looks for where a rule stands. */
async function cachedOrLoaded<T>(resource: CourseResource<T>): Promise<T> {
  return (await readCachedAny<T>([resource.key])) ?? resource.load();
}

/**
 * The unit each of these grammar rules stands in, looked for among the units beside this
 * one. A rule of another level, or of no unit, is absent: there is nowhere to open it.
 */
export function useRuleUnits(
  ruleIds: readonly string[],
  unitId: string,
  courseId: string,
): ReadonlyMap<string, string> {
  const contents = useUnitContents(unitId).data;
  const wanted = [...new Set(ruleIds)].sort().join(',');

  // Rules standing in another unit of the level, looked for only when this one lacks them.
  const [elsewhere, setElsewhere] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!contents || !wanted) return;
    const here = new Set(ruleIdsOf(contents));
    const missing = new Set(wanted.split(',').filter(id => !here.has(id)));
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
  }, [contents, wanted, courseId, unitId]);

  return useMemo(() => {
    const here = new Set(contents ? ruleIdsOf(contents) : []);
    const out = new Map<string, string>();
    for (const ruleId of wanted ? wanted.split(',') : []) {
      const unit = here.has(ruleId) ? unitId : elsewhere[ruleId];
      if (unit) out.set(ruleId, unit);
    }
    return out;
  }, [contents, wanted, elsewhere, unitId]);
}
