// 2f: a label in another language is shown as printed plus its meaning, and read aloud by meaning.
// 2g: a goal the appliance can't do says so (no invented control, no stand-in), on the Dutch washer.
import { describe, expect, it } from "vitest";
import { answerGoal, CANT_LINE, spokenWords, type AskJson } from "../src";
import { nlWasherLock } from "./printed-fixtures";

function fakeAsk(answers: unknown[]): AskJson {
  return async () => {
    const next = answers.shift();
    if (next === undefined) throw new Error("no more fake answers");
    return JSON.stringify(next);
  };
}

describe("Dutch labels and goals the washer can't do", () => {
  it("printed text plus meaning on screen; the meaning read aloud", async () => {
    const a = await answerGoal(
      nlWasherLock,
      "start the wash",
      fakeAsk([{ recipeId: "none" }, { steps: [{ controlId: "start", action: "press" }] }]),
    );
    expect(a.words[0]).toBe("Press Start Bijvullen (Start Reload)");
    expect(spokenWords(nlWasherLock, a)[0]).toMatch(/^Press Start Reload \(the button marked /);
  });

  it("'make toast' answered with only Start: can't do that, no steps", async () => {
    const a = await answerGoal(
      nlWasherLock,
      "make toast",
      fakeAsk([{ recipeId: "none" }, { steps: [{ controlId: "start", action: "press" }] }]),
    );
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).toBe("cant");
    expect(a.words).toContain(CANT_LINE);
  });

  it("a made-up button is never shown: the answer is dropped, not guessed", async () => {
    const a = await answerGoal(
      nlWasherLock,
      "make toast",
      fakeAsk([
        { recipeId: "none" },
        {
          steps: [
            { controlId: "toast_button", action: "press" },
            { controlId: "start", action: "press" },
          ],
        },
      ]),
    );
    expect(a.steps).toEqual([]);
    expect(a.noAnswer).not.toBeNull();
    expect(a.words.join(" ")).not.toMatch(/toast|Bijvullen/i);
  });
});
