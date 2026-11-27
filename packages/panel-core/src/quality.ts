/**
 * Photo quality (2b), checked on the device before a Scan: too dark, a bright glare, or too blurry
 * to read the labels. Pure: the app hands in a grayscale copy (longest side QUALITY_SIZE px); the
 * same numbers on web and Android. The words are in docs/COPY.md (teach.quality.*). Controls cut off at the edge are reported by the Scan itself
 * (`cutOff`), since only the model can see where the panel ends.
 *
 * Calibrated on the 27 real photos (all pass, with wide margins) and on blurred, darkened and
 * glare-patched copies of them (all caught): docs/ROBUSTNESS.md.
 */
export type PhotoIssue = "dark" | "glare" | "blurry";

export const QUALITY_SIZE = 512;

export interface PhotoStats {
  /** Laplacian variance: low means blurry. Real photos ≥ 109; blurred copies ≤ 11. */
  sharpness: number;
  /** 95th-percentile brightness (0–255): low means too dark. Real ≥ 145; darkened copies ≤ 46. */
  bright: number;
  /** Percent of pixels blown out (≥ 245): a glare. Real ≤ 0.6 %; glare copies ≥ 6.5 %. */
  glare: number;
}

const LIMITS = { bright: 70, glare: 3, sharpness: 40 };

/** Stats of a grayscale image (row-major, 0–255). */
export function photoStats(gray: ArrayLike<number>, width: number, height: number): PhotoStats {
  const n = width * height;
  const hist = new Array<number>(256).fill(0);
  let blown = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(255, Math.round(gray[i] ?? 0)));
    hist[v] = (hist[v] ?? 0) + 1;
    if (v >= 245) blown++;
  }
  let seen = 0;
  let bright = 255;
  for (let v = 0; v < 256; v++) {
    seen += hist[v] ?? 0;
    if (seen >= 0.95 * n) {
      bright = v;
      break;
    }
  }
  let sum = 0;
  let sq = 0;
  let m = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap =
        (gray[i - 1] ?? 0) +
        (gray[i + 1] ?? 0) +
        (gray[i - width] ?? 0) +
        (gray[i + width] ?? 0) -
        4 * (gray[i] ?? 0);
      sum += lap;
      sq += lap * lap;
      m++;
    }
  const mean = m ? sum / m : 0;
  const sharpness = m ? sq / m - mean * mean : 0;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { sharpness: r1(sharpness), bright, glare: r1(n ? (100 * blown) / n : 0) };
}

/** The one thing to fix, darkness first (a dark photo also looks blurry), or null when it's fine. */
export function photoIssue(s: PhotoStats): PhotoIssue | null {
  if (s.bright < LIMITS.bright) return "dark";
  if (s.glare > LIMITS.glare) return "glare";
  if (s.sharpness < LIMITS.sharpness) return "blurry";
  return null;
}

/** Grayscale from RGBA bytes (canvas ImageData), the usual luma weights. */
export function grayFromRgba(rgba: ArrayLike<number>): number[] {
  const out = new Array<number>(Math.floor(rgba.length / 4));
  for (let i = 0; i < out.length; i++)
    out[i] =
      (299 * (rgba[4 * i] ?? 0) + 587 * (rgba[4 * i + 1] ?? 0) + 114 * (rgba[4 * i + 2] ?? 0)) /
      1000;
  return out;
}
