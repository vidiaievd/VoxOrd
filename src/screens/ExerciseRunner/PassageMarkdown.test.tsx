import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PassageMarkdown } from './PassageMarkdown';

/**
 * The lesson text under a `multiple_choice_group` (1.8-60): the author's Markdown is drawn,
 * not printed — no `>` or `**` reaches the learner, soft-wrapped lines run on.
 */

jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
  }),
}));

const TEXT_1A = [
  'Taras har jobbet som backend-utvikler i fem',
  'år, de siste to årene på hjemmekontor.',
  '',
  '> **Backend-utvikler søkes til Nordly Tech AS**',
  '>',
  '> Nordly Tech AS lager netthandelsløsninger.',
  '>',
  '> **Vi ønsker at du:**',
  '> - har erfaring med C# og .NET',
  '> - snakker norsk',
  '',
  '**Erik:** Ja, men den trenger ikke være perfekt.',
  '',
  '[audio:11b40b1c-9a2d-481c-8c4e-d504eecf6c7b]',
].join('\n');

/** Every string the tree draws, a host `Text` per line. */
function shownText(tree: ReactTestRenderer.ReactTestRenderer): string {
  const lines: string[] = [];
  const inline = (node: unknown): string =>
    typeof node === 'string'
      ? node
      : node && typeof node === 'object' && 'children' in node
        ? ((node as { children: unknown[] | null }).children ?? []).map(inline).join('')
        : '';
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as { type: string; children: unknown[] | null };
    if (n.type === 'Text') lines.push(inline(n));
    else (n.children ?? []).forEach(walk);
  };
  walk(tree.toJSON());
  return lines.join('\n');
}

describe('PassageMarkdown', () => {
  it('draws quotes, lists, bold and turns without their markup', () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      tree = ReactTestRenderer.create(<PassageMarkdown markdown={TEXT_1A} textStyle={{}} />);
    });
    const text = shownText(tree);

    expect(text).toContain('Taras har jobbet som backend-utvikler i fem år, de siste to årene på hjemmekontor.');
    expect(text).toContain('Backend-utvikler søkes til Nordly Tech AS');
    expect(text).toContain('har erfaring med C# og .NET');
    expect(text).toContain('Erik: Ja, men den trenger ikke være perfekt.');
    expect(text).not.toMatch(/\*\*|^>|\[audio:/m);
  });
});
