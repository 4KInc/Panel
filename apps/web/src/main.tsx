import { render } from "preact";
import { DeviceAi } from "./ai/availability";
import { createModels, runRedFlagsOnDevice } from "./ai/hybrid";
import { bootstrapFirebase } from "./firebase/app";
import "./styles.css";
import { App, type AppDeps } from "./ui/App";

function createDeps(): AppDeps {
  const deviceAi = new DeviceAi();
  try {
    const { ai } = bootstrapFirebase();
    const models = createModels(ai);
    return { deviceAi, redFlags: (chunk) => runRedFlagsOnDevice(models, chunk) };
  } catch (error) {
    // Firebase couldn't start: the regex-only check still works, calmly.
    console.warn("[second-look] Firebase AI Logic is unavailable; using the limited check.", error);
    return { deviceAi, redFlags: null };
  }
}

const root = document.getElementById("app");
if (root) render(<App deps={createDeps()} />, root);
