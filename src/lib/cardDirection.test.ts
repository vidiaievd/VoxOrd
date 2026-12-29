import { createDirectionPicker } from './cardDirection';

describe('createDirectionPicker', () => {
  it('never reverses a word that is not familiar', () => {
    const pick = createDirectionPicker();
    expect([1, 2, 3].map(id => pick(id, false, true))).toEqual(['forward', 'forward', 'forward']);
  });

  it('reverses every second familiar word, new ones not counted', () => {
    const pick = createDirectionPicker();
    expect(pick(1, true, true)).toBe('reverse');
    expect(pick(2, false, true)).toBe('forward');
    expect(pick(3, true, true)).toBe('forward');
    expect(pick(4, true, true)).toBe('reverse');
  });

  it('keeps the direction a word was first given', () => {
    const pick = createDirectionPicker();
    pick(1, true, true);
    pick(2, true, true);
    expect(pick(1, true, true)).toBe('reverse');
    expect(pick(2, true, true)).toBe('forward');
  });

  it('shows everything forward when reverse cards are off', () => {
    const pick = createDirectionPicker();
    expect([1, 2].map(id => pick(id, true, false))).toEqual(['forward', 'forward']);
  });
});
