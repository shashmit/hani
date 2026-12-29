import * as ImagePicker from 'expo-image-picker';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';

import { haptics } from '@/lib/haptics';

import type { Job } from './jobs';
import { assist, type Abilities } from './native';
import type { Found } from './pick';

/** Nothing at all was said. */
const SILENCE_MS = 7000;
/** About how long a sheet takes to come up. */
const SETTLE_MS = 380;

export type AssistStep =
  | { is: 'idle' }
  /** The model has to be downloaded first, which is asked before it is done. */
  | { is: 'offer'; way: Way }
  | { is: 'download'; share: number | null }
  | { is: 'listen'; heard: string; /** What is being talked about. */ photo?: string }
  | { is: 'read'; way: Way; photo?: string; heard?: string }
  /** A photo to choose text from. `found`: not there yet, or null when there is none. */
  | { is: 'pick'; photo: string; found?: Found | null; said?: string; reading?: boolean; problem?: string }
  /** Filled in: where it came from, to compare with. */
  | { is: 'filled'; note: string; photo?: string }
  | { is: 'failed'; why: string; way: Way };
export type Way = 'photo' | 'voice' | 'both';
/** 'library': from a picture that is there already. */
export type By = Way | 'library';

const NONE: Abilities = { model: 'none', speech: 'none' };
/** Asked once: what a phone can do doesn't change while the app is open, other than by `prepare`. */
let known: Abilities | null = null;

const whyOf = (e: unknown, way: Way) => {
  switch ((e as { code?: string } | null)?.code) {
    case 'BUSY':
      return 'The phone is busy with something else. Try again in a moment.';
    case 'QUOTA':
      return 'Android has paused this for now to save battery. Try again later.';
    case 'NO_SPACE':
      return 'There is not enough free space on the phone for Google\u2019s model.';
    case 'NEEDS_UPDATE':
      return 'The phone needs a system update before this works.';
    case 'NOT_AVAILABLE':
      return 'The phone is still setting this up. Try again later.';
    default:
      return way === 'photo' ? 'That photo could not be read. Try again.' : 'That did not work. Try again.';
  }
};

/** The model only answers the app on screen, and we are not quite back when the camera closes. */
const onScreen = () =>
  new Promise<void>((resolve) => {
    if (AppState.currentState === 'active') return resolve();
    const sub = AppState.addEventListener('change', (now) => {
      if (now !== 'active') return;
      sub.remove();
      resolve();
    });
  });

const ask = async () => (known ??= (await assist?.status()) ?? NONE);

/** What this phone can do. Nothing, until it has answered. */
export function useAbilities() {
  const [can, setCan] = useState(known ?? NONE);
  useEffect(() => {
    if (!assist || known) return;
    let gone = false;
    ask().then(
      (now) => !gone && setCan(now),
      () => {},
    );
    return () => {
      gone = true;
    };
  }, []);
  return { /** The model is there and can be asked right now. */ ready: can.model === 'ready', photo: can.model !== 'none', voice: can.model !== 'none' && can.speech !== 'none' };
}

/**
 * Filling in a form from a photo of a bill, or from what is said. All of it happens on the
 * phone. `onRead` gets what was understood and puts it in the form; nothing is ever saved here.
 */
