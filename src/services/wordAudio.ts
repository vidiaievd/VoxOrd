import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import { fetchMediaAsset, type MediaAsset } from '../api/media';
import { getPronunciationUrl } from '../api/pronunciation';
import { spokenText } from '../lib/spokenText';
import { blobFiles } from './blobFiles';
import { fileNameFor, type MediaFiles } from './mediaCache';

/**
 * The sound of a word, kept on the phone (platform plan 106, Р3).
 *
 * Where it comes from, first that answers: the word's own recording (a media asset), else the
 * platform's voice. The phone's voice is the player's business when neither can be had.
 * A file once fetched stays — a word is ~10 KB — so a card reviewed offline still speaks in the
 * same voice. Kept apart from `mediaCache`, whose sweep drops what the course window no longer
 * names, and whose public-URL clips are not media assets anyway.
 */

export interface WordSoundSource {
  /** The entry as written; what is said of it is `spokenText`'s decision. */
  text: string;
  /** The word's language code (`nb`, `no`, …). */
  language?: string | null;
  /** The word's own recording, when the course has one. */
  audioMediaId?: string | null;
}

export interface WordAudioDeps {
  files: MediaFiles;
  fetchAsset(id: string): Promise<MediaAsset>;
  synthesize(text: string, lang: string): Promise<{ url: string }>;
  readIndex(): Promise<string | null>;
  writeIndex(raw: string): Promise<void>;
}

/** Index key → file name inside `files.dir()`. */
type Index = Record<string, string>;

/** The platform names Norwegian Bokmål `nb`; decks and courses may say `no`. */
const platformLanguage = (code: string) => {
  const base = code.toLowerCase().split(/[-_]/)[0]!;
  return base === 'no' ? 'nb' : base;
};

export class WordAudio {
  private index: Promise<Index> | null = null;
  private inFlight = new Map<string, Promise<string | null>>();
  /** Texts the platform refused (no voice, too long): not asked again until the app restarts. */
  private refused = new Set<string>();

  constructor(private readonly deps: WordAudioDeps) {}

  /** A `file://` URL of the word's sound, fetching it when allowed; null when there is none. */
  async resolve(source: WordSoundSource, network = true): Promise<string | null> {
    if (source.audioMediaId) {
      const id = source.audioMediaId;
      const own = await this.keep(`media:${id}`, network, async () => {
        const asset = await this.deps.fetchAsset(id);
        return { url: asset.url, file: fileNameFor(id, asset.mimeType) };
      });
      if (own) return own;
    }

    const text = spokenText(source.text);
    if (!text || !source.language) return null;
    const lang = platformLanguage(source.language);
    const key = `tts:${lang}:${text}`;
    if (this.refused.has(key)) return null;
    return this.keep(key, network, async () => {
      try {
        const { url } = await this.deps.synthesize(text, lang);
        // The clip is named by a hash of voice and text, so the name is unique already.
        return { url, file: url.split('?')[0]!.split('/').pop()! };
      } catch (e) {
        if ((e as { status?: number }).status === 422) this.refused.add(key);
        throw e;
      }
    });
  }

  /** Drops every kept file. */
  async clear(): Promise<void> {
    const index = await this.load();
    for (const [key, file] of Object.entries(index)) {
      await this.deps.files.remove(this.pathOf(file)).catch(() => undefined);
      delete index[key];
    }
    await this.save(index);
  }

  private async keep(
    key: string,
    network: boolean,
    locate: () => Promise<{ url: string; file: string }>,
  ): Promise<string | null> {
    const kept = (await this.load())[key];
    if (kept && (await this.deps.files.exists(this.pathOf(kept)))) {
      return `file://${this.pathOf(kept)}`;
    }
    if (!network) return null;
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.fetchOne(key, locate).finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, pending);
    }
    return pending;
  }

  private async fetchOne(
    key: string,
    locate: () => Promise<{ url: string; file: string }>,
  ): Promise<string | null> {
    try {
      const { url, file } = await locate();
      await this.deps.files.ensureDir(this.deps.files.dir());
      const path = this.pathOf(file);
      await this.deps.files.download(url, path);
      const index = await this.load();
      index[key] = file;
      await this.save(index);
      return `file://${path}`;
    } catch (e) {
      console.warn(`[WordAudio] ${key} not fetched:`, e);
      return null;
    }
  }

  private pathOf(file: string): string {
    return `${this.deps.files.dir()}/${file}`;
  }

  private load(): Promise<Index> {
    this.index ??= this.deps
      .readIndex()
      .then(raw => (raw ? (JSON.parse(raw) as Index) : {}))
      .catch(() => ({}));
    return this.index;
  }

  private async save(index: Index): Promise<void> {
    try {
      await this.deps.writeIndex(JSON.stringify(index));
    } catch (e) {
      console.warn('[WordAudio] Failed to save the index:', e);
    }
  }
}

const storage = createAsyncStorage('voxord_word_audio');

export const wordAudio = new WordAudio({
  files: blobFiles('word-audio'),
  fetchAsset: fetchMediaAsset,
  synthesize: getPronunciationUrl,
  readIndex: () => storage.getItem('index'),
  writeIndex: raw => storage.setItem('index', raw),
});
