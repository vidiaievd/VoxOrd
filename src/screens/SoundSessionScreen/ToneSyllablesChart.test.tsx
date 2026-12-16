import React from 'react';
import { Text, View } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ToneSyllablesChart } from './ToneSyllablesChart';
import type { ToneSyllables } from '../../api/soundSession';

/** The toneme as two syllable arrows (platform plan 91, П-25). */
function draw(syllables: ToneSyllables) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    tree = ReactTestRenderer.create(<ToneSyllablesChart syllables={syllables} />);
  });
  const texts = tree.root.findAllByType(Text).map(n => [n.props.children].flat(Infinity).join(''));
  const arrow = (id: string) => [tree.root.findByProps({ testID: id }).props.children].flat().join('');
  return { tree, texts, arrow };
}

describe('ToneSyllablesChart', () => {
  it('draws the reference over the take, the step arrow only, under the syllables as written (OQ-148, 1.8-159)', () => {
    const { texts, arrow, tree } = draw({ labels: ['jen', 'te'], reference: ['up', 'down'], learner: ['level', 'up'] });
    expect(texts).toEqual(expect.arrayContaining(['jen', 'te']));
    expect(arrow('tone-arrow-model')).toBe('↘');
    expect(arrow('tone-arrow-yours')).toBe('↗');
    // The slope inside the stressed vowel is not drawn: ↗ of the reference and → of the take are only first arrows.
    expect(texts.filter(t => /[↗↘→]/.test(t))).toEqual(['↘', '↗']);
    // Each row reads out as one line for a screen reader — the step under the second syllable.
    const rows = tree.root.findAllByType(View).filter(v => typeof v.props.accessibilityLabel === 'string');
    expect(rows).toHaveLength(2);
    expect(rows[1]!.props.accessibilityLabel).toContain('te');
    expect(rows[1]!.props.accessibilityLabel).not.toContain('jen');
  });

  it('numbers the syllables when the word was not split', () => {
    const { texts } = draw({ labels: null, reference: ['down', 'down'], learner: ['up', 'up'] });
    expect(texts.filter(t => /1|2/.test(t))).toHaveLength(2);
  });
});
