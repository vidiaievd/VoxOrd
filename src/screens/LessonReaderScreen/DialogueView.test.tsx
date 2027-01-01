import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import type { LessonParagraph } from '../../api/types';
import { useDialoguePlayer } from '../../hooks/useDialoguePlayer';
import { useNarration } from '../../hooks/useNarration';
import { ReaderCaptureContext } from './captureContext';
import { DialogueView } from './DialogueView';
import { NarrationBar } from './NarrationBar';

/* ─────────────────────────────────────────────────────────────────────────
 * The dialogue screen over a stand-in player (platform plan 107, step 2): the lesson's player and
 * a line's own are both `react-native-sound`, told apart by the order they are made in.
 * ────────────────────────────────────────────────────────────────────── */

interface FakeSound {
  calls: string[];
  at: number;
  playing: boolean;
  end: () => void;
}
const mockSounds: FakeSound[] = [];
const mockShow = jest.fn();
let mockRecordingFails = false;

jest.mock('react-native-sound', () => {
  function Sound(this: Record<string, unknown>, _url: string, _base: unknown, onLoad: (e: unknown) => void) {
    const fake: FakeSound = { calls: [], at: 0, playing: false, end: () => undefined };
    mockSounds.push(fake);
    const halt = (name: string) => () => {
      fake.calls.push(name);
      fake.playing = false;
    };
    this.play = (cb: (ok: boolean) => void) => {
      fake.calls.push('play');
      fake.playing = true;
      fake.end = () => cb(true);
    };
    this.pause = halt('pause');
    this.stop = halt('stop');
    this.release = halt('release');
    this.setSpeed = (s: number) => fake.calls.push(`speed ${s}`);
    this.setCurrentTime = (s: number) => {
      fake.calls.push(`seek ${s}`);
      fake.at = s;
    };
    this.getCurrentTime = (cb: (s: number) => void) => cb(fake.at);
    this.getDuration = () => 87;
    Promise.resolve().then(() => onLoad(null));
  }
  (Sound as unknown as { setCategory: () => void }).setCategory = () => undefined;
  return Sound;
});
jest.mock('../../services/mediaCache', () => ({ mediaCache: { download: async () => true } }));
jest.mock('../../api/media', () => ({
  getMediaAsset: async (id: string) => {
    if (mockRecordingFails) throw new Error('offline');
    return { id, mimeType: 'audio/mpeg', url: `file:///media/${id}.mp3` };
  },
}));
jest.mock('../../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../theme/colors').lightColors,
    typography: jest.requireActual('../../theme/typography').typography,
  }),
}));
jest.mock('../../providers/ModalProvider', () => ({
  useModal: () => ({ show: mockShow, config: null }),
}));

const word = (target: string, text: string, vocabularyItemId: string) => ({
  start: target.indexOf(text),
  end: target.indexOf(text) + text.length,
  vocabularyItemId,
});
const TRIST = '**Sara:** Du ser ganske trist ut.';
const PARAGRAPHS: LessonParagraph[] = [
  { target: '[audio:clip]', translation: null, startMs: null, endMs: null, words: [] },
  { target: '*Klokka er åtte.*', translation: null, startMs: null, endMs: null, words: [] },
  { target: '**Sara:** Hei, mamma!', translation: 'Привіт, мамо!', startMs: 200, endMs: 2720, words: [] },
  { target: '**Ingrid:** Hei, Sara.', translation: 'Привіт, Саро.', startMs: 3170, endMs: 7530, words: [] },
  {
    target: TRIST,
    translation: 'Ти маєш сумний вигляд.',
    startMs: 7980,
    endMs: 9070,
    words: [word(TRIST, 'ser', 'se-ut'), word(TRIST, 'ut', 'se-ut')],
  },
  { target: '**Ingrid:** Nei da.', translation: 'Та ні.', startMs: null, endMs: null, words: [] },
];
const SE_UT = {
  id: 'se-ut',
  word: 'se … ut',
  partOfSpeech: null,
  translation: { language: 'uk', text: 'мати вигляд', definition: null },
};
const HEI_MAMMA = 'Hei, mamma!';
const HEI_SARA = 'Hei, Sara.';
const MEDIA = ['clip'];
const TASK: LessonParagraph = { target: 'Послухайте ще раз.', translation: null };
const HIDE = 'lessonReader.hideLineTranslation';
const SHOW = 'lessonReader.showLineTranslation';