export function useAssist<T>({
  job,
  filled,
  by,
  onRead,
  onLeave,
}: {
  job: Job<T>;
  /** Opened already filled in, from this. */
  filled?: string;
  /** Opened to do this straight away. */
  by?: By;
  onRead: (read: T, note: string) => void;
  /** Opened with `by`, and then the camera was closed without a picture. */
  onLeave?: () => void;
}) {
  const can = useAbilities();
  const [step, setStep] = useState<AssistStep>(filled ? { is: 'filled', note: filled } : { is: 'idle' });
  /** Which attempt is running. Cancelling moves on to the next, and the old one's answer is dropped. */
  const turn = useRef(0);
  const hearing = useRef(false);
  const picture = useRef<string | null>(null);
  /** What was said about the photo that is being looked at. */
  const about = useRef<T | null>(null);

  const forget = () => {
    if (picture.current) void assist?.forgetPhoto(picture.current).catch(() => {});
    picture.current = null;
  };
  const hush = () => {
    if (hearing.current) void assist?.stopListening();
  };
  const reset = () => {
    turn.current++;
    hush();
    forget();
    setStep({ is: 'idle' });
  };

  const run = async (way: Way, work: (mine: () => boolean) => Promise<void>) => {
    const my = ++turn.current;
    const mine = () => turn.current === my;
    try {
      await work(mine);
    } catch (e) {
      if (mine()) fail(way, whyOf(e, way));
    }
  };
  const fail = (way: Way, why: string) => {
    haptics.reject();
    setStep({ is: 'failed', why, way });
  };
  const done = (read: T, note: string, photo?: string) => {
    haptics.confirm();
    setStep({ is: 'filled', note, photo });
    onRead(read, note);
  };

  /** The camera, or a picture that is there already. Null when nothing came of it, which has been dealt with. */
  const shoot = async (way: Way, library: boolean, mine: () => boolean) => {
    if (!library) {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!mine()) return null;
      if (!granted) {
        fail(way, 'hani may not use the camera. You can allow it in the phone\u2019s settings.');
        return null;
      }
    }
    if (!job.choose) void assist?.warmUp();
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
    const taken = await (library ? ImagePicker.launchImageLibraryAsync(options) : ImagePicker.launchCameraAsync(options));
    if (!mine()) return null;
    if (taken.canceled) {
      if (by) onLeave?.();
      return null;
    }
    forget();
    const { uri } = taken.assets[0];
    picture.current = uri;
    return uri;
  };

  /** Listens until it goes quiet. Null when it may not, which has been dealt with. */
  const hear = async (way: Way, mine: () => boolean, photo?: string) => {
    if (!assist) return null;
    const { granted } = await assist.askForMicrophone();
    if (!mine()) return null;
    if (!granted) {
      fail(way, 'hani may not use the microphone. You can allow it in the phone\u2019s settings.');
      return null;
    }
    void assist.warmUp();
    setStep({ is: 'listen', heard: '', photo });

    const stop = () => void assist?.stopListening();
    let quiet = setTimeout(stop, SILENCE_MS);
    const longest = setTimeout(stop, job.longest);
    const sub = assist.addListener('onHeard', ({ text }) => {
      clearTimeout(quiet);
      quiet = setTimeout(stop, job.pause);
      if (mine()) setStep({ is: 'listen', heard: text, photo });
    });
    hearing.current = true;
    try {
      const said = (await assist.listen()).trim();
      return mine() ? said : null;
    } finally {
      hearing.current = false;
      clearTimeout(quiet);
      clearTimeout(longest);
      sub.remove();
    }
  };

  /** What the model makes of the words. A job that can do without it still gets them when it fails. */
  const understand = async (said: string) => {
    let answer: string | null = null;
    try {
      answer = await assist!.ask(job.wordsPrompt(said), job.most);
    } catch (e) {
      if (!job.readWords(null, said)) throw e;
    }
    return job.readWords(answer, said);
  };

  /** Whether what is needed is on the phone; if not, offers to fetch it. */
  const able = async (way: Way, mine: () => boolean) => {
    Keyboard.dismiss();
    const now = await ask();
    if (!mine()) return false;
    if (now.model !== 'download' && (way === 'photo' || now.speech !== 'download')) return true;
    setStep({ is: 'offer', way });
    return false;
  };

  /** Shows the photo at once; the text in it is marked as soon as it has been found. */
  const look = async (uri: string, words: { read: T; said: string } | null, mine: () => boolean) => {
    about.current = words?.read ?? null;
    const now = { is: 'pick', photo: uri, said: words?.said } as const;
    setStep(now);
    let found: Found | null = null;
    try {
      found = (await assist?.readText(uri)) ?? null;
    } catch {
      // The photo can be kept all the same.
    }
    if (mine()) setStep({ ...now, found });
  };

  /** Has the model read the photo that is being looked at: it can make out handwriting. */
  const readPhoto = async () => {
    if (step.is !== 'pick' || !assist || !job.choose) return;
    const my = turn.current;
    const { photo: uri, said, found } = step;
    const now = { is: 'pick', photo: uri, said, found } as const;
    setStep({ ...now, reading: true });
    let lines: string[] = [];
    let problem = 'No handwriting could be read.';
    try {
      lines = job.choose.linesOf(await assist.askAboutPhoto(uri, job.photoPrompt(), job.most));
    } catch (e) {
      problem = whyOf(e, 'photo');
    }
    if (turn.current !== my) return;
    setStep(lines.length ? { ...now, found: { width: 0, height: 0, lines: lines.map((text) => [{ text }]) } } : { ...now, problem });
  };

  /** What was chosen from it. `kept`: the photo itself is in too, so there is nothing to compare with. */
  const chosen = (text: string, kept: boolean) => {
    if (step.is !== 'pick' || !job.choose) return;
    const page = text ? job.choose.fromText(text) : null;
    const read = job.together ? job.together(page, about.current) : page;
    if (!read) return reset();
    done(read, step.said ? (page ? 'What you said, and what you chose.' : 'What you said about it.') : 'From your photo.', kept ? undefined : step.photo);
  };

  /** `library`: a picture that is there already, a screenshot of a payment say. */
  const photo = (library = false) =>
    run('photo', async (mine) => {
      // Looking needs no model, so it works on any phone.
      if (job.choose) {
        Keyboard.dismiss();
        setStep({ is: 'idle' });
        const uri = await shoot('photo', library, mine);
        return uri ? look(uri, null, mine) : undefined;
      }
      if (!assist || !(await able('photo', mine))) return;
      setStep({ is: 'idle' });
      const uri = await shoot('photo', library, mine);
      if (!uri) return;
      setStep({ is: 'read', way: 'photo', photo: uri });
      await onScreen();
      const answer = await assist.askAboutPhoto(uri, job.photoPrompt(), job.most);
      if (!mine()) return;
      const got = job.readPhoto(answer);
      if (!got) return fail('photo', job.noPhoto);
      done(got.read, got.note, uri);
    });

  const voice = () =>
    run('voice', async (mine) => {
      if (!assist || !(await able('voice', mine))) return;
      const said = await hear('voice', mine);
      if (said === null) return;
      if (!said) return fail('voice', 'Nothing was heard. Try again.');
      setStep({ is: 'read', way: 'voice', heard: said });
      const read = await understand(said);
      if (!mine()) return;
      if (!read) return fail('voice', 'That could not be made out. Try again.');
      done(read, `Heard \u201c${said}\u201d`);
    });

  /**
   * A photo, and then talking about it with the photo there to look at. The two are worked out
   * one after the other: the model does one thing at a time. If one fails, the other still counts.
   */
  const both = () =>
    run('both', async (mine) => {
      if (!assist || !job.together || !(await able('both', mine))) return;
      setStep({ is: 'idle' });
      const uri = await shoot('both', false, mine);
      if (!uri) return;
      setStep({ is: 'read', way: 'both', photo: uri });
      await onScreen();
      let said: string | null = '';
      try {
        said = await hear('both', mine, uri);
      } catch {
        // Then it is the photo alone.
      }
      if (!mine() || said === null) return;
      setStep({ is: 'read', way: 'both', photo: uri, heard: said });
      const words = said ? await understand(said) : null;
      if (!mine()) return;
      if (job.choose) return look(uri, words && { read: words, said }, mine);
      let page: ReturnType<typeof job.readPhoto> = null;
      try {
        page = job.readPhoto(await assist.askAboutPhoto(uri, job.photoPrompt(), job.most));
      } catch (e) {
        if (!words) throw e;
      }
      if (!mine()) return;
      const read = job.together(page?.read ?? null, words);
      if (!read) return fail('both', job.noPhoto);
      done(read, !page ? 'Only what you said is here: the photo could not be read.' : words ? 'What you said, and what is in the photo.' : `${page.note} Nothing was heard.`, uri);
    });

  const start = (how: By) => (how === 'voice' ? voice() : how === 'both' ? both() : photo(how === 'library'));

  /** Yes to the download. What was asked for starts once it is there. */
  const download = (way: Way) =>
    run(way, async (mine) => {
      if (!assist) return;
      setStep({ is: 'download', share: null });
      const sub = assist.addListener('onDownload', ({ done: bytes, total }) => {
        if (mine()) setStep({ is: 'download', share: total > 0 ? Math.min(1, bytes / total) : null });
      });
      try {
        await assist.prepare(way !== 'photo');
      } finally {
        sub.remove();
      }
      known = await assist.status();
      if (mine()) void start(way);
    });

  const begin = useEffectEvent(() => by && void start(by));
  const end = useEffectEvent(() => {
    turn.current++;
    hush();
    forget();
  });
  useEffect(() => {
    // Once the sheet is up: the camera would cut its way in short.
    const timer = setTimeout(() => begin(), SETTLE_MS);
    return () => {
      clearTimeout(timer);
      end();
    };
  }, []);

  return {
    can,
    step,
    /** Nothing going on that a second tap would get in the way of. */
    free: step.is === 'idle' || step.is === 'filled' || step.is === 'failed' || step.is === 'offer',
    photo,
    voice,
    both,
    start,
    download,
    readPhoto,
    chosen,
    /** Heard enough: work it out now. */
    enough: hush,
    reset,
  };
}

export type Assist = ReturnType<typeof useAssist>;
