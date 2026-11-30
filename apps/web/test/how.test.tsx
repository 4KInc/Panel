// The ⓘ on Home: "How it works" opens as a sheet, takes focus, and gives it back when closed.
import { fireEvent, render, screen } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { HowItWorks } from "../src/ui/Home";

describe("How it works", () => {
  it("opens, moves focus to its heading, and returns focus to the button when closed", async () => {
    render(<HowItWorks />);
    const opener = screen.getByRole("button", { name: /how it works/i });
    expect(opener.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    const heading = await screen.findByRole("heading", { level: 3 });
    expect(document.activeElement).toBe(heading);
    expect(document.getElementById("how-it-works")?.querySelectorAll("p").length).toBe(3);

    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(document.getElementById("how-it-works")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
