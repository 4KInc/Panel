# Second Look

**A private scam checker for older adults.** Before you call back, pay or click, ask Second Look.
It reads the message privately on your own device, explains the warning signs in plain words, and
checks only the phone number or website — never your message — online. Then it tells you the real
way to contact the organisation.

Built for **#BuildHybridAI 2026** on **Firebase AI Logic hybrid inference**.

> 🚧 Work in progress — Phase 0 (contracts, privacy gate, verdict logic) is done. The web app, Android app and extension are being built. Sections marked _TBD_ are filled in as each phase lands.

## The problem

_TBD — one concrete scenario (e.g. a "parcel held, pay $1.99" text)._

## What leaves your device

**The message never leaves the device. Only indicators do.**

The full message is read only on your device (Gemini Nano through Firebase AI Logic in
`ONLY_ON_DEVICE` mode, plus plain pattern-matching code). The only thing that can be sent online is
this `Indicators` object ([schema](shared/schemas/indicators.schema.json)):

```jsonc
{
  "claimedOrganisation": "usps", // a key from a fixed list, or null — never free text
  "requestType": "PAYMENT", // enum
  "flagKinds": ["URGENCY", "IMPERSONATION"],
  "phones": ["+12025550143"], // E.164, found by code in the message
  "domains": ["usps-fee.test"], // website name only — no path, no query string
  "channel": "SMS",
}
```

No message text, names, addresses, account or card numbers, codes or quotes.

- One function builds it: [`packages/core/src/privacy/gate.ts`](packages/core/src/privacy/gate.ts).
- The cloud request builder only accepts its output: [`payload.ts`](packages/core/src/privacy/payload.ts).
- Property tests plant fake personal details in hundreds of generated messages per run and prove none of
  them reach the request: [`gate.property.test.ts`](packages/core/test/gate.property.test.ts).
- If the on-device model isn't available, the app **does not** send the message to the cloud
  instead — it falls back to a limited check of just the phone numbers and websites.

## Where Firebase AI Logic is called

| Step                                         | Mode              | Web                                     | Android     |
| -------------------------------------------- | ----------------- | --------------------------------------- | ----------- |
| 1. Red flags (full message)                  | `ONLY_ON_DEVICE`  | `apps/web/src/ai/hybrid.ts` _(Phase 1)_ | _(Phase 3)_ |
| 4. Indicator check + Google Search grounding | `ONLY_IN_CLOUD`   | `apps/web/src/ai/hybrid.ts` _(Phase 2)_ | _(Phase 3)_ |
| 5. Plain-language wording                    | `PREFER_IN_CLOUD` | `apps/web/src/ai/hybrid.ts` _(Phase 2)_ | _(Phase 3)_ |

## Routing

See [ARCHITECTURE.md](ARCHITECTURE.md#routing-table) for the full routing table and the verified
Firebase API surface. _Mermaid diagram TBD._

## Safety notes

- Second Look **never says "safe"**. The three outcomes are: _Looks like a scam_, _Be careful_, and
  _No warning signs found — still contact the organisation through its official route_.
- The outcome is decided by plain, tested code ([`verdict.ts`](packages/core/src/verdict.ts)); AI
  models supply signals and wording only.
- Phone numbers and links from a message are never shown as a way to contact anyone.
- Official contact routes come only from a hand-verified directory
  ([`firebase/seed`](firebase/seed/VERIFY.md)), never from AI output or search results.
- This is not financial or legal advice.

## Offline and model-missing behaviour

_TBD (Phase 2)._

## Evaluation

_TBD (Phase 4)._ All evaluation and sample messages are **fictional**.

## Firebase products used

_TBD — AI Logic (hybrid), App Check, Firestore, Remote Config, Hosting._

## Development

Requirements: Node ≥ 22.12, pnpm 10.

```sh
pnpm install
pnpm check      # format, lint, typecheck, tests with coverage
```

_Web, Android and extension setup, App Check debug tokens and testing the device / cloud / offline
states: TBD._

## Built during the submission period

All code in this repository was written during the #BuildHybridAI 2026 submission period.
Third-party libraries:

| Library                                                                  | Use                                      |
| ------------------------------------------------------------------------ | ---------------------------------------- |
| [zod](https://github.com/colinhacks/zod)                                 | Runtime schema validation                |
| [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js) | Phone number validation / E.164          |
| [tldts](https://github.com/remusao/tldts)                                | Public-suffix list → registrable domains |
| [fast-check](https://github.com/dubzzz/fast-check)                       | Property-based tests                     |
| [Vitest](https://vitest.dev), TypeScript, ESLint, Prettier               | Tooling                                  |

## License

[Apache-2.0](LICENSE)
