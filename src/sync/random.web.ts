/** Cryptographically secure random bytes, from the web view's own generator. */
export const randomBytes = (count: number): Uint8Array => crypto.getRandomValues(new Uint8Array(count));
