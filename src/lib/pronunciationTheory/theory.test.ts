import {
  startTab,
  tabOfAtom,
  tabOfHash,
  tabOfMessage,
  teachesTheory,
  theoryLocale,
  theoryUri,
  THEORY_TABS,
} from './theory';

describe('pronunciation theory (plan 91, phase 9, T3)', () => {
  it('teaches theory for Norwegian only', () => {
    expect(teachesTheory('nb')).toBe(true);
    expect(teachesTheory('no')).toBe(true);
    expect(teachesTheory('en')).toBe(false);
    expect(teachesTheory(undefined)).toBe(false);
  });

  it('names the tab of an atom from the index, and none for an unknown one', () => {
    expect(tabOfAtom('nb:kj')).not.toBeNull();
    expect(tabOfAtom('nb:nonsense')).toBeNull();
    expect(tabOfAtom(undefined)).toBeNull();
  });

  it('chooses the tab: explicit, then the atom, then the last, then the first', () => {
    const [first] = THEORY_TABS;
    const last = THEORY_TABS[THEORY_TABS.length - 1]!;
    expect(startTab({ tab: last }, null)).toBe(last);
    expect(startTab({ atomId: 'nb:kj' }, null)).toBe(tabOfAtom('nb:kj'));
    expect(startTab({}, last)).toBe(last);
    expect(startTab({}, null)).toBe(first);
  });

  it('builds the asset uri with the theme and the tab', () => {
    const tab = THEORY_TABS[0]!;
    const uri = theoryUri({ locale: theoryLocale('ru'), dark: true, tab });
    expect(uri.startsWith('file:///android_asset/pronunciation-theory/')).toBe(true);
    expect(uri).toContain('theme=dark');
    expect(uri.endsWith(`#${tab}`)).toBe(true);
  });

  it('reads a reported tab and ignores anything else', () => {
    const tab = THEORY_TABS[1]!;
    expect(tabOfHash(`#${tab}`)).toBe(tab);
    expect(tabOfHash('#nope')).toBeNull();
    expect(tabOfMessage(JSON.stringify({ tab }))).toBe(tab);
    expect(tabOfMessage('garbage')).toBeNull();
  });
});
