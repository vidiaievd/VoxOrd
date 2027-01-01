import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import { fetchMediaAsset, type MediaAsset } from '../api/media';
import { blobFiles } from './blobFiles';
import { fileNameFor, type MediaFiles } from './mediaCache';

/**
 * The sound of a word, kept on the phone (platform plan 106, Р3).
 *
 * A file here is the word's own recording (a media asset). A word without one is said by the
 * phone's voice, which is the player's business: it needs no file, no network and costs nothing
 * (owner's choice 29.12, over the platform's voice). A file once fetched stays, so a card
 * reviewed offline still speaks with it. Kept apart from `mediaCache`, whose sweep drops what
 * the course window no longer names.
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
  readIndex(): Promise<string | null>;
  writeIndex(raw: string): Promise<void>;
}

/** Index key → file name inside `files.dir()`. */
type Index = Record<string, string>;

export class WordAudio {
  private index: Promise<Index> | null = null;
  private inFlight = new Map<string, Promise<string | null>>();

  constructor(private readonly deps: WordAudioDeps) {}

  /** A `file://` URL of the word's recording, fetching it when allowed; null without one. */
  async resolve(source: WordSoundSource, network = true): Promise<string | null> {
    const id = source.audioMediaId;
    if (!id) return null;
    return this.keep(`media:${id}`, network, async () => {
      const asset = await this.deps.fetchAsset(id);
      return { url: asset.url, file: fileNameFor(id, asset.mimeType) };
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
  readIndex: () => storage.getItem('index'),
  writeIndex: raw => storage.setItem('index', raw),
});
