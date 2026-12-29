import { getRandomBytes } from 'expo-crypto';

/** Cryptographically secure random bytes, from the phone's own generator. */
export const randomBytes = (count: number): Uint8Array => getRandomBytes(count);
