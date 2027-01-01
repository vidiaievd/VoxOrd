// The default instance wires native storage, the network and the importer; the tests build their own.
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getItem: async () => null, setItem: async () => undefined }),
}));
jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn() }));
jest.mock('../repositories/VocabularyImportRepository', () => ({ vocabularyImportRepository: {} }));
jest.mock('./mediaCache', () => ({ mediaCache: {} }));
jest.mock('./wordAudio', () => ({ wordAudio: {} }));
jest.mock('./wordPlayer', () => ({ prefetchWordSounds: jest.fn() }));

const mockApi = {
  courseHome: jest.fn(),
  unitContents: jest.fn(),
  lesson: jest.fn(),
  grammar: jest.fn(),
  vocab: jest.fn(),
  exercise: jest.fn(),
  answers: jest.fn(),
};
jest.mock('../api/courseHome', () => ({ getCourseHome: (id: string) => mockApi.courseHome(id) }));
jest.mock('../api/unitContents', () => ({ getUnitContents: (id: string) => mockApi.unitContents(id) }));
jest.mock('../api/lessons', () => ({
  getLessonReaderContent: (id: string) => mockApi.lesson(id),
  getLessonGrammarExamples: async () => [],
  getLessonExerciseIds: async () => [],
}));
jest.mock('../api/grammarRules', () => ({
  getGrammarRuleExplanation: (id: string) => mockApi.grammar(id),
}));
jest.mock('../api/vocabulary', () => ({
  getVocabularyListReader: (id: string) => mockApi.vocab(id),
  getVocabularyList: jest.fn(),
}));
jest.mock('../api/exercises', () => ({
  getExerciseDisplay: (id: string) => mockApi.exercise(id),
  getExerciseAnswers: (id: string) => mockApi.answers(id),
}));

import { ApiError } from '../api/client';
import type { UnitSummary } from '../api/types';
import { exerciseKeyCacheKey } from '../offline/engine/grading';
import { ALL_UNITS } from '../store/settingsStore';
import {
  CourseDownloader,
  createPacer,
  DOWNLOAD_INTERVAL_MS,
  retryThrottled,
  unitWindow,
  type CourseDownloadDeps,
  type CourseRun,
  MIN_FREE_BYTES,
  OPENED_SETS_KEPT,
  REVIEW_SETS_KEPT,
  type OpenedSet,
} from './courseDownload';

const offline = () => new ApiError({ message: 'offline', status: null, code: 'NETWORK_ERROR' });
const item = (contentType: string, contentId: string) => ({ id: `i-${contentId}`, contentType, contentId });
const unit = (id: string, status: UnitSummary['status']): UnitSummary => ({
  id,
  position: 0,
  title: id,
  status,
  completedLessons: 0,
  totalLessons: 1,
});

const NARRATION = '11111111-1111-4111-8111-111111111111';
const CLIP = '22222222-2222-4222-8222-222222222222';
const LATER = '33333333-3333-4333-8333-333333333333';

function makeDeps(overrides: Partial<CourseDownloadDeps> = {}) {
  const stored = new Map<string, unknown>();
  const runs = new Map<string, CourseRun>();
  const imported: string[] = [];
  const downloaded: string[] = [];
  const retained: Set<string>[] = [];
  const cleared: number[] = [];
  let now = 1_000_000;
  let pinned: string[] = [];
  let unitItems: Record<string, string[]> = {};
  let opened: OpenedSet[] = [];
  let reviewSets: OpenedSet[] = [];
  const deps: CourseDownloadDeps = {
    getUserId: () => 'user-1',
    getUiLanguage: () => 'ru',
    getTranslationLanguage: () => 'ru',
    getUnitsAhead: () => 1,
    mediaAllowed: async () => true,
    freeBytes: async () => 10 * 1024 * 1024 * 1024,
    getMyCourses: async () => [{ container: { id: 'course-1' } } as never],
    getContainer: jest.fn(async () => ({ difficultyLevel: 'A2', targetLanguage: 'nb' }) as never),
    store: async (key, value) => {
      stored.set(key, value);
    },
    importList: async listId => {
      imported.push(listId);
    },
    getPinned: async () => [...pinned],
    setPinned: async (_user, ids) => {
      pinned = ids;
    },
    getUnitItems: async () => ({ ...unitItems }),
    setUnitItems: async (_user, units) => {
      unitItems = units;
    },
    media: {
      sizeOf: async ids => [...ids].length * 1000,
      download: async id => {
        downloaded.push(id);
        return true;
      },
      retainOnly: async ids => {
        retained.push(ids);
      },
      clear: async () => {
        cleared.push(now);
      },
    },
    getRun: async key => runs.get(key) ?? null,
    setRun: async (key, run) => {
      runs.set(key, run);
    },
    getOpened: async () => opened.map(set => ({ ...set })),
    setOpened: async (_user, sets) => {
      opened = sets;
    },
    getReviewSets: async () => reviewSets.map(set => ({ ...set })),
    setReviewSets: async (_user, sets) => {
      reviewSets = sets;
    },
    reviewMedia: () => true,
    now: () => now,
    ...overrides,
  };
  return {
    deps,
    stored,
    runs,
    imported,
    downloaded,
    retained,
    cleared,
    opened: () => opened,
    reviewSets: () => reviewSets,
    advance: (ms: number) => (now += ms),
  };
}

