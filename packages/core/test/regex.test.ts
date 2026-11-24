// All examples are fictional (555-01xx numbers, .test websites).
import { describe, expect, it } from "vitest";
import {
  formatPhoneForDisplay,
  detectFlags,
  detectRequestType,
  extractLinks,
  extractPhones,
  scanMessage,
  toRegistrableDomain,
} from "../src/regex";
import { findOrgMentions, matchOrgKey, normaliseOrgText } from "../src/orgs";

describe("extractPhones", () => {
  it.each([
    ["Call (202) 555-0143 now", "+12025550143"],
    ["call 1-800-555-0199", "+18005550199"],
    ["Ring 312.555.0172 today", "+13125550172"],
    ["Text +1 415 555 0110", "+14155550110"],
    ["Please call 2025550143 to confirm", "+12025550143"],
    ["Questions about your order? Call 202-555-0143", "+12025550143"],
    ["If you did not place this order call 202-555-0143", "+12025550143"],
    ["International: +44 20 7946 0958", "+442079460958"],
  ])("finds %s", (text, e164) => {
    expect(extractPhones(text)).toEqual([e164]);
  });

  it.each([
    ["Account number 2025550143 is locked"],
    ["Your card ending 4821 was charged"],
    ["Order 2025550143 shipped"],
    ["Ref: 202-555-0143"],
    ["2025550143"],
    ["Card 4111 1111 1111 1111 was charged"],
    ["Code 482913"],
    ["Call about account 2025550143"],
  ])("rejects %s", (text) => {
    expect(extractPhones(text)).toEqual([]);
  });

  it("does not let an earlier sentence's account word block a later phone", () => {
    expect(extractPhones("Your code is 482913. Call 202-555-0143.")).toEqual(["+12025550143"]);
  });

  it("deduplicates and caps at 5", () => {
    const many = [
      "202-555-0143",
      "202-555-0143",
      "202-555-0144",
      "202-555-0145",
      "202-555-0146",
      "202-555-0147",
      "202-555-0148",
    ];
    expect(extractPhones(`Call ${many.join(" or ")}`)).toHaveLength(5);
  });
});

describe("formatPhoneForDisplay", () => {
  it("formats US numbers nationally and others internationally", () => {
    expect(formatPhoneForDisplay("+12025550143")).toBe("(202) 555-0143");
    expect(formatPhoneForDisplay("+442079460958")).toBe("+44 20 7946 0958");
    expect(formatPhoneForDisplay("not a number")).toBe("not a number");
  });
});

describe("links and domains", () => {
  it("extracts scheme, www and bare links, trimming trailing punctuation", () => {
    expect(extractLinks("Go to https://a.test/x?y=1, or www.b.test. Or c-d.test!")).toEqual([
      "https://a.test/x?y=1",
      "www.b.test",
      "c-d.test",
    ]);
  });

  it("does not treat email addresses as links", () => {
    expect(extractLinks("Write to jane.doe@mailbox.test today")).toEqual([]);
  });

  it.each([
    ["https://login.secure.example.co.uk/path?q=1", "example.co.uk"],
    ["www.Prize-Claim.TEST/win", "prize-claim.test"],
    ["usps-redelivery.com", "usps-redelivery.com"],
    ["http://sub.bank-alerts.test", "bank-alerts.test"],
  ])("%s → %s", (link, domain) => {
    expect(toRegistrableDomain(link)).toBe(domain);
  });

  it.each([
    ["http://192.168.0.5/login"],
    ["invoice.zip"],
    ["statement.pdf"],
    ["notatld.qqqzzz"],
    ["http://localhost/x"],
  ])("drops %s", (link) => {
    expect(toRegistrableDomain(link)).toBeNull();
  });

  it("keeps .zip when written with a scheme", () => {
    expect(toRegistrableDomain("https://files.example.zip")).toBe("example.zip");
  });
});

describe("hints", () => {
  it("detects request type by priority", () => {
    expect(detectRequestType("Pay the fee with Google Play cards")).toBe("GIFT_CARD");
    expect(detectRequestType("Please read me the code we sent")).toBe("CODE_OR_PASSWORD");
    expect(detectRequestType("Install AnyDesk so we can help")).toBe("REMOTE_ACCESS");
    expect(detectRequestType("Your appointment is on Tuesday")).toBeNull();
  });

  it("detects flags", () => {
    expect(detectFlags("URGENT: your account is suspended. Don't tell anyone.")).toEqual([
      "URGENCY",
      "THREAT",
      "SECRECY",
    ]);
    expect(detectFlags("Grandma, it's me, I need bail money")).toContain("FAMILY_EMERGENCY");
    expect(detectFlags("See you at lunch")).toEqual([]);
  });

  it("scanMessage combines everything", () => {
    const scan = scanMessage(
      "USPS: parcel held. Pay $1.99 at usps-fee.test or call 202-555-0143 immediately.",
    );
    expect(scan.phones).toEqual(["+12025550143"]);
    expect(scan.domains).toEqual(["usps-fee.test"]);
    expect(scan.orgHints).toEqual(["usps"]);
    expect(scan.requestTypeHint).toBe("PAYMENT");
    expect(scan.flagHints).toContain("URGENCY");
  });
});

describe("orgs", () => {
  it("maps claimed organisation text to allow-listed keys", () => {
    expect(matchOrgKey("USPS Delivery Team")).toBe("usps");
    expect(matchOrgKey("Bank of America Fraud Dept.")).toBe("bank_of_america");
    expect(matchOrgKey("E-ZPass Toll Services")).toBe("ezpass");
    expect(matchOrgKey("Margaret Whitcombe")).toBeNull();
    expect(matchOrgKey("")).toBeNull();
    expect(matchOrgKey("!!!")).toBeNull();
    expect(matchOrgKey(null)).toBeNull();
  });

  it("does not match aliases inside other words", () => {
    expect(matchOrgKey("pineapple farm")).toBeNull();
    expect(findOrgMentions("The chased car")).toEqual([]);
  });

  it("normalises text", () => {
    expect(normaliseOrgText("  Wells   FARGO™ <b>  ")).toBe("wells fargo b");
  });
});
