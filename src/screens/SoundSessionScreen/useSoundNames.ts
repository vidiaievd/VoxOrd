import { useEffect, useMemo, useState } from 'react';

import { getSoundCard, type SoundCard } from '../../api/soundSession';
import { useTranslation } from '../../i18n';
import { familyOf } from './soundSessionLogic';

/**
 * How a learner reads a sound (platform plan 91, 1.8-100): the catalogue's title in the interface
 * language with the IPA after it — «Звук ø [ø œ]» — never the atom's code. Pure.
 */
export function soundName(card: Pick<SoundCard, 'title' | 'ipa'>): string {
  const title = card.title.trim();
  const ipa = card.ipa.trim();
  return ipa === '' ? title : `${title} [${ipa}]`;
}

/** One card read per (locale, atom) while the app runs; a failed read is asked again next time. */
const cache = new Map<string, Promise<string | null>>();

function nameOf(atomId: string, locale: string): Promise<string | null> {
  const key = `${locale}|${atomId}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = getSoundCard(atomId, locale)
      .then(card => (card.title.trim() === '' ? null : soundName(card)))
      .catch(() => null)
      .then(name => {
        if (name === null) {
          cache.delete(key);
        }
        return name;
      });
    cache.set(key, pending);
  }
  return pending;
}

/** Test seam: forget what was read. */
export function resetSoundNames(): void {
  cache.clear();
}

/**
 * Names of the sounds a screen shows, read from their cards (content-service caches them too).
 * The lookup falls back on the family code while a card is on its way, or when it failed.
 */
export function useSoundNames(atomIds: readonly string[]): (atomId: string) => string {
  const { language } = useTranslation();
  const idsKey = useMemo(() => [...new Set(atomIds)].sort().join(','), [atomIds]);
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    for (const atomId of idsKey === '' ? [] : idsKey.split(',')) {
      nameOf(atomId, language).then(name => {
        const key = `${language}|${atomId}`;
        if (live && name !== null) {
          setNames(prev => (prev[key] === name ? prev : { ...prev, [key]: name }));
        }
      });
    }
    return () => {
      live = false;
    };
  }, [idsKey, language]);

  return (atomId: string) => names[`${language}|${atomId}`] ?? familyOf(atomId);
}
