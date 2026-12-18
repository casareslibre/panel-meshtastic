import "./shims/process"; // tiene que ir primero
import { render } from "preact";
import { App } from "./ui/App";
import "./ui/styles.css";

render(<App />, document.getElementById("app")!);
