import { render } from "preact";
import { load } from "./load.ts";
import { Screen } from "./screen.tsx";
import { words } from "./words.ts";

const app = document.getElementById("app") as HTMLElement;
try {
  const { lesson, preview } = await load(app.dataset.pair ?? "", location.search);
  app.replaceChildren();
  render(<Screen lesson={lesson} preview={preview} />, app);
} catch (error) {
  console.error(error);
  app.replaceChildren();
  render(<p role="alert">{words.noCourse}</p>, app);
}
