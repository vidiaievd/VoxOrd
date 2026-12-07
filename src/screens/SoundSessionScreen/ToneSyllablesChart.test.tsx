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
  it('draws the reference over the take, one arrow per syllable, under the syllables as written', () => {
    const { texts, arrow, tree } = draw({ labels: ['jen', 'te'], reference: ['down', 'up'], learner: ['level', 'up'] });
    expect(texts).toEqual(expect.arrayContaining(['jen', 'te']));
    expect([arrow('tone-arrow-model-0'), arrow('tone-arrow-model-1')]).toEqual(['↘', '↗']);
    expect([arrow('tone-arrow-yours-0'), arrow('tone-arrow-yours-1')]).toEqual(['→', '↗']);
    // Each row reads out as one line for a screen reader.
    const rows = tree.root.findAllByType(View).filter(v => typeof v.props.accessibilityLabel === 'string');
    expect(rows).toHaveLength(2);
    expect(rows[1]!.props.accessibilityLabel).toContain('jen');
  });

  it('numbers the syllables when the word was not split', () => {
    const { texts } = draw({ labels: null, reference: ['down', 'down'], learner: ['up', 'up'] });
    expect(texts.filter(t => /1|2/.test(t))).toHaveLength(2);
  });
});
