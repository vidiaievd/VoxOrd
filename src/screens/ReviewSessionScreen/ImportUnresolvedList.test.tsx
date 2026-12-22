import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ThemeProvider } from '../../providers/ThemeProvider';
import { ApiError } from '../../api/client';

const mockList = jest.fn();
jest.mock('../../hooks/useVocabularyList', () => ({ useVocabularyList: () => mockList() }));
jest.mock('../../hooks/useVocabularyImport', () => ({
  useVocabularyImport: () => ({ status: 'idle', alreadyImported: false, run: jest.fn() }),
}));

import { ImportUnresolvedList } from './ImportUnresolvedList';
import { Button } from '../../components/ui';

/** A due list the phone lacks and cannot read (platform plan 91, 1.8-186). */
async function render(httpStatus: number) {
  const error = Object.assign(Object.create(ApiError.prototype), { status: httpStatus });
  const refresh = jest.fn(async () => {});
  mockList.mockReturnValue({ status: 'error', data: null, error, refresh });
  let tree!: renderer.ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <ThemeProvider>
        <ImportUnresolvedList listId="c2bc35f4" waiting={1} onImported={jest.fn()} />
      </ThemeProvider>,
    );
  });
  return { tree, refresh };
}

describe('ImportUnresolvedList — the list cannot be read', () => {
  it('never shows the id, and offers nothing for a list that is refused', async () => {
    const { tree } = await render(403);
    expect(JSON.stringify(tree.toJSON())).not.toContain('c2bc35f4');
    expect(tree.root.findAllByType(Button)).toHaveLength(0);
  });

  it('offers to ask again after any other failure', async () => {
    const { tree, refresh } = await render(500);
    expect(JSON.stringify(tree.toJSON())).not.toContain('c2bc35f4');
    await act(async () => {
      tree.root.findByType(Button).props.onPress();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
