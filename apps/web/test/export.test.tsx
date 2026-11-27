// 6c: "Save as a file" — one saved panel as JSON with the photo embedded, for the Android importer.
import { cleanup, render, screen } from "@testing-library/preact";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXPORT_FORMAT,
  exportFileName,
  exportPanel,
  parsePanelExport,
} from "../src/store/exportPanel";
import { Ask } from "../src/ui/Ask";
import { fakeAsk, madeUpMap } from "./fakes";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x10, 0x80, 0xfe]);
const panel = {
  id: "p1",
  name: "Kitchen microwave",
  map: madeUpMap(),
  photo: new Blob([bytes], { type: "image/jpeg" }),
  tasks: ["reheat coffee"],
  recipes: "ready" as const,
  createdAt: 1,
  updatedAt: 2,
  corrections: { byLabel: {} } as never,
};

describe("export panel", () => {
  it("round-trips the map, tasks, corrections and the exact photo bytes", async () => {
    const blob = await exportPanel(panel);
    expect(blob.type).toBe("application/json");
    const text = await blob.text();
    const raw = JSON.parse(text) as Record<string, unknown>;
    expect(raw["format"]).toBe(EXPORT_FORMAT);
    expect(raw["version"]).toBe(1);
    expect(raw["id"]).toBeUndefined(); // the importer makes its own id
    const back = parsePanelExport(text);
    expect(back.name).toBe("Kitchen microwave");
    expect(back.map).toEqual(panel.map);
    expect(back.tasks).toEqual(["reheat coffee"]);
    expect(back.corrections).toEqual(panel.corrections);
    expect(back.photo.type).toBe("image/jpeg");
    expect(new Uint8Array(await back.photo.arrayBuffer())).toEqual(bytes);
  });

  it("rejects other files", () => {
    expect(() => parsePanelExport(JSON.stringify({ format: "x", version: 1 }))).toThrow(
      "Not a Panel export file",
    );
  });

  it("names the file after the panel", () => {
    expect(exportFileName("Kitchen microwave")).toBe("kitchen-microwave.panel.json");
    expect(exportFileName("°C/°F!!")).toBe("c-f.panel.json");
    expect(exportFileName("   ")).toBe("panel.panel.json");
  });

  it("the Ask screen's Save as a file button downloads the file", async () => {
    const urls: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((b) => {
      urls.push(b as Blob);
      return "blob:x";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    render(
      <Ask
        panel={panel}
        deps={fakeAsk()}
        onBack={() => undefined}
        onRename={() => undefined}
        onDelete={() => undefined}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "More options" }));
    await user.click(screen.getByRole("button", { name: "Save as a file" }));
    await vi.waitFor(() => expect(clicked).toEqual(["kitchen-microwave.panel.json"]));
    const file = urls.find((b) => b.type === "application/json");
    expect(file).toBeDefined();
    expect((JSON.parse((await file?.text()) ?? "{}") as { name: string }).name).toBe(
      "Kitchen microwave",
    );
  });
});
