// Lets Node run the app's TypeScript directly in tests: resolves "./engine" to "./engine.ts" and
// "@/store/tasks" to "src/store/tasks.ts". What only exists on a device is stood in for.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const SRC = new URL('../src/', import.meta.url);
const module = (code) => `data:text/javascript,${encodeURIComponent(code)}`;

/** By name, or by file for the app's own. */
const STAND_INS = {
  'react-native': module(`
    export const Platform = { OS: 'test', select: (o) => o.default };
    export const Appearance = { getColorScheme: () => 'light' };
    export const useWindowDimensions = () => ({ width: 412, height: 915, scale: 1, fontScale: 1 });
    export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
  `),
  'expo-router': module(`
    export const router = Object.fromEntries(['push', 'replace', 'navigate', 'back', 'dismissTo', 'setParams'].map((k) => [k, () => {}]));
  `),
  // Nothing is saved in tests: what the stores write is kept in memory.
  [new URL('store/storage.ts', SRC).href]: module(`
    const kept = new Map();
    export const deviceStorage = {
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => void kept.set(k, JSON.parse(JSON.stringify(v))),
      removeItem: (k) => void kept.delete(k),
    };
  `),
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STAND_INS[specifier]) return { url: STAND_INS[specifier], shortCircuit: true };
    const ours = specifier.startsWith('@/');
    if (ours || (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !/\.[a-z]+$/.test(specifier))) {
      const url = ours ? new URL(`${specifier.slice(2)}.ts`, SRC) : new URL(`${specifier}.ts`, context.parentURL);
      if (STAND_INS[url.href]) return { url: STAND_INS[url.href], shortCircuit: true };
      if (existsSync(fileURLToPath(url))) return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
  },
});
