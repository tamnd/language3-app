import { load } from "../load.ts";
import { words } from "../words.ts";
import { el } from "./el.ts";
import { SayInScreen } from "./screen.ts";

performance.mark("code");
const app = document.getElementById("app") as HTMLElement;
try {
  const { lesson, preview } = await load(app.dataset.pair ?? "", location.search);
  performance.mark("course");
  app.replaceChildren(Object.assign(new SayInScreen(), { lesson, preview }));
  performance.mark("screen");
} catch (error) {
  console.error(error);
  app.replaceChildren(el("p", { role: "alert" }, words.noCourse));
}
