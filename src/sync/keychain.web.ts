import { invoke, isTauri } from '@tauri-apps/api/core';

const NAME = 'hani.stash-key';

/**
 * Where the stash key is kept on this device. In the desktop app that is the system
 * keychain (see src-tauri/src/lib.rs). A plain browser preview has no keychain, so it
 * falls back to the page's own storage; that is for development only.
 */
export const keychain = {
  protected: isTauri(),
  get: async (): Promise<string | null> => (isTauri() ? await invoke<string | null>('secret_get', { name: NAME }) : localStorage.getItem(NAME)),
  set: async (value: string): Promise<void> => {
    if (isTauri()) await invoke('secret_set', { name: NAME, value });
    else localStorage.setItem(NAME, value);
  },
  remove: async (): Promise<void> => {
    if (isTauri()) await invoke('secret_delete', { name: NAME });
    else localStorage.removeItem(NAME);
  },
};
