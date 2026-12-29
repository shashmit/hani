import type { Bookmark } from '@/store/bookmarks';

type Fields = Omit<Bookmark, 'id' | 'createdAt'>;

/**
 * What saving the form of a link changes. Only what was touched in it (`touched`): the rest
 * may have been changed by a sync while the form was open, and stays as it is by now. What
 * was read off the page goes along with the address.
 */
export function linkPatch(now: Bookmark, opened: Pick<Bookmark, 'tags'>, touched: ReadonlySet<string>, next: Fields): Partial<Fields> {
  const patch: Partial<Fields> = {};
  if (touched.has('url') && next.url !== now.url) {
    const { url, domain, excerpt, cover, icon, type } = next;
    Object.assign(patch, { url, domain, excerpt, cover, icon, type });
  }
  if (touched.has('title')) patch.title = next.title;
  if (touched.has('collectionId')) patch.collectionId = next.collectionId;
  if (touched.has('note')) patch.note = next.note;
  if (touched.has('favorite')) patch.favorite = next.favorite;
  // The tags put on and taken off here, on the ones it has by now.
  const added = next.tags.filter((t) => !opened.tags.includes(t) && !now.tags.includes(t));
  const kept = now.tags.filter((t) => next.tags.includes(t) || !opened.tags.includes(t));
  if (added.length || kept.length < now.tags.length) patch.tags = [...kept, ...added];
  return patch;
}
