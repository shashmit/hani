import { requireOptionalNativeModule } from 'expo';

import type { Found } from './pick';

/** "download": this phone can, once Google's model has been fetched. */
export type Ability = 'ready' | 'download' | 'none';
export type Abilities = { model: Ability; speech: Ability };

type Subscription = { remove: () => void };
type AssistModule = {
  status(): Promise<Abilities>;
  prepare(speech: boolean): Promise<void>;
  warmUp(): Promise<void>;
  /** `most`: the longest answer, in tokens. */
  ask(prompt: string, most: number): Promise<string>;
  askAboutPhoto(uri: string, prompt: string, most: number): Promise<string>;
  /** The words in a photo, and where they are. On every phone with Android 9 or newer. */
  readText(uri: string): Promise<Found>;
  /** Deletes the camera's copy of a photo from the app's cache. Never one of the person's own. */
  forgetPhoto(uri: string): Promise<void>;
  askForMicrophone(): Promise<{ granted: boolean; canAskAgain: boolean }>;
  listen(): Promise<string>;
  stopListening(): Promise<void>;
  addListener(event: 'onHeard', listener: (e: { text: string }) => void): Subscription;
  addListener(event: 'onDownload', listener: (e: { done: number; total: number }) => void): Subscription;
};

/** modules/assist: Google's on-device model. Only in the Android app; null on iOS, the web and the Mac. */
export const assist = requireOptionalNativeModule<AssistModule>('HaniAssist');
