import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { ThemeProvider } from '../../providers/ThemeProvider';
import type { DueExerciseRow as Row } from '../../lib/exerciseReview';
import { DueExerciseRow } from './DueExerciseRow';

jest.mock('../../hooks/useSettings', () => ({
  useSettings: () => ({ theme: 'dark' }),
}));
jest.mock('../../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      vars === undefined ? key : `${key} ${JSON.stringify(vars)}`,
    language: 'ru',
  }),
  useUiLanguage: () => 'ru',
  templateName: (code: string) => (code === 'word_bank_gap_fill' ? 'Заполнение пропусков' : null),
}));

const row = (over: Partial<Row>): Row => ({
  exerciseId: 'ex-1',
  cards: 1,
  dueAt: Date.now(),
  courseId: 'course-1',
  unitId: 'unit-1',
  unitTitle: '1A — Stillingsannonsen',
  title: null,
  templateCode: 'word_bank_gap_fill',
  ...over,
});

function texts(r: Row): string[] {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <ThemeProvider>
        <DueExerciseRow row={r} onPress={() => undefined} />
      </ThemeProvider>,
    );
  });
  return tree.root.findAllByType(Text).map(t => String(t.props.children));
}

// Platform plan 91, 1.8-76: «Заполнение пропусков · Заполнение пропусков · к повтору вчера».
describe('DueExerciseRow', () => {
  it('names an untitled exercise by its type and tells it apart by its unit', () => {
    const [title, sub] = texts(row({}));
    expect(title).toBe('Заполнение пропусков');
    expect(sub).toContain('"type":"1A — Stillingsannonsen"');
  });

  it("puts the type under the author's own title", () => {
    const [title, sub] = texts(row({ title: 'Husker du teksten? — 1A' }));
    expect(title).toBe('Husker du teksten? — 1A');
    expect(sub).toContain('"type":"Заполнение пропусков"');
  });
});
