/** The Mac app has no photo files: they are on the phone. (A browser at phone size keeps the picture itself, to try things out.) */
export async function keepPhoto(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}
export const photoUri = (name: string): string | null => (name.startsWith('data:image/') ? name : null);
export const readPhotos = async (_names: string[]): Promise<Record<string, string>> => ({});
export const writePhotos = async (_photos: Record<string, string>): Promise<void> => {};
export const sweepPhotos = (_used: string[]): void => {};
