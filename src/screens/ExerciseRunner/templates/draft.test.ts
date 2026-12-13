import type { ExerciseDisplay } from '../../../api/types';
import {
  keepsDraft,
  readShortAnswerDraft,
  readWritingDraft,
  resumesWork,
  shortAnswerDraft,
  writingDraft,
} from './draft';

const open = (draftAnswer: unknown, answeredQuestions: unknown[] = []) =>
  ({
    attemptId: 'a',
    answeredQuestions,
    checkedRows: [],
    pickedOptions: [],
    questionStates: [],
    segmentStates: [],
    draftAnswer,
  }) as never;

describe('free-form drafts (plan 91, 1.8-84)', () => {
  it('writing_task: the web’s shape both ways', () => {
    expect(writingDraft('Hei ', ['p1'], 12.4)).toEqual({ text: 'Hei ', ticked: ['p1'], elapsedSeconds: 12 });
    expect(writingDraft('  ', [], 3)).toBeNull();
    expect(readWritingDraft({ text: 'Hei', ticked: ['p1', 7], elapsedSeconds: 5 })).toEqual({
      text: 'Hei',
      ticked: ['p1'],
    });
    expect(readWritingDraft({ text: 'Hei' })).toEqual({ text: 'Hei', ticked: [] });
    expect(readWritingDraft({ text: '' })).toBeNull();
    expect(readWritingDraft({ takes: {} })).toBeNull();
    expect(readWritingDraft(null)).toBeNull();
  });

  it('short_answer: the open question only', () => {
    expect(shortAnswerDraft('q2', 'svar')).toEqual({ answers: [{ questionId: 'q2', text: 'svar' }] });
    expect(shortAnswerDraft('q2', ' ')).toBeNull();
    expect(readShortAnswerDraft({ answers: [{ questionId: 'q2', text: 'svar' }] })).toEqual({
      questionId: 'q2',
      text: 'svar',
    });
    expect(readShortAnswerDraft({ answers: [{ questionId: 'q2', text: '' }] })).toBeNull();
    expect(readShortAnswerDraft({ text: 'x' })).toBeNull();
  });

  it('resumes only work worth picking up', () => {
    expect(resumesWork('writing_task', open({ text: 'Hei' }))).toBe(true);
    expect(resumesWork('writing_task', open(null))).toBe(false);
    expect(resumesWork('writing_task', null)).toBe(false);
    expect(resumesWork('short_answer', open(null, [{ questionId: 'q1' }]))).toBe(true);
    expect(resumesWork('short_answer', open({ answers: [{ questionId: 'q1', text: 'x' }] }))).toBe(true);
    expect(resumesWork('short_answer', open(null))).toBe(false);
    expect(resumesWork('error_correction', open({ text: 'Hei' }))).toBe(false);
  });

  it('leaving promises a draft only where one is kept', () => {
    const d = (templateCode: string, content: unknown = {}) => ({ id: 'x', templateCode, content }) as unknown as ExerciseDisplay;
    expect(keepsDraft(d('short_answer'))).toBe(true);
    expect(keepsDraft(d('multiple_choice'))).toBe(false);
    expect(keepsDraft(null)).toBe(false);
  });
});
