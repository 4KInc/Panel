// Small grayscale images for the photo-quality check (2b), shared with Kotlin through vectors.
const W = 24;
const H = 16;
const img = (f: (x: number, y: number) => number) =>
  Array.from({ length: W * H }, (_, i) => Math.round(f(i % W, Math.floor(i / W))));
/** Sharp printed-label stand-in: a fine checker of mid and light gray. */
const sharp = (x: number, y: number) => ((x + y) % 2 ? 200 : 90);
export const QUALITY_IMAGES: { name: string; width: number; height: number; gray: number[] }[] = [
  { name: "sharp", width: W, height: H, gray: img(sharp) },
  { name: "flat (blurry)", width: W, height: H, gray: img((x) => 120 + x) },
  { name: "dark", width: W, height: H, gray: img((x, y) => sharp(x, y) * 0.2) },
  {
    name: "glare",
    width: W,
    height: H,
    gray: img((x, y) => (x > 8 && x < 16 && y > 4 && y < 12 ? 255 : sharp(x, y))),
  },
  {
    name: "dark glass, bright display (fine)",
    width: W,
    height: H,
    gray: img((x, y) => (y < 2 ? 210 : (x + y) % 2 ? 60 : 10)),
  },
];
