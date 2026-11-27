// Photo quality (2b): too dark, glare or blurry is said before the Scan; a fine photo passes.
import { describe, expect, it } from "vitest";
import { grayFromRgba, photoIssue, photoStats } from "../src";
import { QUALITY_IMAGES } from "./quality-fixtures";

const issue = (name: string) => {
  const q = QUALITY_IMAGES.find((x) => x.name === name);
  if (!q) throw new Error(name);
  return photoIssue(photoStats(q.gray, q.width, q.height));
};

describe("photo quality", () => {
  it("names the one thing to fix", () => {
    expect(issue("sharp")).toBeNull();
    expect(issue("flat (blurry)")).toBe("blurry");
    expect(issue("dark")).toBe("dark");
    expect(issue("glare")).toBe("glare");
    // A dark panel with a lit display (the air fryer) is not "too dark".
    expect(issue("dark glass, bright display (fine)")).toBeNull();
  });
  it("reads canvas RGBA as gray", () => {
    expect(grayFromRgba([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])).toEqual([
      255, 0, 76.245,
    ]);
  });
});
