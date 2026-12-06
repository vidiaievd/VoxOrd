import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { createMockRecorder } from '../../services/recorder';
import { TakeButton } from './TakeButton';

jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'uk' }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));

async function press(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  const button = tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  await act(async () => {
    await button.props.onPress();
  });
}

describe('TakeButton', () => {
  // Plan 91, 1.8-98: `close` deletes the take files, and the session's upload reads the file after
  // the button handed it over — closing at once left the upload with a missing file.
  it('keeps the take file until the take has been sent', async () => {
    const mic = createMockRecorder();
    let sent!: () => void;
    const onCapture = jest.fn(() => new Promise<void>(resolve => (sent = resolve)));
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<TakeButton sending={false} onCapture={onCapture} createPort={() => mic} />);
    });

    await press(tree, 'soundSession.record.record');
    expect(mic.recording).toBe(true);

    let stopped!: Promise<void>;
    const stop = tree.root.find(
      n => n.props.accessibilityLabel === 'soundSession.record.stop' && typeof n.props.onPress === 'function',
    );
    await act(async () => {
      stopped = stop.props.onPress();
      await Promise.resolve();
    });

    expect(onCapture).toHaveBeenCalledWith(expect.objectContaining({ path: '/cache/take-1.m4a' }));
    expect(mic.calls).not.toContain('close');

    await act(async () => {
      sent();
      await stopped;
    });
    expect(mic.calls).toContain('close');
  });
});
