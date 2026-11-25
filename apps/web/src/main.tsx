import { render } from "preact";
import { DeviceAi } from "./ai/availability";
import "./styles.css";
import { App } from "./ui/App";

const root = document.getElementById("app");
if (root) render(<App deps={{ deviceAi: new DeviceAi() }} />, root);
