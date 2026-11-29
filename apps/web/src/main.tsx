import { render } from "preact";
import { DeviceAi } from "./ai/availability";
import { createRemoteSettings } from "./ai/remote";
import { createAskCall } from "./ask/services";
import { bootstrapFirebase } from "./firebase/app";
import { idbStore } from "./store/panels";
import { firstVisit, loadSamples } from "./store/samples";
import { checkPhoto, preparePhoto, reusePhoto } from "./teach/photo";
import { createTeachServices } from "./teach/services";
import { learnSpot } from "./teach/learn";
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "@fontsource/atkinson-hyperlegible-next/800.css";
import "@fontsource/atkinson-hyperlegible-mono/500.css";
import "@fontsource/atkinson-hyperlegible-mono/700.css";
import "@fontsource/doto/800.css";
import "@fontsource/doto/900.css";
import "./ui/tokens.css";
import "./styles.css";
import { App } from "./ui/App";

const root = document.getElementById("app");
/** Dev server only (never in a build): ?cloud=1 forces the online Ask path, for measurements. */
const forceCloud = import.meta.env.DEV && new URLSearchParams(location.search).get("cloud") === "1";
if (root) {
  // No network on open: App Check tokens and Remote Config are fetched only when teaching.
  const fb = bootstrapFirebase();
  const services = createTeachServices(fb);
  const remote = createRemoteSettings(fb.app);
  const deviceAi = new DeviceAi();
  render(
    <App
      deps={{
        deviceAi,
        store: idbStore(),
        samples: () => loadSamples(),
        firstVisit,
        // Dev server only (never in a build): ?reset-demo offers "Reset demo state".
        resetDemo: import.meta.env.DEV && new URLSearchParams(location.search).has("reset-demo"),
        teach: {
          services,
          prepare: (f) => preparePhoto(f),
          reuse: (f) => reusePhoto(f),
          check: (b) => checkPhoto(b),
        },
        ask: {
          env: {
            call: createAskCall(fb),
            cloudCall: createAskCall(fb, "askFallback"),
            // Dev server only: ?cloud=1 answers in the cloud, as if on-device AI were missing.
            deviceReady: () => !forceCloud && deviceAi.isReady,
            deviceLoading: () => !forceCloud && deviceAi.isLoading,
            online: () => navigator.onLine,
            cloudEnabled: () => remote.cloudEnabled(),
            ruleToggles: () => remote.ruleToggles(),
          },
          // "Tap it on the photo": one look at a small square around the spot, never the photo.
          spot: (map, photo, at, fn, signal) => learnSpot(services, map, photo, at, fn, { signal }),
        },
      }}
    />,
    root,
  );
}
