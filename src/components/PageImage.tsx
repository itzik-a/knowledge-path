/* A page's picture (`image:` in its frontmatter): a web address, or a picture in the vault as an embed,
   `![[Images/…]]` (an EPUB's cover, PLAN.md §45), shown from this device's copy or downloaded. */
import { useImage } from "../state/images";

/** The vault picture an `image:` value names (`![[Images/x.jpg]]`, `[[…]]`), else undefined. */
export const vaultImage = (src: string | undefined) => {
  const m = src ? /^!?\[\[([^|\]]+)(?:\|[^\]]*)?\]\]$/.exec(src.trim()) : null;
  return m ? m[1].trim() : undefined;
};

/** A web address `image:` can be shown straight from (http(s) or a data/blob URL); not a vault embed. */
export const webImage = (src: string | undefined) => (src && !vaultImage(src) ? src : undefined);

export function PageImage({ src, className, loading }: { src: string; className?: string; loading?: "lazy" }) {
  const target = vaultImage(src);
  if (target) return <VaultImage target={target} className={className} />;
  return <img className={className} src={src} alt="" loading={loading} referrerPolicy="no-referrer" />;
}

function VaultImage({ target, className }: { target: string; className?: string }) {
  const s = useImage(target);
  if (s.kind !== "ready") return <span className={`${className ?? ""} img-wait`} aria-hidden="true" />;
  return <img className={className} src={s.url} alt="" />;
}
