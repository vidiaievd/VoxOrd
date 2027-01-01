import type { ExerciseDisplay } from '../../api/types';
import { taskText } from './TaskInstruction';

const display = (content: Record<string, unknown>, templateCode = 'fill_in_blank') =>
  ({
    templateCode,
    content,
    instructions: [{ instructionText: ' Вставьте слово. ' }],
  }) as unknown as ExerciseDisplay;

describe('taskText', () => {
  it('is the instruction of the exercise', () => {
    expect(taskText(display({}))).toBe('Вставьте слово.');
  });

  it('is empty without an instruction', () => {
    expect(taskText({ templateCode: 'fill_in_blank', content: {} } as ExerciseDisplay)).toBe('');
  });

  it('is left out when the body already shows the same words', () => {
    expect(taskText(display({ context: 'Вставьте слово.' }))).toBe('');
    expect(taskText(display({ instruction: 'Вставьте слово.' }, 'text_order'))).toBe('');
    // Only `text_order` draws the author's instruction as its context.
    expect(taskText(display({ instruction: 'Вставьте слово.' }))).toBe('Вставьте слово.');
  });
});
