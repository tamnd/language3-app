import { render } from "preact";
import { load } from "../load.ts";
import { words } from "../words.ts";
import { Screen } from "./screen.tsx";

performance.mark("code");
const app = document.getElementById("app") as HTMLElement;
try {
  const { lesson, preview } = await load(app.dataset.pair ?? "", location.search);
  performance.mark("course");
  app.replaceChildren();
  render(<Screen lesson={lesson} preview={preview} />, app);
  performance.mark("screen");
} catch (error) {
  console.error(error);
  app.replaceChildren();
  render(<p role="alert">{words.noCourse}</p>, app);
}
