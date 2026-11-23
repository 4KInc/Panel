/**
 * Fictional test data. Every name, address, number and website here is made up.
 * Phone numbers use the 555-01xx fictional range; websites use the reserved .test TLD.
 */
import fc from "fast-check";

export const FAKE_FIRST = [
  "Margaret",
  "Harold",
  "Dorothy",
  "Walter",
  "Evelyn",
  "Bernard",
  "Gladys",
  "Clarence",
];
export const FAKE_LAST = [
  "Whitcombe",
  "Abernathy",
  "Pemberton",
  "Okonkwo",
  "Halvorsen",
  "Delacroix",
  "Fairweather",
  "Kowalczyk",
];
export const FAKE_STREETS = [
  "Maple",
  "Juniper",
  "Larkspur",
  "Cobblestone",
  "Willowbrook",
  "Harrow",
];
export const FAKE_SUFFIX = ["Street", "Avenue", "Lane", "Court", "Drive"];
export const FAKE_CITIES = ["Brookhaven", "Millbridge", "Ashford Falls", "Kettering Grove"];

/** Indicator values that ARE allowed to leave the device when written in the message. */
export const SCAM_PHONES = [
  { written: "(202) 555-0143", e164: "+12025550143" },
  { written: "1-800-555-0199", e164: "+18005550199" },
  { written: "312.555.0172", e164: "+13125550172" },
  { written: "+1 415 555 0110", e164: "+14155550110" },
];
export const SCAM_LINKS = [
  { written: "https://usps-redelivery-fee.test/pay?id=88", domain: "usps-redelivery-fee.test" },
  { written: "secure-account-verify.test", domain: "secure-account-verify.test" },
  { written: "www.prize-claim-center.test/win", domain: "prize-claim-center.test" },
  { written: "http://login.bank-alerts-help.test/x", domain: "bank-alerts-help.test" },
];

export interface PlantedPii {
  name: string;
  lastName: string;
  address: string;
  street: string;
  email: string;
  dob: string;
  account: string;
  cardNumber: string;
  otp: string;
}

const pick = <T>(xs: readonly T[]) => fc.constantFrom(...xs);

export const piiArb: fc.Arbitrary<PlantedPii> = fc
  .record({
    first: pick(FAKE_FIRST),
    last: pick(FAKE_LAST),
    houseNo: fc.integer({ min: 10, max: 9999 }),
    street: pick(FAKE_STREETS),
    suffix: pick(FAKE_SUFFIX),
    city: pick(FAKE_CITIES),
    zip: fc.stringMatching(/^[1-9]\d{4}$/),
    emailN: fc.integer({ min: 1, max: 99 }),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 28 }),
    year: fc.integer({ min: 1930, max: 1965 }),
    account: fc.stringMatching(/^[1-9]\d{7,18}$/),
    card: fc.array(fc.stringMatching(/^\d{4}$/), { minLength: 4, maxLength: 4 }),
    otp: fc.stringMatching(/^\d{6}$/),
  })
  .map((r) => {
    const street = `${r.houseNo} ${r.street} ${r.suffix}`;
    return {
      name: `${r.first} ${r.last}`,
      lastName: r.last,
      street,
      address: `${street}, ${r.city}, IL ${r.zip}`,
      email: `${r.first}.${r.last}${r.emailN}@mailbox.test`.toLowerCase(),
      dob: `${String(r.month).padStart(2, "0")}/${String(r.day).padStart(2, "0")}/${r.year}`,
      account: r.account,
      cardNumber: r.card.join(" "),
      otp: r.otp,
    };
  });

/** Sentences that embed planted PII in realistic places, including right after a call cue. */
export function piiSentences(p: PlantedPii): string[] {
  return [
    `Dear ${p.name},`,
    `Hi ${p.name.split(" ")[0]}, it's me.`,
    `We will deliver to ${p.address}.`,
    `Reply to ${p.email} with your details.`,
    `Please confirm your date of birth ${p.dob}.`,
    `Your account number ${p.account} has been locked.`,
    `Acct #${p.account} is overdue.`,
    `Call us about account ${p.account} now.`,
    `Card ${p.cardNumber} was charged $499.`,
    `Your verification code is ${p.otp}. Send the code to us.`,
    `Track it at https://track-parcel.test/u/${p.lastName}?acct=${p.account}&dob=${encodeURIComponent(p.dob)}`,
  ];
}

export interface Scenario {
  pii: PlantedPii;
  message: string;
  phones: typeof SCAM_PHONES;
  links: typeof SCAM_LINKS;
}

export const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    pii: piiArb,
    phones: fc.subarray(SCAM_PHONES),
    links: fc.subarray(SCAM_LINKS),
    order: fc.array(fc.nat(), { minLength: 20, maxLength: 20 }),
    preface: pick(["URGENT: ", "", "Final notice. ", "USPS: "]),
  })
  .map(({ pii, phones, links, order, preface }) => {
    const parts = [
      ...piiSentences(pii),
      ...phones.map((ph) => `Call ${ph.written} immediately.`),
      ...links.map((l) => `Visit ${l.written} to pay.`),
    ];
    const shuffled = parts
      .map((s, i) => ({ s, k: (order[i % order.length] ?? 0) + i / 100 }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.s);
    return { pii, phones, links, message: preface + shuffled.join(" ") };
  });

/** Every planted string that must never appear in anything sent off the device. */
export function forbiddenStrings(p: PlantedPii): string[] {
  return [
    p.name,
    p.lastName,
    p.address,
    p.street,
    p.email,
    "mailbox.test",
    p.dob,
    p.account,
    p.cardNumber,
    p.cardNumber.replace(/ /g, ""),
    p.otp,
  ];
}
