import { render } from "preact";
import { load } from "./load.ts";
import { Screen } from "./screen.tsx";

const app = document.getElementById("app") as HTMLElement;
try {
  const loaded = await load(app.dataset.pair ?? "", location.search);
  app.replaceChildren();
  render(<Screen {...loaded} />, app);
} catch (error) {
  console.error(error);
  app.replaceChildren();
  // The words of the screen can be a part of what did not load, so this text is in the page.
  render(<p role="alert">{app.dataset.fault}</p>, app);
}
