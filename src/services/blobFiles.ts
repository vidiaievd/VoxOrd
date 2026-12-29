import ReactNativeBlobUtil from 'react-native-blob-util';
import type { MediaFiles } from './mediaCache';

/** The phone's files under `<documents>/<folder>` — this cache's, and the word sounds' own. */
export const blobFiles = (folder: string): MediaFiles => ({
  dir: () => `${ReactNativeBlobUtil.fs.dirs.DocumentDir}/${folder}`,
  ensureDir: async path => {
    if (!(await ReactNativeBlobUtil.fs.isDir(path))) await ReactNativeBlobUtil.fs.mkdir(path);
  },
  exists: path => ReactNativeBlobUtil.fs.exists(path),
  download: async (url, path) => {
    const response = await ReactNativeBlobUtil.config({ path }).fetch('GET', url);
    const status = response.info().status;
    if (status < 200 || status >= 300) {
      await ReactNativeBlobUtil.fs.unlink(path).catch(() => undefined);
      throw new Error(`Media download failed with status ${status}`);
    }
    const stat = await ReactNativeBlobUtil.fs.stat(path);
    return Number(stat.size) || 0;
  },
  remove: path => ReactNativeBlobUtil.fs.unlink(path),
});
