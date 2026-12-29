import type { Lesson } from "../lesson.ts";
import { words } from "../words.ts";
import { el } from "./el.ts";
import { AnswerForm } from "./form.ts";
import { ResultBox } from "./result.ts";

export class SayInScreen extends HTMLElement {
  lesson!: Lesson;
  preview = false;
  readonly #count = el("p", { className: "count", id: "count" });
  readonly #bar = el("progress");
  readonly #title = el("h1", { id: "situation" });
  readonly #form = new AnswerForm();
  readonly #result = new ResultBox();
  readonly #next = el("button", { className: "main" }, words.next);
  readonly #failed = el("p", { role: "alert" });
  readonly #end = el("h1", {}, words.end);
  readonly #score = el("p");
  readonly #restart = el("button", { className: "main" }, words.restart);

  connectedCallback(): void {
    this.#bar.setAttribute("aria-labelledby", "count");
    this.#form.onCheck = (text) => this.#act(this.lesson.check(text));
    this.#form.onShow = () => this.#act(this.lesson.show());
    this.#next.onclick = this.#restart.onclick = () => this.#act(this.lesson.next());
    this.#update();
  }

  #act(saved: Promise<void> | void): void {
    saved?.catch(() => {
      this.#failed.textContent = words.notSaved;
    });
    this.#update();
    const { phase } = this.lesson.view;
    (phase === "end" ? this.#restart : phase === "done" ? this.#next : this.#form).focus();
  }

  #update(): void {
    const { view, course } = this.lesson;
    const top = this.preview ? [el("p", { className: "preview" }, words.preview)] : [];
    if (view.phase === "end") {
      this.#score.textContent = words.score(view.first, view.total);
      this.replaceChildren(...top, this.#end, this.#score, this.#restart, this.#failed);
      return;
    }
    this.#count.textContent = words.question(view.number, view.total);
    this.#bar.max = view.total;
    this.#bar.value = view.number - 1 + Number(view.phase === "done");
    this.#title.textContent = view.situation;
    this.#title.lang = course.source;
    this.#next.hidden = view.phase !== "done";
    const parts = [this.#count, this.#bar, this.#title, this.#form, this.#result, this.#next, this.#failed];
    // A second `replaceChildren` with the same parts would take the focus and the voice of the screen reader away.
    if (this.#form.parentNode !== this) this.replaceChildren(...top, ...parts);
    this.#form.update(this.lesson);
    this.#result.update(this.lesson);
  }
}
customElements.define("say-in-screen", SayInScreen);
