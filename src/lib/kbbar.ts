/* Where the keyboard's floating bar (components/editor/Toolbar.tsx) has put its bottom edge, in the page's fixed
   coordinates (what its translateY is measured in), or null while it isn't shown. DocPage's floating Done sits on the
   same line from this rather than measuring the bar: on iOS, with the keyboard up and the page scrolling, a fixed
   element's getBoundingClientRect comes out in other coordinates than its transform, and Done jumped up the screen.
   Kept out of the editor's chunk, which loads on first use. */
let bottom: number | null = null;
const subs = new Set<() => void>();

export function setKbBarBottom(y: number | null) {
  if (y === bottom) return;
  bottom = y;
  for (const f of subs) f();
}
export const kbBarBottom = () => bottom;
export function onKbBar(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}
