import { useEffect, useState } from "preact/hooks";
import type { DeviceAi, DeviceAiState } from "../ai/availability";
import { StatusChip } from "./StatusChip";

export interface AppDeps {
  readonly deviceAi: DeviceAi;
}

/** Panel shell. Teach and Ask screens land Wednesday (docs/PLAN-PANEL.md). */
export function App({ deps }: { deps: AppDeps }) {
  const [state, setState] = useState<DeviceAiState>(deps.deviceAi.current);
  useEffect(() => {
    const off = deps.deviceAi.subscribe(setState);
    void deps.deviceAi.refresh();
    return off;
  }, [deps.deviceAi]);
  return (
    <main class="app">
      <header>
        <h1>Panel</h1>
        <p>Point, ask, press.</p>
      </header>
      <StatusChip state={state} onGetDeviceAi={() => void deps.deviceAi.download()} />
      <p>Work in progress: teaching an appliance and asking how to use it are coming next.</p>
    </main>
  );
}
