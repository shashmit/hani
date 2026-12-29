import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { uid } from './format';

/**
 * Photos in notes. The files live in the app's own folder on this phone, and a note holds
 * their names. Backups carry them; sync does not.
 */

/** Longest side: print stays readable, and a file is a few hundred kB rather than several MB. */
const SIDE = 2000;
/** A photo no note uses any more is kept this long all the same. */
const SPARE_MS = 30 * 864e5;
const NAME = /^[\w-]+\.jpg$/;

const folder = () => {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
};

/** Takes a photo in, and gives the name to keep it by. */
export async function keepPhoto(uri: string): Promise<string> {
  const whole = await ImageManipulator.manipulate(uri).renderAsync();
  const by = SIDE / Math.max(whole.width, whole.height);
  const small = by < 1 ? await ImageManipulator.manipulate(whole).resize({ width: Math.round(whole.width * by) }).renderAsync() : whole;
  const made = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  const name = `${uid()}.jpg`;
  await new File(made.uri).move(new File(folder(), name));
  return name;
}

/** Where to show it from. Null: it is on another device. */
export function photoUri(name: string): string | null {
  if (!NAME.test(name)) return null;
  const file = new File(folder(), name);
  return file.exists ? file.uri : null;
}

/** For a backup: every photo by its name, as base64. */
export async function readPhotos(names: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const name of new Set(names)) {
    if (!photoUri(name)) continue;
    out[name] = await new File(folder(), name).base64();
  }
  return out;
}

/** From a backup. One that is here already stays as it is. */
export async function writePhotos(photos: Record<string, string>): Promise<void> {
  for (const [name, data] of Object.entries(photos)) {
    if (!NAME.test(name) || photoUri(name)) continue;
    const file = new File(folder(), name);
    file.create();
    await file.write(data, { encoding: 'base64' });
  }
}

/** Throws out photos that no note has used for a long time. `used` must be complete: ask only once the notes are read in. */
export function sweepPhotos(used: string[]): void {
  const keep = new Set(used);
  for (const file of folder().list()) {
    if (file instanceof File && !keep.has(file.name) && file.lastModified && Date.now() - file.lastModified > SPARE_MS) file.delete();
  }
}
