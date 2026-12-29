import type { Lesson } from "../lesson.ts";
import type { Piece } from "../pieces.ts";
import { message, words } from "../words.ts";
import { el } from "./el.ts";

const sentence = (lang: string, pieces: Piece[]) =>
  el("p", { lang }, ...pieces.map(({ text, marked }) => (marked ? el("mark", {}, text) : text)));

/** The result of the last attempt. The element stays in the page, so that a screen reader says each change. */
export class ResultBox extends HTMLElement {
  update({ view, course }: Lesson): void {
    this.className = "result";
    this.role = "status";
    const said = message(view);
    if (!said) {
      this.replaceChildren();
      return;
    }
    const sign = el("span", { ariaHidden: "true" }, `${said.sign} `);
    const lines = [el("p", { className: "head" }, sign, said.head)];
    if (said.reason) lines.push(el("p", {}, said.reason));
    if (view.got.length) {
      lines.push(el("p", { className: "label" }, words.you), sentence(course.target, view.got));
    }
    if (view.want.length) {
      lines.push(el("p", { className: "label" }, words.right), sentence(course.target, view.want));
    }
    this.replaceChildren(...lines);
  }
}
customElements.define("result-box", ResultBox);
