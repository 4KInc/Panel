// 5d: the Hosting config the deploy will use (firebase/firebase.json).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const cfg = JSON.parse(
  readFileSync(join(__dirname, "../../../firebase/firebase.json"), "utf8"),
) as {
  hosting: {
    public: string;
    rewrites: { source: string; destination: string }[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
};
const header = (source: string, key: string) =>
  cfg.hosting.headers.find((h) => h.source === source)?.headers.find((x) => x.key === key)?.value;
const csp = header("**", "Content-Security-Policy") ?? "";
const directive = (name: string) =>
  csp
    .split(";")
    .map((d) => d.trim().split(/\s+/))
    .find((d) => d[0] === name)
    ?.slice(1) ?? [];

describe("Hosting config", () => {
  it("serves the web build as a single-page app", () => {
    // Firebase only deploys a folder inside firebase/: the built app is copied to firebase/public.
    expect(cfg.hosting.public).toBe("public");
    expect(cfg.hosting.rewrites).toEqual([{ source: "**", destination: "/index.html" }]);
  });

  it("caches hashed assets for a year and never caches the page", () => {
    expect(header("/assets/**", "Cache-Control")).toMatch(/max-age=31536000, immutable/);
    expect(header("/index.html", "Cache-Control")).toBe("no-cache");
    expect(header("/", "Cache-Control")).toBe("no-cache");
  });

  it("CSP: only this site, AI Logic, App Check, Remote Config and reCAPTCHA", () => {
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("script-src")).toEqual([
      "'self'",
      "https://www.google.com/recaptcha/",
      "https://www.gstatic.com/recaptcha/",
    ]);
    const connect = directive("connect-src");
    for (const origin of [
      "https://firebasevertexai.googleapis.com",
      "https://content-firebaseappcheck.googleapis.com",
      "https://firebaseremoteconfig.googleapis.com",
      "https://firebaseinstallations.googleapis.com",
    ])
      expect(connect).toContain(origin);
    // Nothing broad, and no analytics.
    expect(csp).not.toMatch(/\*|googletagmanager|google-analytics|'unsafe-eval'/);
    expect(directive("object-src")).toEqual(["'none'"]);
    expect(directive("frame-ancestors")).toEqual(["'none'"]);
  });
});