beforeEach(() => {
  Object.values(mockApi).forEach(fn => fn.mockReset());
  // unit-0 is done; the learner is on unit-1; unit-2 is next; unit-3 is beyond one ahead.
  mockApi.courseHome.mockResolvedValue({
    units: [unit('unit-0', 'done'), unit('unit-1', 'active'), unit('unit-2', 'locked'), unit('unit-3', 'locked')],
  });
  mockApi.unitContents.mockImplementation(async (unitId: string) => {
    if (unitId === 'unit-1') {
      return {
        sections: [{ id: 's', title: 'T', items: [item('lesson', 'les-1'), item('exercise', 'ex-1')] }],
        ungroupedItems: [item('grammar_rule', 'gr-1'), item('vocabulary_list', 'vl-1')],
      };
    }
    if (unitId === 'unit-3') return { sections: [], ungroupedItems: [item('lesson', 'les-3')] };
    return { sections: [], ungroupedItems: [item('exercise', 'ex-2')] };
  });
  mockApi.lesson.mockImplementation(async (id: string) => ({
    blocks: [],
    mediaIds: id === 'les-3' ? [LATER] : [NARRATION],
  }));
  mockApi.grammar.mockResolvedValue({ rule: 'gr' });
  mockApi.vocab.mockResolvedValue({ items: [] });
  mockApi.exercise.mockResolvedValue({ id: 'ex', content: { audio: { assetId: CLIP } } });
});

