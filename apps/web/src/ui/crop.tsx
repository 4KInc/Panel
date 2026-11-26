/** Crops of the saved photo: keycaps on the step card, inline icon keys, list thumbnails. */
import { keycapBox, type Box } from "@panel/core";
import { useEffect, useState } from "preact/hooks";

/** The photo's natural size once it loads (4:3 until then, so layout never waits on it). */
export function useImageSize(url: string): { w: number; h: number; known: boolean } {
  const [size, setSize] = useState({ w: 4, h: 3, known: false });
  useEffect(() => {
    if (!url || typeof Image === "undefined") return;
    const im = new Image();
    im.onload = () => {
      if (im.naturalWidth && im.naturalHeight)
        setSize({ w: im.naturalWidth, h: im.naturalHeight, known: true });
    };
    im.src = url;
    return () => {
      im.onload = null;
    };
  }, [url]);
  return size;
}

/** CSS that shows one region of the photo, filling the element (its aspect follows the region). */
export function cropStyleFor(url: string, region: Box, ratio: number): Record<string, string> {
  const pos = (v: number, size: number) => (size >= 1 ? 0 : (v / (1 - size)) * 100);
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${100 / Math.max(region.w, 0.001)}% ${100 / Math.max(region.h, 0.001)}%`,
    backgroundPosition: `${pos(region.x, region.w).toFixed(2)}% ${pos(region.y, region.h).toFixed(2)}%`,
    aspectRatio: String(((region.w * ratio) / Math.max(region.h, 0.001)).toFixed(3)),
  };
}

/** The real button, cropped (its box plus 15% each side). Decorative unless `label` is given. */
export function Crop({
  url,
  box,
  ratio,
  label,
  class: cls = "",
}: {
  url: string;
  box: Box;
  ratio: number;
  label?: string;
  class?: string;
}) {
  if (!url) return null;
  const style = cropStyleFor(url, keycapBox(box), ratio);
  return label ? (
    <span class={`crop ${cls}`} style={style} role="img" aria-label={label} />
  ) : (
    <span class={`crop ${cls}`} style={style} aria-hidden="true" />
  );
}

/**
 * Step words with each "[refrigerator icon]" placeholder drawn as a small crop of that button
 * (alt text: "refrigerator icon button"); the words stay as they are when there is no photo.
 */
export function WithKeys({
  text,
  url,
  box,
  ratio,
}: {
  text: string;
  url: string;
  box: Box | undefined;
  ratio: number;
}) {
  if (!url || !box || !/\[[^\]]+\]/.test(text)) return <>{text}</>;
  const parts = text.split(/\[([^\]]+)\]/);
  return (
    <>
      {parts.map((p, n) =>
        n % 2 === 1 ? (
          <Crop
            key={n}
            url={url}
            box={box}
            ratio={ratio}
            label={`${p} button`}
            class="crop--inline"
          />
        ) : (
          p
        ),
      )}
    </>
  );
}
