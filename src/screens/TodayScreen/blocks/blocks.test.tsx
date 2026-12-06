import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../../providers/ThemeProvider';
import { recordedSubmissions } from '../../../api/__fixtures__/submissionsRecorded';
import { parseMasteryProfile } from '../../../api/masteryProfile';
import { latestReviewed, parseSubmissionsPage, type MySubmissions } from '../../../api/submissions';
import { TeacherFeedback } from './TeacherFeedback';
import { WorkOnThis } from './WorkOnThis';
import { NextClass } from './NextClass';
import { SoloWriting } from './SoloWriting';

/*
 * A block whose source failed with nothing cached gets `null` from its hook (the ports throw
 * on 5xx, the SWR hook keeps no data) — and must then draw nothing, leaving the rest of Today.
 */

jest.mock('../../../hooks/useSettings', () => ({ useSettings: () => ({ theme: 'dark', uiLanguage: 'ru' }) }));

let mockSubmissions: MySubmissions | null = null;
jest.mock('../../../hooks/useMySubmissions', () => ({
  useMySubmissions: () => ({ status: 'loaded', submissions: mockSubmissions, stale: false, refresh: async () => {} }),
}));
let mockSoloDismissed = false;
/** Accounts that closed the notice — the store keeps the choice per account (plan 91, 1.4.8). */
const mockSoloDismissedBy = new Set<string>();
const mockDismissSolo = jest.fn((userId: string) => mockSoloDismissedBy.add(userId));
jest.mock('../../../store/soloWritingNoticeStore', () => ({
  isSoloWritingDismissed: async (userId: string) => mockSoloDismissed || mockSoloDismissedBy.has(userId),
  dismissSoloWriting: (userId: string) => mockDismissSolo(userId),
}));
let mockProfile: unknown = null;
jest.mock('../../../hooks/useMasteryProfile', () => ({
  useMasteryProfile: () => ({ profile: mockProfile, refresh: async () => {} }),
}));

function render(el: React.ReactElement) {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ThemeProvider>{el}</ThemeProvider>);
  });
  return tree;
}

const texts = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-10-24T12:00:00.000Z'));
});
afterAll(() => jest.useRealTimers());

describe('TeacherFeedback', () => {
  it('draws nothing when the list could not be read', () => {
    mockSubmissions = null;
    expect(render(<TeacherFeedback offline={false} onNavigate={jest.fn()} />).toJSON()).toBeNull();
  });

  it('opens the latest review, and Back returns to Today', () => {
    const items = parseSubmissionsPage(recordedSubmissions.mine)!;
    mockSubmissions = { items, pendingCount: 5, pendingCapped: false, self: [] };
    const onNavigate = jest.fn();

    const tree = render(<TeacherFeedback offline={false} onNavigate={onNavigate} />);

    expect(texts(tree)).toEqual(expect.arrayContaining(['От преподавателя', 'Зачтено', 'У преподавателя: 5']));
    act(() => tree.root.findByProps({ accessibilityRole: 'button' }).props.onPress());
    expect(onNavigate).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Submission', returnTo: { name: 'Today' } }),
    );
  });

  it('offline, says new reviews come later instead of a count', () => {
    mockSubmissions = { items: parseSubmissionsPage(recordedSubmissions.mine)!, pendingCount: 5, pendingCapped: false, self: [] };
    const all = texts(render(<TeacherFeedback offline onNavigate={jest.fn()} />));
    expect(all).toContain('Новые отзывы появятся при подключении');
    expect(all).not.toContain('У преподавателя: 5');
  });
});

describe('WorkOnThis', () => {
  it('draws nothing without a profile', () => {
    mockProfile = null;
    expect(render(<WorkOnThis onOpenPractice={jest.fn()} />).toJSON()).toBeNull();
  });

  it('names topics and no numbers', () => {
    mockProfile = parseMasteryProfile(recordedSubmissions.mastery);
    const all = texts(render(<WorkOnThis onOpenPractice={jest.fn()} />));
    expect(all).toContain('Стоит поработать');
    expect(all).toContain('Чтение');
    expect(all.some((s) => /\d/.test(s))).toBe(false);
  });
});

describe('NextClass', () => {
  it('has no empty card', () => {
    expect(render(<NextClass nextClass={null} />).toJSON()).toBeNull();
  });
});

describe('TeacherFeedback, AI-drafted line', () => {
  const drafted = (): MySubmissions => {
    const items = parseSubmissionsPage(recordedSubmissions.mine)!;
    const latest = latestReviewed(items, 'teacher')!;
    return {
      items: items.map((i) =>
        i === latest ? { ...i, decision: { ...i.decision!, aiDrafted: true } } : i,
      ),
      pendingCount: 0,
      pendingCapped: false,
      self: [],
    };
  };
  const line = 'Черновик отзыва подготовил ИИ, преподаватель проверил';

  it('says so only when the payer has review_draft on', () => {
    mockSubmissions = drafted();
    expect(texts(render(<TeacherFeedback offline={false} showAiDrafted onNavigate={jest.fn()} />))).toContain(line);
    expect(texts(render(<TeacherFeedback offline={false} onNavigate={jest.fn()} />))).not.toContain(line);
  });
});

