# Vision spike (throwaway)

Question: can on-device Gemini Nano in desktop Chrome read real photos well enough for
**Panel** (appliance control panel → button sequence) or **Under the Sink** (cleaner label →
product type + GHS pictograms)? Separate from the app; localhost only; nothing is deployed.

## Run

```sh
pnpm --filter vision-spike dev        # http://localhost:5174
```

1. Put photos in `photos/panel/*.jpg` + `photos/panel/goals.json` and `photos/sink/*.jpg` +
   `photos/sink/expected.json` (format in the brief). Photos are git-ignored.
2. In Chrome: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → Enabled, relaunch.
3. Open the page. If it says `downloadable`, click **Download on-device image model**.
4. Tick paths A/B (C only if `apps/web/.env.local` has `VITE_APPCHECK_DEBUG_TOKEN`; C sends photos
   to Google's cloud). **Run all** → review boxes → **Save RESULTS.md**.

Each photo is downscaled to ≤1024 px JPEG before any path. Latency covers session create + prompt
(Path A creates a fresh session per photo); the first call per path is reported separately.

## Step 1 — what the docs and the installed SDK say (checked 2026-11-23)

| Question                                      | Answer                                                                                                                                                                                                                                           | Source                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Firebase AI Logic web: image input on-device? | **Yes**, `ONLY_ON_DEVICE` and `PREFER_ON_DEVICE`. Pass `{ inlineData: { data: base64, mimeType } }` parts to `generateContent`.                                                                                                                  | [hybrid/web/get-started](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)                    |
| On-device MIME types                          | **JPEG and PNG only.** Confirmed in SDK source: `ChromeAdapterImpl.SUPPORTED_MIME_TYPES = ['image/jpeg','image/png']`. Other types: `PREFER_ON_DEVICE` falls back to cloud; `ONLY_ON_DEVICE` throws.                                             | same + `@firebase/ai` 3.1.0                                                                                   |
| On-device limits                              | 9,216 tokens total. No per-image size/count/resolution limit is published.                                                                                                                                                                       | same                                                                                                          |
| Cloud limits (Path C)                         | 20 MB total request; png/jpeg/webp; images scaled to ≤3072×3072.                                                                                                                                                                                 | [analyze-images](https://firebase.google.com/docs/ai-logic/analyze-images)                                    |
| How the SDK sends the image to Chrome         | Decodes the base64 via a local `data:` URL → `createImageBitmap` → `{type:"image", value: ImageBitmap}`. No network.                                                                                                                             | SDK source                                                                                                    |
| Structured output + image on-device           | `onDeviceParams.promptOptions.responseConstraint` exists, but no doc says it works **with** images. **Unverified — the spike measures it.**                                                                                                      | [generate-structured-output](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output) |
| Prompt API multimodal                         | `create()`/`availability()` need `expectedInputs: [{type:"text",languages:["en"]},{type:"image"}]`. Message: `{role:"user", content:[{type:"text",value},{type:"image",value}]}`. Accepts Blob, ImageBitmap, img, canvas, ImageData, VideoFrame… | [prompt-api](https://developer.chrome.com/docs/ai/prompt-api)                                                 |
| Flag / version                                | Firebase says Chrome 139+ and `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` = Enabled. Chrome's page lists web shipping at Chrome 148 and mentions no flag. **Unclear whether the flag is still needed — enable it to be safe.** | both above                                                                                                    |
| Hardware                                      | macOS 13+, 22 GB free disk, GPU >4 GB VRAM or 16 GB RAM + 4 cores.                                                                                                                                                                               | [get-started](https://developer.chrome.com/docs/ai/get-started)                                               |

### Gotchas found in the SDK (firebase 13.4.0)

- **An `ONLY_ON_DEVICE` model built when `window.LanguageModel` doesn't exist silently calls the
  cloud.** The SDK only attaches its on-device adapter if the Prompt API is present at
  `getGenerativeModel()` time. Path B therefore refuses to run without the Prompt API, and also
  checks `inferenceSource === "on_device"` on each response.
- `inferenceSource` is lowercase (`"on_device"`), not `ON_DEVICE` as the docs say.
- Parts need a `type` discriminator in this SDK's types (`{type:"text", text}`,
  `{type:"inlineData", inlineData}`), unlike the docs' examples.
