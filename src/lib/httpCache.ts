import { NativeModules, Platform } from 'react-native';

interface HttpCacheNative {
  clear(): Promise<void>;
}

/**
 * Empties the HTTP client's disk cache — with an account's data leaving the phone, the bodies of
 * its answers go too (platform plan 91, 1.8-178; OQ-167 (а′)). Android only; an APK built before
 * the native module, iOS and tests have nothing to clear. Never throws.
 */
export async function clearHttpCache(): Promise<void> {
  const native =
    Platform.OS === 'android'
      ? (NativeModules.HttpCache as HttpCacheNative | undefined)
      : undefined;
  if (!native) return;
  try {
    await native.clear();
  } catch (e) {
    console.warn('[HttpCache] Not cleared:', e);
  }
}
