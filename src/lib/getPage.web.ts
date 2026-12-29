import { invoke, isTauri } from '@tauri-apps/api/core';

import type { WebPage } from './getPage';

/**
 * Most sites don't let another page read them, and that is what the desktop app's web view
 * is to them. So the app's native side reads the page. In a browser, or if that fails, it
 * is asked for the plain way.
 */
export async function getPage(url: string, signal?: AbortSignal): Promise<WebPage> {
  if (isTauri()) {
    try {
      const page = await invoke<{ url: string; content_type: string; text: string }>('read_page', { url });
      return { url: page.url, contentType: page.content_type, text: async () => page.text };
    } catch {
      // The plain way, then.
    }
  }
  const res = await fetch(url, { signal, headers: { Accept: 'text/html,application/xhtml+xml' } });
  return { url: res.url, contentType: res.headers.get('content-type') ?? '', text: () => res.text() };
}