function Screen({ paragraphs = PARAGRAPHS }: { paragraphs?: LessonParagraph[] }) {
  const narration = useNarration('clip', 200);
  const player = useDialoguePlayer({ paragraphs, mediaIds: MEDIA, narration });
  return (
    <ReaderCaptureContext.Provider
      value={{ targetLanguage: 'nb', variantId: 'v1', paragraphIndex: null }}
    >
      <NarrationBar narration={player.bar} />
      <DialogueView paragraphs={paragraphs} glossary={[SE_UT]} player={player} fontSize={17} />
    </ReaderCaptureContext.Provider>
  );
}

let r!: ReactTestRenderer.ReactTestRenderer;
/** The pressable with this accessibility label, or undefined. */
const button = (label: string) =>
  r.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
const press = async (label: string) => {
  const target = button(label);
  if (!target) throw new Error(`no button «${label}»`);
  await act(async () => {
    target.props.onPress();
    for (let i = 0; i < 12; i++) await Promise.resolve();
  });
};
const PLAY = 'lessonReader.narration.play';
const PAUSE = 'lessonReader.narration.pause';
const tick = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));
const shows = (text: string) =>
  r.root.findAll(n => n.type === Text && n.props.children === text).length > 0;

describe('DialogueView', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: 0 });
    mockSounds.length = 0;
    mockShow.mockClear();
    mockRecordingFails = false;
    await act(async () => {
      r = ReactTestRenderer.create(<Screen />);
    });
  });
  afterEach(async () => {
    await act(async () => r.unmount());
    jest.useRealTimers();
  });

  it('plays only the line asked for, then stands still', async () => {
    await press(`${PLAY}: ${HEI_SARA}`);
    const line = mockSounds[0]!;
    expect(line.calls).toEqual(['seek 3.17', 'play']);
    expect(button(`${PAUSE}: ${HEI_SARA}`)).toBeDefined();

    // Inside the line it goes on; past its end, before the next line begins, it stops.
    line.at = 7.5;
    await tick(50);
    expect(line.playing).toBe(true);
    line.at = 7.66;
    await tick(50);
    expect(line.playing).toBe(false);
    expect(button(`${PLAY}: ${HEI_SARA}`)).toBeDefined();
    expect(mockSounds).toHaveLength(1);
  });

  it('a second ▷ stops the first line', async () => {
    await press(`${PLAY}: ${HEI_MAMMA}`);
    await press(`${PLAY}: ${HEI_SARA}`);
    expect(mockSounds.map(s => s.playing)).toEqual([false, true]);
    expect(button(`${PLAY}: ${HEI_MAMMA}`)).toBeDefined();
    expect(button(`${PAUSE}: ${HEI_SARA}`)).toBeDefined();
  });

  it('❚❚ stops the line, and ▷ says it again from its start', async () => {
    await press(`${PLAY}: ${HEI_SARA}`);
    await press(`${PAUSE}: ${HEI_SARA}`);
    expect(mockSounds[0]!.playing).toBe(false);
    await press(`${PLAY}: ${HEI_SARA}`);
    expect(mockSounds[1]!.calls).toEqual(['seek 3.17', 'play']);
  });

  it("the lesson's player goes on from the end of the line, and stops a line still sounding", async () => {
    await press(`${PLAY}: ${HEI_SARA}`);
    mockSounds[0]!.at = 7.7;
    await tick(50);
    await press(PLAY);
    expect(mockSounds[1]!.calls).toEqual(['seek 7.53', 'play', 'speed 1']);

    await press(`${PLAY}: ${HEI_MAMMA}`);
    expect(mockSounds[1]!.playing).toBe(false);
    await press(PLAY);
    expect(mockSounds[2]!.playing).toBe(false);
    expect(mockSounds[1]!.playing).toBe(true);
  });

  it('a line asked for while the whole recording loads keeps the recording silent', async () => {
    const whole = button(PLAY)!;
    const line = button(`${PLAY}: ${HEI_SARA}`)!;
    await act(async () => {
      whole.props.onPress();
      line.props.onPress();
      for (let i = 0; i < 12; i++) await Promise.resolve();
    });
    expect(mockSounds.map(s => s.playing)).toEqual([false, true]);
    // Loaded meanwhile, it waits where the line begins.
    expect(mockSounds[0]!.calls).toEqual(['seek 3.17']);
  });

  it('within the whole recording ❚❚ stands at the line sounding, pauses included', async () => {
    await press(PLAY);
    const whole = mockSounds[0]!;
    whole.at = 2.9;
    await tick(200);
    expect(button(`${PAUSE}: ${HEI_MAMMA}`)).toBeDefined();
    whole.at = 3.2;
    await tick(200);
    expect(button(`${PLAY}: ${HEI_MAMMA}`)).toBeDefined();

    await press(`${PAUSE}: ${HEI_SARA}`);
    expect(whole.playing).toBe(false);
    expect(mockSounds).toHaveLength(1);
  });

  it("says a line at the speed of the lesson's player, changed under way too", async () => {
    await press('lessonReader.narration.speed');
    await press(`${PLAY}: ${HEI_MAMMA}`);
    expect(mockSounds[0]!.calls).toEqual(['seek 0.2', 'play', 'speed 1.25']);
    await press('lessonReader.narration.speed');
    expect(mockSounds[0]!.calls.at(-1)).toBe('speed 0.75');
  });

  it('offers the translation of every line at once; an open one stays till its button is pressed', async () => {
    for (const line of [HEI_MAMMA, HEI_SARA, 'Du ser ganske trist ut.', 'Nei da.']) {
      expect(button(`${SHOW}: ${line}`)).toBeDefined();
    }
    expect(shows('Привіт, мамо!')).toBe(false);
    // A line without its time in the recording has no ▷; a remark has neither.
    expect(button(`${PLAY}: Nei da.`)).toBeUndefined();
    expect(button(`${SHOW}: Klokka er åtte.`)).toBeUndefined();

    await press(`${SHOW}: ${HEI_MAMMA}`);
    expect(shows('Привіт, мамо!')).toBe(true);
    await press(`${PLAY}: ${HEI_SARA}`);
    expect(shows('Привіт, мамо!')).toBe(true);
    expect(shows('Привіт, Саро.')).toBe(false);

    await press(`${HIDE}: ${HEI_MAMMA}`);
    expect(shows('Привіт, мамо!')).toBe(false);
  });

  it('parts the task from the dialogue, and offers no word of the task', async () => {
    const dividers = () =>
      r.root.findAll(n => n.type === View && n.props.testID === 'wave-divider').length;
    const words = (text: string) =>
      r.root.findAll(n => n.type === Text && n.props.children === text && n.props.onPress).length;
    // Nothing before the recording: nothing to part.
    expect(dividers()).toBe(0);

    await act(async () => r.update(<Screen paragraphs={[TASK, ...PARAGRAPHS]} />));
    expect(dividers()).toBe(1);
    expect(words('Послухайте')).toBe(0);
    expect(words('Klokka')).toBe(1);
  });

  it('sets a remark in italics even when the author did not', async () => {
    const remark = { ...PARAGRAPHS[1]!, target: 'Ingrid sover.' };
    await act(async () => r.update(<Screen paragraphs={[TASK, PARAGRAPHS[0]!, remark]} />));
    const italic = r.root.findAll(
      n => n.type === Text && StyleSheet.flatten(n.props.style)?.fontStyle === 'italic',
    );
    expect(italic).toHaveLength(1);
  });

  it('opens one card from either piece of a split phrase, and offers any other word', async () => {
    const piece = (text: string) =>
      r.root.findAll(n => n.type === Text && n.props.children === text && n.props.onPress)[0]!;
    for (const text of ['ser', 'ut']) {
      expect(StyleSheet.flatten(piece(text).props.style).textDecorationLine).toBe('underline');
      act(() => piece(text).props.onPress());
      expect(mockShow).toHaveBeenLastCalledWith({
        type: 'glossary',
        entry: SE_UT,
        capture: {
          surfaceForm: 'se … ut',
          source: {
            targetLanguage: 'nb',
            sourceVariantId: 'v1',
            sourceParagraph: 4,
            contextSentence: 'Du ser ganske trist ut.',
          },
        },
      });
    }
    act(() => piece('trist').props.onPress());
    expect(mockShow).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'addWord', surfaceForm: 'trist' }),
    );
  });

  it('says so under the line when the recording cannot be had', async () => {
    mockRecordingFails = true;
    await press(`${PLAY}: ${HEI_SARA}`);
    expect(shows('lessonReader.narration.error')).toBe(true);
    expect(button(`${PLAY}: ${HEI_SARA}`)).toBeDefined();
  });
});
