import { router, type Href } from 'expo-router';

/** A second tap this soon was meant for the first one's page, which is still on its way in. */
const DOUBLE_TAP_MS = 500;
let last = 0;

/** Whether a page may open now. Ask it before making something for that page, too (a blank note). */
export function mayOpen(now = Date.now()) {
  // A clock set back must not lock the app.
  if (now >= last && now - last < DOUBLE_TAP_MS) return false;
  last = now;
  return true;
}

/** Phone: opens a sheet or a page from a row or a button. A quick double tap opens it once. */
export function openPage(href: Href) {
  if (mayOpen()) router.push(href);
}
