import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { AUTO_STOP_POLL_MS } from '../../lib/pronunciationTrainer/autoStop';
import { createMockRecorder, type Capture, type MockRecorder } from '../../services/recorder';
import { TakeButton } from './TakeButton';
import { useTakeRecorder } from './useTakeRecorder';

jest.mock('react-native-sound', () => {
  function Sound() {}
  Sound.setCategory = () => undefined;
  return Sound;
});
jest.mock('../../i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'uk' }),
}));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));

let clock = 0;

function Harness({
  onCapture,
  mics,
}: {
  onCapture: (c: Capture) => void | Promise<void>;
  mics: MockRecorder[];
}) {
  const next = React.useRef(0);
  const recorder = useTakeRecorder({
    onCapture,
    createPort: () => mics[Math.min(next.current++, mics.length - 1)]!,
    now: () => clock,
  });
  return <TakeButton sending={false} recorder={recorder} />;
}

async function mount(onCapture: (c: Capture) => void | Promise<void>, mics: MockRecorder[]) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<Harness onCapture={onCapture} mics={mics} />);
  });
  return tree;
}

const button = (tree: ReactTestRenderer.ReactTestRenderer, label: string) =>
  tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');

async function press(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  await act(async () => {
    await button(tree, label).props.onPress();
  });
}

const texts = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root.findAll(n => typeof n.props.children === 'string').map(n => n.props.children as string);

/** The meter's pace, `ms` of it at `level`. */
async function hear(tree: ReactTestRenderer.ReactTestRenderer, mic: MockRecorder, level: number, ms: number) {
  mic.setLevel(level);
  for (let at = 0; at < ms; at += AUTO_STOP_POLL_MS) {
    clock += AUTO_STOP_POLL_MS;
    await act(async () => {
      jest.advanceTimersByTime(AUTO_STOP_POLL_MS);
      await Promise.resolve();
    });
  }
  return tree;
}

beforeEach(() => {
  clock = 0;
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('TakeButton + useTakeRecorder', () => {
  it('says «checking» beside the spinner while the take is heard (1.8-109)', async () => {
    const idle = { recording: false, heard: false, levels: [], mic: null, silent: false, begin: async () => undefined, end: async () => undefined };
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<TakeButton sending recorder={idle} />);
    });
    expect(texts(tree)).toContain('soundSession.record.hearing');
  });

  // Plan 91, 1.8-98: `close` deletes the take files, and the upload reads the file after the hand-over.
  // П-24: the verdict plays the take, so the file stays until the next take begins.
  it('keeps the take file until the next take begins', async () => {
    const first = createMockRecorder();
    const second = createMockRecorder();
    let sent!: () => void;
    const onCapture = jest.fn(() => new Promise<void>(resolve => (sent = resolve)));
    const tree = await mount(onCapture, [first, second]);

    await press(tree, 'soundSession.record.record');
    expect(first.recording).toBe(true);

    let stopped!: Promise<void>;
    await act(async () => {
      stopped = button(tree, 'soundSession.record.stop').props.onPress();
      await Promise.resolve();
    });
    expect(onCapture).toHaveBeenCalledWith(expect.objectContaining({ path: '/cache/take-1.m4a' }));
    await act(async () => {
      sent();
      await stopped;
    });
    expect(first.calls).not.toContain('close');

    await press(tree, 'soundSession.record.record');
    expect(first.calls).toContain('close');
    expect(second.recording).toBe(true);

    await act(async () => tree.unmount());
    expect(second.calls).toContain('close');
  });

  it('says «speak» until voice is heard, then «listening», and stops after the frame by itself', async () => {
    const mic = createMockRecorder();
    const onCapture = jest.fn();
    const tree = await mount(onCapture, [mic]);
    await press(tree, 'soundSession.record.record');

    await hear(tree, mic, 0.05, 400);
    expect(texts(tree)).toContain('soundSession.record.speak');

    await hear(tree, mic, 0.8, 1_500);
    expect(texts(tree)).toContain('soundSession.record.listening');
    expect(onCapture).not.toHaveBeenCalled();

    await hear(tree, mic, 0.05, 2_000);
    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(tree.root.findAll(n => n.props.testID === 'take-listening')).toHaveLength(0);
  });

  it('throws a take with no voice away unsent', async () => {
    const mic = createMockRecorder();
    const onCapture = jest.fn();
    const tree = await mount(onCapture, [mic]);
    await press(tree, 'soundSession.record.record');

    await hear(tree, mic, 0.05, 7_500);
    expect(onCapture).not.toHaveBeenCalled();
    expect(mic.calls).toEqual(expect.arrayContaining(['cancel', 'close']));
    expect(texts(tree)).toContain('soundSession.record.nothingHeard');
  });
});
