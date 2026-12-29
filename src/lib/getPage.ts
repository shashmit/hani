export type WebPage = {
  /** Where the address led in the end. */
  url: string;
  contentType: string;
  text: () => Promise<string>;
};

/** Fetches a web page as text. (The Mac app has its own way: getPage.web.ts.) */
export async function getPage(url: string, signal?: AbortSignal): Promise<WebPage> {
  const res = await fetch(url, { signal, headers: { Accept: 'text/html,application/xhtml+xml' } });
  return { url: res.url, contentType: res.headers.get('content-type') ?? '', text: () => res.text() };
}
