import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import ReactNativeBlobUtil from 'react-native-blob-util';
import type { TimedSound, TrainerReference, TrainerWords } from '../api/pronunciationTrainer';
import type { MediaFiles } from './mediaCache';

/* ─────────────────────────────────────────────────────────────────────────
 * The pronunciation trainer's references kept on the phone (platform plan 95, VoxOrd step 10).
 *
 * The server makes a word's reference once for everyone; the phone keeps what it was given, so
 * «Listen» works without the network after the first time and a second visit costs no request.
 * Keyed as the server keys it — language and word (one voice per language). A «no reference»
 * answer is kept too, for a week: the server may retry a refused word, and the phone should
 * hear of it. The words a reading offers are kept per exercise, so the trainer opens offline.
 *
 * Not the course media cache (`mediaCache.ts`): those files follow the download window and are
 * addressed by asset id; a reference has no asset id the phone sees, only a signed link.
 * ────────────────────────────────────────────────────────────────────── */

/** How many references are kept; the oldest go first. A word's WAV is some 40 KB. */
export const MAX_REFERENCES = 400;
/** How long a «no reference» answer is believed. */
export const NONE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type CachedReference =
  | {
      status: 'ok';
      word: string;
      /** `file://…` once kept, else the signed link it came with. */
      url: string;
      durationMs: number;
      peaks: number[];
      sounds: TimedSound[] | null;
      tone: 1 | 2 | null;
    }
  | { status: 'none'; word: string; reason: string; tone: 1 | 2 | null };

type StoredReference =
  | (Omit<Extract<CachedReference, { status: 'ok' }>, 'url'> & { file: string })
  | Extract<CachedReference, { status: 'none' }>;

interface Index {
  references: Record<string, StoredReference & { savedAt: number }>;
  words: Record<string, TrainerWords>;
}

export interface TrainerCacheDeps {
  files: MediaFiles;
  readIndex(): Promise<string | null>;
  writeIndex(raw: string): Promise<void>;
  now(): number;
}

const keyOf = (language: string, word: string) => `${language}:${word.normalize('NFC').toLowerCase()}`;

/** A file name safe on any file system: the key's UTF-8 bytes, letters and digits as they are. */
export function fileOf(key: string): string {
  return `${encodeURIComponent(key).replace(/[^A-Za-z0-9]/g, c => `_${c.charCodeAt(0).toString(16)}`)}.wav`;
}

export class TrainerCache {
  private index: Index | null = null;
  private loading: Promise<Index> | null = null;
  private inFlight = new Map<string, Promise<CachedReference>>();

  constructor(private readonly deps: TrainerCacheDeps) {}

  /** The reference kept on the phone, or null when there is none (or a «none» has gone stale). */
  async lookup(language: string, word: string): Promise<CachedReference | null> {
    const key = keyOf(language, word);
    const entry = (await this.load()).references[key];
    if (!entry) return null;
    if (entry.status === 'none') {
      if (this.deps.now() - entry.savedAt > NONE_TTL_MS) return null;
      return { status: 'none', word: entry.word, reason: entry.reason, tone: entry.tone };
    }
    const path = `${this.deps.files.dir()}/${entry.file}`;
    if (!(await this.deps.files.exists(path))) {
      await this.drop([key]);
      return null;
    }
    return {
      status: 'ok',
      word: entry.word,
      url: `file://${path}`,
      durationMs: entry.durationMs,
      peaks: entry.peaks,
      sounds: entry.sounds,
      tone: entry.tone,
    };
  }

