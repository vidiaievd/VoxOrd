import { useSyncExternalStore } from 'react';
import { connectivity, type Connectivity } from '../services/connectivity';

/**
 * Whether the server can be reached now (`services/connectivity`). Only `offline` should make a
 * screen hold back a request or show an item inactive; `unknown` means «try».
 */
export function useConnectivity(): Connectivity {
  return useSyncExternalStore(
    listener => connectivity.subscribe(listener),
    () => connectivity.getState(),
  );
}
