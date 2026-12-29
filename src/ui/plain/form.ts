import type { Lesson } from "../lesson.ts";
import { words } from "../words.ts";
import { el } from "./el.ts";

/** The input of the learner. It calls `onCheck` with the text, and `onShow` when the learner wants the answer. */
export class AnswerForm extends HTMLElement {
  onCheck: (text: string) => void = () => {};
  onShow: () => void = () => {};
  #number = 0;
  readonly #label = el("label", { htmlFor: "answer" });
  readonly #input = el("input", {
    id: "answer",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: false,
    enterKeyHint: "go",
  });

  connectedCallback(): void {
    if (this.firstChild) return;
    this.#input.setAttribute("aria-describedby", "situation");
    const show = el("button", { type: "button", onclick: () => this.onShow() }, words.show);
    const form = el("form", {}, this.#label, this.#input, el("button", { className: "main" }, words.check), show);
    form.onsubmit = (event) => {
      event.preventDefault();
      this.onCheck(this.#input.value);
    };
    this.append(form);
  }

  update({ view, course }: Lesson): void {
    this.hidden = view.phase === "done";
    this.#label.textContent = words.answer(course.name);
    this.#input.lang = course.target;
    if (this.#number !== view.number) this.#input.value = "";
    this.#number = view.number;
  }

  override focus(): void {
    this.#input.focus();
  }
}
customElements.define("answer-form", AnswerForm);
