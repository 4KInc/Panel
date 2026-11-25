import { render } from "preact";
import { DeviceAi } from "./ai/availability";
import { bootstrapFirebase } from "./firebase/app";
import { idbStore } from "./store/panels";
import { preparePhoto } from "./teach/photo";
import { createTeachServices } from "./teach/services";
import "./styles.css";
import { App } from "./ui/App";

const root = document.getElementById("app");
if (root) {
  // No network on open: App Check tokens and Remote Config are fetched only when teaching.
  const services = createTeachServices(bootstrapFirebase());
  render(
    <App
      deps={{
        deviceAi: new DeviceAi(),
        store: idbStore(),
        teach: { services, prepare: (f) => preparePhoto(f) },
      }}
    />,
    root,
  );
}