  /**
   * The reference of a word: from the phone when kept, else asked of the server with `fetch` and
   * kept. A file that could not be written is still played from its link this time.
   */
  reference(
    language: string,
    word: string,
    fetch: () => Promise<TrainerReference>,
  ): Promise<CachedReference> {
    const key = keyOf(language, word);
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.fetchOne(language, word, fetch).finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, pending);
    }
    return pending;
  }

  /** The words a reading offered last time it was opened with the network. */
  async words(exerciseId: string): Promise<TrainerWords | null> {
    return (await this.load()).words[exerciseId] ?? null;
  }

  async keepWords(exerciseId: string, words: TrainerWords): Promise<void> {
    const index = await this.load();
    await this.save({ ...index, words: { ...index.words, [exerciseId]: words } });
  }

  private async fetchOne(
    language: string,
    word: string,
    fetch: () => Promise<TrainerReference>,
  ): Promise<CachedReference> {
    const kept = await this.lookup(language, word);
    if (kept !== null) return kept;
    const answer = await fetch();
    const key = keyOf(language, word);
    if (answer.status === 'none') {
      await this.put(key, { status: 'none', word: answer.word, reason: answer.reason, tone: answer.tone });
      return { status: 'none', word: answer.word, reason: answer.reason, tone: answer.tone };
    }
    const { clipUrl } = answer;
    const meta = {
      word: answer.word,
      durationMs: answer.durationMs,
      peaks: answer.peaks,
      sounds: answer.sounds,
      tone: answer.tone,
    };
    const file = fileOf(key);
    const path = `${this.deps.files.dir()}/${file}`;
    try {
      await this.deps.files.ensureDir(this.deps.files.dir());
      await this.deps.files.download(clipUrl, path);
    } catch {
      return { status: 'ok', ...meta, url: clipUrl };
    }
    await this.put(key, { status: 'ok', ...meta, file });
    return { status: 'ok', ...meta, url: `file://${path}` };
  }

  private async put(key: string, entry: StoredReference): Promise<void> {
    const index = await this.load();
    const references = { ...index.references, [key]: { ...entry, savedAt: this.deps.now() } };
    const keys = Object.keys(references);
    const over = keys.length - MAX_REFERENCES;
    const oldest =
      over > 0
        ? keys.sort((a, b) => (references[a]?.savedAt ?? 0) - (references[b]?.savedAt ?? 0)).slice(0, over)
        : [];
    for (const k of oldest) {
      const gone = references[k];
      delete references[k];
      if (gone?.status === 'ok') {
        await this.deps.files.remove(`${this.deps.files.dir()}/${gone.file}`).catch(() => undefined);
      }
    }
    await this.save({ ...index, references });
  }

  private async drop(keys: string[]): Promise<void> {
    const index = await this.load();
    const references = { ...index.references };
    for (const k of keys) delete references[k];
    await this.save({ ...index, references });
  }

  private load(): Promise<Index> {
    if (this.index) return Promise.resolve(this.index);
    if (!this.loading) {
      this.loading = (async () => {
        try {
          const raw = await this.deps.readIndex();
          const parsed = raw ? (JSON.parse(raw) as Partial<Index>) : {};
          this.index = { references: parsed.references ?? {}, words: parsed.words ?? {} };
        } catch {
          this.index = { references: {}, words: {} };
        }
        return this.index;
      })();
    }
    return this.loading;
  }

  private async save(index: Index): Promise<void> {
    this.index = index;
    try {
      await this.deps.writeIndex(JSON.stringify(index));
    } catch (e) {
      console.warn('[TrainerCache] Failed to save the index:', e);
    }
  }
}

const indexStorage = createAsyncStorage('voxord_trainer_cache');

const blobFiles: MediaFiles = {
  dir: () => `${ReactNativeBlobUtil.fs.dirs.DocumentDir}/trainer`,
  ensureDir: async path => {
    if (!(await ReactNativeBlobUtil.fs.isDir(path))) await ReactNativeBlobUtil.fs.mkdir(path);
  },
  exists: path => ReactNativeBlobUtil.fs.exists(path),
  download: async (url, path) => {
    const response = await ReactNativeBlobUtil.config({ path }).fetch('GET', url);
    const status = response.info().status;
    if (status < 200 || status >= 300) {
      await ReactNativeBlobUtil.fs.unlink(path).catch(() => undefined);
      throw new Error(`Reference download failed with status ${status}`);
    }
    const stat = await ReactNativeBlobUtil.fs.stat(path);
    return Number(stat.size) || 0;
  },
  remove: path => ReactNativeBlobUtil.fs.unlink(path),
};

export const trainerCache = new TrainerCache({
  files: blobFiles,
  readIndex: () => indexStorage.getItem('index'),
  writeIndex: raw => indexStorage.setItem('index', raw),
  now: () => Date.now(),
});
