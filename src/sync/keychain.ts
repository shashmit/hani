import * as SecureStore from 'expo-secure-store';

const NAME = 'hani.stash-key';

/**
 * Where the stash key is kept on this device: the Keychain on iPhone, the Keystore on
 * Android. It is never written into hani's own data or into a backup file.
 */
export const keychain = {
  /** The key sits in the system's protected store (always, on phones). */
  protected: true,
  get: (): Promise<string | null> => SecureStore.getItemAsync(NAME),
  // Readable while the phone is locked, once it has been unlocked since starting up.
  set: (value: string): Promise<void> => SecureStore.setItemAsync(NAME, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
  remove: (): Promise<void> => SecureStore.deleteItemAsync(NAME),
};