describe('unitWindow', () => {
  const units = [unit('a', 'done'), unit('b', 'active'), unit('c', 'locked'), unit('d', 'locked')];

  it('keeps the unit the learner is on and the number ahead', () => {
    expect(unitWindow(units, 0).map(u => u.id)).toEqual(['b']);
    expect(unitWindow(units, 2).map(u => u.id)).toEqual(['b', 'c', 'd']);
    expect(unitWindow(units, ALL_UNITS).map(u => u.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('starts at the first unit not done, whatever open gating marks active', () => {
    const open = [unit('a', 'done'), unit('b', 'active'), unit('c', 'active')];
    expect(unitWindow(open, 0).map(u => u.id)).toEqual(['b']);
  });

  it('keeps the last unit of a finished course', () => {
    expect(unitWindow([unit('a', 'done'), unit('b', 'done')], 1).map(u => u.id)).toEqual(['b']);
  });
});

describe('CourseDownloader', () => {
  it('stores the screens of the current unit and the next, not of the units around them', async () => {
    const { deps, stored } = makeDeps();

    await new CourseDownloader(deps).run();

    expect([...stored.keys()].sort()).toEqual(
      [
        'courses:user-1',
        'course-home:course-1',
        'unit-contents:unit-1',
        'unit-contents:unit-2',
        'lesson-exercises:les-1',
        'lesson-grammar:les-1:ru',
        'lesson-reader:les-1:course-1:ru',
        'grammar-rule-reader:gr-1:course-1:ru',
        'vocab-reader:vl-1:ru',
        'exercise-display:ex-1:ru',
        'exercise-display:ex-2:ru',
      ].sort(),
    );
    expect(stored.get('lesson-reader:les-1:course-1:ru')).toEqual({
      blocks: [],
      mediaIds: [NARRATION],
      targetLanguage: 'nb',
    });
  });

  it('downloads the media of the window and lets go of everything else', async () => {
    const { deps, downloaded, retained } = makeDeps();

    await new CourseDownloader(deps).run();

    expect(downloaded.sort()).toEqual([NARRATION, CLIP].sort());
    expect([...retained[0]].sort()).toEqual([NARRATION, CLIP].sort());
  });

  it('leaves media for Wi-Fi, and walks again once they may be fetched', async () => {
    let wifi = false;
    const { deps, downloaded } = makeDeps({ mediaAllowed: async () => wifi });
    const downloader = new CourseDownloader(deps);

    await downloader.run();
    expect(downloaded).toEqual([]);

    wifi = true;
    await downloader.run();
    expect(downloaded.sort()).toEqual([NARRATION, CLIP].sort());
  });

  it('leaves media when the phone is nearly full, says so, and fetches them once there is room (offline plan, B7.2)', async () => {
    let free = MIN_FREE_BYTES - 1;
    const { deps, downloaded, stored } = makeDeps({ freeBytes: async () => free });
    const downloader = new CourseDownloader(deps);

    await downloader.run();
    expect(downloaded).toEqual([]);
    expect(downloader.getStatus().lowStorage).toBe(true);
    // The text of the units is downloaded all the same: it is small, and it is the course.
    expect(stored.has('lesson-reader:les-1:course-1:ru')).toBe(true);

    free = MIN_FREE_BYTES;
    await downloader.run();
    expect(downloaded.sort()).toEqual([NARRATION, CLIP].sort());
    expect(downloader.getStatus().lowStorage).toBe(false);
  });

  it('fetches media when the free space cannot be read', async () => {
    const { deps, downloaded } = makeDeps({ freeBytes: async () => null });

    await new CourseDownloader(deps).run();

    expect(downloaded.sort()).toEqual([NARRATION, CLIP].sort());
  });

  it('walks a course again when the learner moved on, without waiting out the interval', async () => {
    const { deps, stored } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.run();

    mockApi.courseHome.mockResolvedValue({
      units: [unit('unit-0', 'done'), unit('unit-1', 'done'), unit('unit-2', 'active'), unit('unit-3', 'locked')],
    });
    await downloader.run();

    expect(stored.has('lesson-reader:les-3:course-1:ru')).toBe(true);
  });

  it('skips a course walked recently with the same window, unless forced, and keeps its media', async () => {
    const { deps, advance, retained } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.run();
    mockApi.unitContents.mockClear();

    advance(DOWNLOAD_INTERVAL_MS - 1);
    await downloader.run();
    expect(mockApi.unitContents).not.toHaveBeenCalled();
    // A skipped course still names its media, or the cache would drop them.
    expect([...retained[1]].sort()).toEqual([NARRATION, CLIP].sort());

    await downloader.run(true);
    expect(mockApi.unitContents).toHaveBeenCalled();
  });

  it('fetches the sounds of the course words, but not when media are not allowed', async () => {
    const wordSounds = jest.fn(async () => undefined);
    await new CourseDownloader(makeDeps({ wordSounds }).deps).run();
    expect(wordSounds).toHaveBeenCalledWith('vl-1');

    wordSounds.mockClear();
    await new CourseDownloader(
      makeDeps({ wordSounds, mediaAllowed: async () => false }).deps,
    ).run();
    expect(wordSounds).not.toHaveBeenCalled();
  });

  it('puts the course vocabulary lists into the decks', async () => {
    const { deps, imported } = makeDeps();
    await new CourseDownloader(deps).run();
    expect(imported).toEqual(['vl-1']);
  });

  it('asks for the course container once, not once per lesson', async () => {
    const { deps } = makeDeps();
    await new CourseDownloader(deps).run();
    expect(deps.getContainer).toHaveBeenCalledTimes(1);
  });

  it('goes on past an item the server refuses and counts it', async () => {
    mockApi.lesson.mockRejectedValue(new ApiError({ message: 'locked', status: 403 }));
    const { deps, stored } = makeDeps();
    const downloader = new CourseDownloader(deps);

    await downloader.run();

    expect(stored.has('exercise-display:ex-2:ru')).toBe(true);
    expect(downloader.getStatus()).toMatchObject({ running: false, lastFailed: 1 });
  });

  it('stops when the connection drops, keeps what it fetched, and prunes nothing', async () => {
    mockApi.unitContents.mockImplementation(async (unitId: string) => {
      if (unitId === 'unit-2') throw offline();
      return { sections: [], ungroupedItems: [item('exercise', 'ex-1')] };
    });
    const { deps, stored, runs, retained } = makeDeps();
    const downloader = new CourseDownloader(deps);

    await downloader.run();

    expect(stored.has('exercise-display:ex-1:ru')).toBe(true);
    expect(runs.size).toBe(0);
    expect(retained).toEqual([]);
    expect(downloader.getStatus()).toMatchObject({ running: false, lastFinishedAt: null });
  });

  it('knows which courses a walk reached, and a course enrolled since as not reached', async () => {
    let courses = [{ container: { id: 'course-1' } }];
    const { deps } = makeDeps({ getMyCourses: async () => courses as never });
    const downloader = new CourseDownloader(deps);
    expect(downloader.courseWalked('course-1')).toBeNull();

    await downloader.run();
    expect(downloader.courseWalked('course-1')).toBe(true);
    // Enrolled on the web or by the school while the app stayed open.
    courses = [...courses, { container: { id: 'course-2' } }];
    expect(downloader.courseWalked('course-2')).toBe(false);

    await downloader.run(false, 'course-2');
    expect(downloader.courseWalked('course-2')).toBe(true);

    const later = new CourseDownloader(deps);
    await later.loadStatus();
    expect(later.courseWalked('course-1')).toBe(true);
    expect(later.courseWalked('course-2')).toBe(true);
  });

  it('does not count a course whose home could not be read as reached', async () => {
    const { deps } = makeDeps();
    mockApi.courseHome.mockRejectedValue(Object.assign(new Error('gone'), { status: 404 }));
    const downloader = new CourseDownloader(deps);
    await downloader.run();
    expect(downloader.courseWalked('course-1')).toBe(false);
  });

  it('remembers when it last finished, for the next start of the app', async () => {
    const { deps, runs } = makeDeps();
    await new CourseDownloader(deps).run();

    const later = new CourseDownloader(deps);
    await later.loadStatus();

    expect(later.getStatus().lastFinishedAt).toBe(runs.get('user-1:finished')?.at);
  });

  // Live check s24: an exercise added to a unit after its walk, and the app restarted since —
  // the unit's account is gone from memory; what the unit held at the walk stays on the phone.
  it('remembers the materials of each walked unit across a restart', async () => {
    const { deps } = makeDeps();
    await new CourseDownloader(deps).run();

    const later = new CourseDownloader(deps);
    expect(later.walkedItems('unit-1')).toBeUndefined();
    await later.loadStatus();

    expect(later.walkedItems('unit-1')).toEqual(['i-les-1', 'i-ex-1', 'i-gr-1', 'i-vl-1']);
    expect(later.walkedItems('unit-2')).toEqual(['i-ex-2']);
    expect(later.walkedItems('unit-3')).toBeUndefined();
  });

  it('fetches an exercise added after a fresh walk only when forced', async () => {
    const { deps, stored } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.run();
    mockApi.unitContents.mockImplementation(async () => ({
      sections: [],
      ungroupedItems: [item('exercise', 'ex-2'), item('exercise', 'ex-new')],
    }));

    // The walk is fresh and the window the same: an ordinary run skips the course.
    await downloader.run(false, 'course-1');
    expect(stored.has('exercise-display:ex-new:ru')).toBe(false);

    await downloader.run(true, 'course-1');
    expect(stored.has('exercise-display:ex-new:ru')).toBe(true);
    expect(downloader.walkedItems('unit-2')).toEqual(['i-ex-2', 'i-ex-new']);
  });

  it('does not hand one learner the units another walked', async () => {
    let user = 'user-1';
    const { deps } = makeDeps({ getUserId: () => user });
    const downloader = new CourseDownloader(deps);
    await downloader.run();
    expect(downloader.walkedItems('unit-1')).toBeDefined();
    user = 'user-2';
    expect(downloader.walkedItems('unit-1')).toBeUndefined();
  });

  it('does nothing without a session', async () => {
    const { deps, stored } = makeDeps({ getUserId: () => null });
    await new CourseDownloader(deps).run();
    expect(stored.size).toBe(0);
  });

  describe('progress and whole-course download', () => {
    it('accounts for each item of a unit and the size of its media', async () => {
      const { deps } = makeDeps();
      const downloader = new CourseDownloader(deps);
      const seen: string[] = [];
      downloader.subscribe(() => {
        const p = downloader.getUnitProgress('unit-1');
        if (p) seen.push(Object.values(p.items).join(','));
      });

      await downloader.run();

      expect(downloader.getUnitProgress('unit-1')).toEqual({
        complete: true,
        items: { 'i-les-1': 'done', 'i-ex-1': 'done', 'i-gr-1': 'done', 'i-vl-1': 'done' },
        sizeBytes: expect.any(Number),
      });
      expect(seen.some(line => line.includes('downloading'))).toBe(true);
      expect(seen.some(line => line.includes('queued'))).toBe(true);
    });

    it('marks an item the server refuses as failed', async () => {
      mockApi.grammar.mockRejectedValue(new ApiError({ message: 'no', status: 403, code: 'FORBIDDEN' }));
      const { deps } = makeDeps();
      const downloader = new CourseDownloader(deps);

      await downloader.run();

      expect(downloader.getUnitProgress('unit-1')?.items['i-gr-1']).toBe('failed');
    });

    it('closes the units of a walk the connection ended, leaving no spinner', async () => {
      mockApi.unitContents.mockImplementation(async (unitId: string) => {
        if (unitId === 'unit-2') throw offline();
        return { sections: [], ungroupedItems: [item('exercise', 'ex-1')] };
      });
      const { deps } = makeDeps();
      const downloader = new CourseDownloader(deps);

      await downloader.run();

      expect(downloader.getUnitProgress('unit-2')?.complete).toBe(true);
      expect(downloader.getUnitProgress('unit-1')?.complete).toBe(true);
    });

    it('walks every unit of a course downloaded whole, and every later walk does too', async () => {
      const { deps, stored, retained } = makeDeps();
      const downloader = new CourseDownloader(deps);

      await downloader.downloadCourse('course-1');

      expect(downloader.isPinned('course-1')).toBe(true);
      expect(stored.has('unit-contents:unit-3')).toBe(true);
      expect(retained).toEqual([]);

      const restarted = new CourseDownloader(deps);
      await restarted.loadStatus();
      expect(restarted.isPinned('course-1')).toBe(true);
      await restarted.run(true);
      expect([...retained[0]]).toContain(LATER);
    });

    it('forgets the learner whose data left the phone (platform plan 91, 1.8-167)', async () => {
      const { deps } = makeDeps();
      const downloader = new CourseDownloader(deps);
      await downloader.downloadCourse('course-1');
      await downloader.run(true);
      expect(downloader.getStatus().lastFinishedAt).not.toBeNull();
      expect(downloader.courseWalked('course-1')).toBe(true);
      const listener = jest.fn();
      downloader.subscribe(listener);

      downloader.forget();

      expect(downloader.isPinned('course-1')).toBe(false);
      expect(downloader.getStatus().lastFinishedAt).toBeNull();
      expect(downloader.getUnitProgress('unit-1')).toBeUndefined();
      expect(downloader.courseWalked('course-1')).toBeNull();
      expect(downloader.walkedItems('unit-1')).toBeUndefined();
      expect(listener).toHaveBeenCalled();
    });

    it('walks only the named course and prunes nothing', async () => {
      const { deps, stored, retained } = makeDeps({
        getMyCourses: async () => [{ container: { id: 'course-1' } }, { container: { id: 'course-2' } }] as never[],
      });

      await new CourseDownloader(deps).run(true, 'course-2');

      expect(stored.has('course-home:course-1')).toBe(false);
      expect(stored.has('course-home:course-2')).toBe(true);
      expect(retained).toEqual([]);
    });

    it('lets a released course go back to the window', async () => {
      const { deps, retained } = makeDeps();
      const downloader = new CourseDownloader(deps);
      await downloader.downloadCourse('course-1');

      await downloader.releaseCourse('course-1');

      expect(downloader.isPinned('course-1')).toBe(false);
      expect([...retained[0]]).not.toContain(LATER);
    });
  });
});

describe('CourseDownloader.keepOpened (offline plan, B3.7)', () => {
  const clipOf = (id: string) => `c0000000-0000-4000-8000-${id.replace(/\D/g, '').padStart(12, '0')}`;

  beforeEach(() => {
    // `short_answer` is graded on the phone offline, so its key goes along.
    mockApi.exercise.mockImplementation(async (id: string) => ({
      id,
      templateCode: 'short_answer',
      content: { audio: { assetId: clipOf(id) } },
    }));
    mockApi.answers.mockImplementation(async (id: string) => ({
      templateCode: 'short_answer',
      content: {},
      expectedAnswers: { [id]: 'svar' },
      answerCheckSettings: {},
      instructions: null,
    }));
  });

  it('stores the screens and keys of a set beyond every window, for offline grading', async () => {
    const { deps, stored, downloaded, opened } = makeDeps();
    await new CourseDownloader(deps).keepOpened(['ex-7', 'ex-8']);

    expect(stored.has('exercise-display:ex-7:ru')).toBe(true);
    expect(stored.has('exercise-display:ex-8:ru')).toBe(true);
    // The second exercise of the set can be checked offline: its key is where the grader reads.
    expect(stored.get(exerciseKeyCacheKey('ex-8'))).toMatchObject({ expectedAnswers: { 'ex-8': 'svar' } });
    expect(downloaded.sort()).toEqual([clipOf('ex-7'), clipOf('ex-8')].sort());
    expect(opened()).toEqual([
      expect.objectContaining({ exerciseIds: ['ex-7', 'ex-8'], uiLanguage: 'ru', mediaDone: true }),
    ]);
  });

  it('leaves media for Wi-Fi but keeps the texts and remembers the set', async () => {
    const { deps, stored, downloaded, opened } = makeDeps({ mediaAllowed: async () => false });
    await new CourseDownloader(deps).keepOpened(['ex-7']);

    expect(stored.has('exercise-display:ex-7:ru')).toBe(true);
    expect(downloaded).toEqual([]);
    expect(opened()[0]).toMatchObject({ mediaIds: [clipOf('ex-7')], mediaDone: false });
  });

  it('leaves media when the phone is nearly full', async () => {
    const { deps, downloaded, opened } = makeDeps({ freeBytes: async () => MIN_FREE_BYTES - 1 });
    await new CourseDownloader(deps).keepOpened(['ex-7']);

    expect(downloaded).toEqual([]);
    expect(opened()[0].mediaDone).toBe(false);
  });

  it('holds the last sets through a walk, and the fourth pushes out the first', async () => {
    const { deps, retained, opened } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.keepOpened(['ex-71']);
    await downloader.keepOpened(['ex-72']);
    await downloader.keepOpened(['ex-73']);
    await downloader.run();
    expect(retained[0].has(clipOf('ex-71'))).toBe(true);
    expect(retained[0].has(clipOf('ex-73'))).toBe(true);

    await downloader.keepOpened(['ex-74']);
    expect(opened().map(s => s.exerciseIds[0])).toEqual(['ex-74', 'ex-73', 'ex-72']);
    expect(OPENED_SETS_KEPT).toBe(3);
    await downloader.run(true);
    const last = retained[retained.length - 1];
    expect(last.has(clipOf('ex-71'))).toBe(false);
    expect(last.has(clipOf('ex-72'))).toBe(true);
    expect(last.has(clipOf('ex-74'))).toBe(true);
    // The course window is kept as before.
    expect(last.has(NARRATION)).toBe(true);
    expect(last.has(clipOf('ex-1'))).toBe(true);
  });

  it('only moves a set opened again soon to the front, without asking the server', async () => {
    const { deps, opened } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.keepOpened(['ex-7']);
    await downloader.keepOpened(['ex-8']);
    mockApi.exercise.mockClear();
    await downloader.keepOpened(['ex-7']);

    expect(mockApi.exercise).not.toHaveBeenCalled();
    expect(opened().map(s => s.exerciseIds[0])).toEqual(['ex-7', 'ex-8']);
  });

  it('fetches a set again after the interval', async () => {
    const { deps, advance } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.keepOpened(['ex-7']);
    advance(DOWNLOAD_INTERVAL_MS + 1);
    mockApi.exercise.mockClear();
    await downloader.keepOpened(['ex-7']);

    expect(mockApi.exercise).toHaveBeenCalledWith('ex-7');
  });

  it('does nothing offline and does not throw', async () => {
    mockApi.exercise.mockRejectedValue(offline());
    const { deps, opened, downloaded } = makeDeps();
    await expect(new CourseDownloader(deps).keepOpened(['ex-7'])).resolves.toBeUndefined();

    expect(opened()).toEqual([]);
    expect(downloaded).toEqual([]);
  });

  it('keeps two sets opened one after another', async () => {
    const { deps, opened } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await Promise.all([downloader.keepOpened(['ex-7']), downloader.keepOpened(['ex-8'])]);

    expect(opened().map(s => s.exerciseIds[0])).toEqual(['ex-8', 'ex-7']);
  });

  it('does nothing without a session or for an empty set', async () => {
    const { deps, opened } = makeDeps({ getUserId: () => null });
    await new CourseDownloader(deps).keepOpened(['ex-7']);
    await new CourseDownloader(makeDeps().deps).keepOpened([]);

    expect(mockApi.exercise).not.toHaveBeenCalled();
    expect(opened()).toEqual([]);
  });
});

describe('CourseDownloader.keepReviewSet (platform plan 91, 1.8-169)', () => {
  const clipOf = (id: string) => `d0000000-0000-4000-8000-${id.replace(/\D/g, '').padStart(12, '0')}`;

  beforeEach(() => {
    mockApi.exercise.mockImplementation(async (id: string) => ({
      id,
      templateCode: 'short_answer',
      content: { audio: { assetId: clipOf(id) } },
    }));
    mockApi.answers.mockImplementation(async (id: string) => ({
      templateCode: 'short_answer',
      content: {},
      expectedAnswers: { [id]: 'svar' },
      answerCheckSettings: {},
      instructions: null,
    }));
  });

  it('keeps the texts, keys and media of a rule\'s set in its own list, not in «opened recently»', async () => {
    const { deps, stored, downloaded, opened, reviewSets } = makeDeps();
    await new CourseDownloader(deps).keepReviewSet(['ex-5', 'ex-6']);

    expect(stored.has('exercise-display:ex-5:ru')).toBe(true);
    expect(stored.get(exerciseKeyCacheKey('ex-6'))).toMatchObject({ expectedAnswers: { 'ex-6': 'svar' } });
    expect(downloaded.sort()).toEqual([clipOf('ex-5'), clipOf('ex-6')].sort());
    expect(opened()).toEqual([]);
    expect(reviewSets()).toEqual([expect.objectContaining({ exerciseIds: ['ex-5', 'ex-6'], mediaDone: true })]);
  });

  it('leaves media for Wi-Fi and on a nearly full phone, as the units do', async () => {
    const wifi = makeDeps({ mediaAllowed: async () => false });
    await new CourseDownloader(wifi.deps).keepReviewSet(['ex-5']);
    expect(wifi.downloaded).toEqual([]);
    expect(wifi.reviewSets()[0]).toMatchObject({ mediaIds: [clipOf('ex-5')], mediaDone: false });

    const full = makeDeps({ freeBytes: async () => MIN_FREE_BYTES - 1 });
    await new CourseDownloader(full.deps).keepReviewSet(['ex-5']);
    expect(full.downloaded).toEqual([]);
  });

  it('a walk keeps the sets\' media beside the windows; the fourth set pushes out the first', async () => {
    const { deps, retained, reviewSets } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.keepReviewSet(['ex-51']);
    await downloader.keepReviewSet(['ex-52']);
    await downloader.keepReviewSet(['ex-53']);
    await downloader.keepReviewSet(['ex-54']);
    expect(REVIEW_SETS_KEPT).toBe(3);
    expect(reviewSets().map(s => s.exerciseIds[0])).toEqual(['ex-54', 'ex-53', 'ex-52']);
    await downloader.run(true);
    const last = retained[retained.length - 1];
    expect(last.has(clipOf('ex-51'))).toBe(false);
    expect(last.has(clipOf('ex-52'))).toBe(true);
    expect(last.has(clipOf('ex-54'))).toBe(true);
    expect(last.has(NARRATION)).toBe(true);
  });

  it('with «Media for rule review» off, downloads none and a walk lets them go', async () => {
    let on = true;
    const { deps, downloaded, retained } = makeDeps({ reviewMedia: () => on });
    const downloader = new CourseDownloader(deps);
    await downloader.keepReviewSet(['ex-5']);
    expect(downloaded).toEqual([clipOf('ex-5')]);

    on = false;
    downloaded.length = 0;
    await downloader.keepReviewSet(['ex-6']);
    expect(downloaded).toEqual([]);
    await downloader.run(true);
    const last = retained[retained.length - 1];
    expect(last.has(clipOf('ex-5'))).toBe(false);
    expect(last.has(clipOf('ex-6'))).toBe(false);
  });

  it('switched back on, a set kept without media fetches them the next time', async () => {
    let on = false;
    const { deps, downloaded } = makeDeps({ reviewMedia: () => on });
    const downloader = new CourseDownloader(deps);
    await downloader.keepReviewSet(['ex-5']);
    expect(downloaded).toEqual([]);
    on = true;
    await downloader.keepReviewSet(['ex-5']);
    expect(downloaded).toEqual([clipOf('ex-5')]);
  });

  it('does nothing offline and does not throw', async () => {
    mockApi.exercise.mockRejectedValue(offline());
    const { deps, reviewSets, downloaded } = makeDeps();
    await expect(new CourseDownloader(deps).keepReviewSet(['ex-5'])).resolves.toBeUndefined();
    expect(reviewSets()).toEqual([]);
    expect(downloaded).toEqual([]);
  });
});

describe('CourseDownloader.clearMedia (platform plan 91, 1.8-171)', () => {
  it('a walk soon after «Clear media» fetches the media again instead of waiting out the interval', async () => {
    const { deps, downloaded, cleared, advance } = makeDeps();
    const downloader = new CourseDownloader(deps);
    await downloader.run();
    expect(downloaded).toContain(NARRATION);

    // Fresh: an ordinary walk fetches nothing.
    advance(60_000);
    downloaded.length = 0;
    await downloader.run();
    expect(downloaded).toEqual([]);

    advance(60_000);
    await downloader.clearMedia();
    expect(cleared).toHaveLength(1);
    advance(60_000);
    await downloader.run();
    expect(downloaded).toContain(NARRATION);

    // Once fetched again, fresh as before.
    advance(60_000);
    downloaded.length = 0;
    await downloader.run();
    expect(downloaded).toEqual([]);
  });

  it('kept sets fetch their media again too, and the mark survives a restart', async () => {
    mockApi.exercise.mockImplementation(async (id: string) => ({
      id,
      templateCode: 'short_answer',
      content: { audio: { assetId: CLIP } },
    }));
    mockApi.answers.mockResolvedValue({
      templateCode: 'short_answer',
      content: {},
      expectedAnswers: {},
      answerCheckSettings: {},
      instructions: null,
    });
    const { deps, downloaded, advance } = makeDeps();
    const first = new CourseDownloader(deps);
    await first.keepOpened(['ex-7']);
    await first.keepReviewSet(['ex-5']);
    advance(60_000);
    await first.clearMedia();
    advance(60_000);
    downloaded.length = 0;

    // A new downloader (the app restarted) reads when the media were cleared.
    const again = new CourseDownloader(deps);
    await again.keepOpened(['ex-7']);
    await again.keepReviewSet(['ex-5']);
    expect(downloaded.filter(id => id === CLIP)).toHaveLength(2);
  });

  it('without media allowed, a cleared set is not fetched again for its texts', async () => {
    const { deps, advance } = makeDeps({ mediaAllowed: async () => false });
    const downloader = new CourseDownloader(deps);
    await downloader.keepOpened(['ex-7']);
    await downloader.clearMedia();
    advance(60_000);
    mockApi.exercise.mockClear();
    await downloader.keepOpened(['ex-7']);
    expect(mockApi.exercise).not.toHaveBeenCalled();
  });
});

describe('retryThrottled', () => {
  const status = (s: number) => new ApiError({ message: 'x', status: s });

  it('asks again after a 503 and returns the answer', async () => {
    const fn = jest.fn().mockRejectedValueOnce(status(503)).mockResolvedValueOnce('ok');
    const waits: number[] = [];
    await expect(retryThrottled(fn, async ms => void waits.push(ms))).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([500]);
  });

  it('does not retry a refusal', async () => {
    const fn = jest.fn().mockRejectedValue(status(403));
    await expect(retryThrottled(fn, async () => undefined)).rejects.toBeInstanceOf(ApiError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('gives up after the retries are spent', async () => {
    const fn = jest.fn().mockRejectedValue(status(429));
    await expect(retryThrottled(fn, async () => undefined)).rejects.toBeInstanceOf(ApiError);
    expect(fn).toHaveBeenCalledTimes(6);
  });
});

describe('walk pace (1.8-90)', () => {
  it('spaces request starts by the interval, in the order asked', async () => {
    let clock = 0;
    const waits: number[] = [];
    const pace = createPacer(200, () => clock, async ms => void waits.push(ms));

    await Promise.all([pace(), pace(), pace()]);
    expect(waits).toEqual([200, 400]);
    clock += 1_000;
    await pace();
    expect(waits).toEqual([200, 400]);
  });

  it('every request of a walk waits for the pace, media included', async () => {
    const pace = jest.fn(async () => undefined);
    const { deps, stored, downloaded } = makeDeps({ pace });

    await new CourseDownloader(deps).run();

    // Every stored screen but the course list (read before the walk) and every clip was paced.
    expect(pace).toHaveBeenCalledTimes(stored.size - 1 + downloaded.length);
  });

  it('an automatic walk waits for the first screen; one the learner asked for does not', async () => {
    let release!: () => void;
    const settle = jest.fn(() => new Promise<void>(r => (release = r)));
    const { deps, stored } = makeDeps({ settle });

    const forced = new CourseDownloader(deps);
    await forced.run(true, 'course-1');
    expect(settle).not.toHaveBeenCalled();
    expect(stored.size).toBeGreaterThan(0);

    const fresh = makeDeps({ settle });
    const auto = new CourseDownloader(fresh.deps).run();
    await new Promise<void>(r => setTimeout(r, 0));
    expect(settle).toHaveBeenCalledTimes(1);
    expect(fresh.stored.size).toBe(0);
    release();
    await auto;
    expect(fresh.stored.size).toBeGreaterThan(0);
  });
});
