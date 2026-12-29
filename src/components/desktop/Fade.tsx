import { useLayoutEffect, useRef, type ComponentProps, type ComponentRef } from 'react';
import { View } from 'react-native';

/**
 * A box that fades in when it appears and out when it goes. `slide` comes in from the
 * right, `rise` from below. (The keyframes are in <DeskHost />.)
 *
 * Reanimated's exit animations are not used for things that lie over the window: closed
 * while still opening, they can leave an invisible copy behind that swallows every click.
 * Here the copy that fades out never takes clicks and is always removed.
 */
export function Fade({ kind = 'fade', out = 60, ...props }: ComponentProps<typeof View> & { kind?: 'fade' | 'slide' | 'rise'; out?: number }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    const el = box.current as unknown as HTMLElement | null;
    return () => {
      if (!el?.isConnected || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      for (const node of [ghost, ...ghost.querySelectorAll('[id]')]) node.removeAttribute('id');
      delete ghost.dataset.deskFade;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${r.left}px`,
        top: `${r.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        margin: '0',
        zIndex: '1100',
        pointerEvents: 'none',
        opacity: '0',
      });
      document.body.appendChild(ghost);
      ghost.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: out });
      setTimeout(() => ghost.remove(), out);
    };
  }, [out]);
  return <View ref={box} {...props} {...({ dataSet: { deskFade: kind } } as object)} />;
}
