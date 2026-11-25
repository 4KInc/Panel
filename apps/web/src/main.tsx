import { render } from "preact";
import { DeviceAi } from "./ai/availability";
import { createRemoteSettings } from "./ai/remote";
import { createAskCall } from "./ask/services";
import { bootstrapFirebase } from "./firebase/app";
import { idbStore } from "./store/panels";
import { preparePhoto, reusePhoto } from "./teach/photo";
import { createTeachServices } from "./teach/services";
import "./styles.css";
import { App } from "./ui/App";

const root = document.getElementById("app");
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
        teach: { services, prepare: (f) => preparePhoto(f), reuse: (f) => reusePhoto(f) },
        ask: {
          env: {
            call: createAskCall(fb),
            cloudCall: createAskCall(fb, "askFallback"),
            deviceReady: () => deviceAi.isReady,
            deviceLoading: () => deviceAi.isLoading,
            online: () => navigator.onLine,
            cloudEnabled: () => remote.cloudEnabled(),
            ruleToggles: () => remote.ruleToggles(),
          },
        },
      }}
    />,
    root,
  );
}