describe('TeacherFeedback, a model’s word at a school (plan 80)', () => {
  const items = () => parseSubmissionsPage(recordedSubmissions.mine)!;

  it('leads with a provisional verdict, labelled as the model’s and waiting for the teacher', () => {
    const [first, ...rest] = items();
    const waiting = {
      ...first,
      attemptId: 'waiting',
      status: 'pending' as const,
      decision: null,
      provisional: { outcome: 'approved' as const, comment: 'Bra jobbet.', at: '2026-10-24T11:00:00.000Z', countsAt: null },
    };
    mockSubmissions = { items: [waiting, first, ...rest], pendingCount: 1, pendingCapped: false, self: [] };
    const onNavigate = jest.fn();
    const tree = render(<TeacherFeedback offline={false} onNavigate={onNavigate} />);
    const all = texts(tree);

    expect(all).toContain('ИИ: «Bra jobbet.»');
    expect(all).toContain('Проверено ИИ, ждёт преподавателя');
    act(() => {
      tree.root.findByProps({ accessibilityRole: 'button' }).props.onPress();
    });
    expect(onNavigate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Submission', submissionId: 'waiting' }));
  });

  it('says a model’s verdict counted at the term, not the teacher’s', () => {
    const [first, ...rest] = items();
    const atTerm = {
      ...first,
      attemptId: 'term',
      decision: { ...first.decision!, by: 'ai' as const, byUserId: null, byName: null, at: '2026-10-24T11:00:00.000Z', acceptedAtTerm: true },
    };
    mockSubmissions = { items: [atTerm, ...rest], pendingCount: 0, pendingCapped: false, self: [] };
    const all = texts(render(<TeacherFeedback offline={false} onNavigate={jest.fn()} />));

    expect(all).toContain('Засчитано автоматически — преподаватель не ответил в срок');
  });
});

describe('SoloWriting', () => {
  const flush = () => act(async () => {});

  it('stays quiet until the stored choice is read, then shows and can be closed for good', async () => {
    mockSoloDismissed = false;
    const tree = render(<SoloWriting userId="u1" precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    expect(tree.toJSON()).toBeNull();
    await flush();
    expect(texts(tree)).toContain('Письмо и речь');

    act(() => tree.root.findByProps({ accessibilityLabel: 'Скрыть' }).props.onPress());
    expect(mockDismissSolo).toHaveBeenCalledTimes(1);
    expect(mockDismissSolo).toHaveBeenCalledWith('u1');
    expect(tree.toJSON()).toBeNull();
  });

  // 1.4.8: closed by one learner, the notice was gone for every account on that phone.
  it('is closed per account: another learner on the same phone still sees it', async () => {
    mockSoloDismissed = false;
    mockSoloDismissedBy.clear();
    const first = render(<SoloWriting userId="a3" precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    act(() => first.root.findByProps({ accessibilityLabel: 'Скрыть' }).props.onPress());

    const other = render(<SoloWriting userId="b" precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    expect(texts(other)).toContain('Письмо и речь');

    const again = render(<SoloWriting userId="a3" precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    expect(again.toJSON()).toBeNull();
  });

  // 1.4.8: a Student+ learner was told «Check» is free and never heard of the model's review.
  it('words a paid plan with the advisory review apart from the free one', async () => {
    mockSoloDismissed = false;
    mockSoloDismissedBy.clear();
    const free = render(<SoloWriting userId="f" precheck advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    const freeText = texts(free).join(' ');
    expect(freeText).toContain('бесплатно');
    expect(freeText).not.toContain('предложит оценку');

    const plus = render(<SoloWriting userId="p" precheck advisory onFindSchool={jest.fn()} />);
    await flush();
    const plusText = texts(plus).join(' ');
    expect(plusText).not.toContain('бесплатно');
    expect(plusText).toContain('ИИ разберёт работу и предложит оценку');
  });

  it('says nothing without a signed-in learner', async () => {
    mockSoloDismissed = false;
    const tree = render(<SoloWriting userId={null} precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    expect(tree.toJSON()).toBeNull();
  });

  it('is a reference, not an offer: «Check» only where the plan has it, nothing to buy (plan 91, 1a.5)', async () => {
    mockSoloDismissed = false;
    const withCheck = render(<SoloWriting userId="u1" precheck advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    const shown = texts(withCheck).join('\n');
    expect(shown).toContain('нажмите «Проверить»');
    expect(shown).toContain('сравните работу с ответом автора');
    expect(shown).not.toContain('Подключить');

    const without = render(<SoloWriting userId="u1" precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    expect(texts(without).join('\n')).not.toContain('Проверить');
  });

  it('is not drawn once dismissed', async () => {
    mockSoloDismissed = true;
    const tree = render(<SoloWriting userId="u1" precheck={false} advisory={false} onFindSchool={jest.fn()} />);
    await flush();
    expect(tree.toJSON()).toBeNull();
  });
});
