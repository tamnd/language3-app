import { useRef, useState } from "preact/hooks";
import { prepare } from "../check.ts";
import type { Change, Dictation, Gap, SayIn, ScriptType, Tiles } from "../exercises/index.ts";
import type { StepView } from "../player/index.ts";
import { Letters, useLetters } from "./letters.tsx";
import { Listen } from "./listen.tsx";
import { useStage } from "./stage.ts";
import { langOf, New, Own, Readings, Sign } from "./text.tsx";
import { t } from "./words.ts";

/** The learner types the answer. */
export function Write({ view, exercise: e }: { view: StepView; exercise: Gap | Change | SayIn | ScriptType }) {
  return (
    <>
      <div id="given" class="given">
        {e.type === "say-in" && (
          <p>
            <Own>{e.situation}</Own>
          </p>
        )}
        {e.type === "script-type" && <Sign of={e} />}
        {e.type === "gap" && <GapText exercise={e} />}
        {e.type === "change" && <ChangeText exercise={e} />}
      </div>
      <Form view={view} given />
    </>
  );
}

const Label = ({ children }: { children: string }) => <span class="label">{children} </span>;

function GapText({ exercise: e }: { exercise: Gap }) {
  const { course } = useStage().player;
  return (
    <>
      <p lang={course.target} dir="auto" class="new">
        {e.before} <span aria-hidden="true">____</span>
        <span class="hidden" lang={course.source}>
          {t("blank")}
        </span>{" "}
        {e.after}
      </p>
      <p>
        <Label>{t("meaning")}</Label>
        <Own>{e.meaning}</Own>
      </p>
      {e.gloss && (
        <p>
          <Label>{t("missing")}</Label>
          <Own>{e.gloss}</Own>
        </p>
      )}
      {e.base && (
        <p>
          <Label>{t("listed")}</Label>
          <New>{e.base}</New>
        </p>
      )}
    </>
  );
}

function ChangeText({ exercise: e }: { exercise: Change }) {
  return (
    <>
      <p>
        <Label>{t("sentence")}</Label>
        <New>{e.from.text}</New>
        <Readings of={e.from.readings} />
        <span class="reading">
          <Own>{e.from.meaning}</Own>
        </span>
      </p>
      {e.swap && (
        <>
          <p>
            <Label>{t("out")}</Label>
            <New>{e.swap.out}</New>
          </p>
          <p>
            <Label>{t("into")}</Label>
            <Own>{e.swap.in.join(", ")}</Own>
          </p>
        </>
      )}
      <p>
        <Label>{t("newMeaning")}</Label>
        <Own>{e.want}</Own>
      </p>
    </>
  );
}

/** The field for an answer, with the letters that the keyboard does not have. `given` says if there is a text to read. */
function Form({ view, given }: { view: StepView; given: boolean }) {
  const { player, act } = useStage();
  const { course } = player;
  const { exercise: e } = view;
  /** The reading that the exercise asks for. */
  const reading = e.type === "script-type" && e.ask === "reading" ? e.reading : undefined;
  const language = reading === undefined ? course.name : (course.readings?.[reading] ?? reading);
  const lang =
    e.type === "script-type" && reading ? langOf(course.target, e.word.readings[reading] ?? "") : course.target;
  const input = useRef<HTMLInputElement>(null);
  /** The key Enter that ends a word of an input method is not an answer. */
  const composing = useRef(false);
  const submit = (event: Event) => {
    event.preventDefault();
    if (!composing.current) act(player.write(input.current?.value ?? ""));
  };
  const key = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.isComposing || event.keyCode === 229)) return;
    composing.current = true;
    setTimeout(() => {
      composing.current = false;
    });
  };
  return (
    <form hidden={view.phase === "done"} onSubmit={submit}>
      <label for="answer">{t("answer", { language })}</label>
      <input
        id="answer"
        ref={input}
        lang={lang}
        dir="auto"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck={false}
        enterkeyhint="go"
        aria-describedby={given ? "task given" : "task"}
        onKeyDown={key}
      />
      <Letters input={input} exercise={e} />
      <button type="submit" class="main">
        {t("check")}
      </button>
      <button type="button" onClick={() => act(player.show())}>
        {t("show")}
      </button>
    </form>
  );
}

/** The learner puts words in order, or types the sentence. */
export function Build({ view, exercise: e }: { view: StepView; exercise: Tiles | Dictation }) {
  const letters = useLetters();
  // To type is better training, but a learner with no keyboard for the language must not start with it.
  const [typed, setTyped] = useState(e.type === "dictation" && !letters.needsKeyboard && !view.given.length);
  const box = useRef<HTMLDivElement>(null);
  const change = () => {
    setTyped(!typed);
    // The field or the first tile takes the focus after the draw.
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("input, .bank button:not(.used)")?.focus());
  };
  return (
    <div ref={box}>
      {e.type === "dictation" ? (
        <Listen main clip={e.sentence.clip} />
      ) : (
        <div id="given" class="given">
          <p>
            <Own>{e.meaning}</Own>
          </p>
        </div>
      )}
      {typed ? (
        <Form view={view} given={e.type === "tiles"} />
      ) : (
        view.phase !== "done" && <Bank view={view} exercise={e} />
      )}
      {view.phase !== "done" && (
        <button type="button" class="small" onClick={change}>
          {typed ? t("tiled") : t("typed")}
        </button>
      )}
    </div>
  );
}

function Bank({ view, exercise: e }: { view: StepView; exercise: Tiles | Dictation }) {
  const { player, act } = useStage();
  const { gap } = prepare(player.course).language;
  /** The places of the tiles in the order of the learner. */
  const [order, setOrder] = useState(view.given);
  const box = useRef<HTMLDivElement>(null);
  const focus = (selector: string) => {
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) box.current?.querySelector<HTMLElement>(selector)?.focus();
    });
  };
  const put = (tile: number) => {
    setOrder([...order, tile]);
    // The tile that had the focus is gone, so the next one takes it.
    const next = e.tiles.findIndex((_, i) => i > tile && !order.includes(i));
    focus(next < 0 && order.length + 1 === e.tiles.length ? ".main" : `[data-tile="${next}"], .bank button:not(.used)`);
  };
  const back = (tile: number) => {
    setOrder(order.filter((i) => i !== tile));
    focus(`[data-tile="${tile}"]`);
  };
  return (
    <div ref={box}>
      <p class="note">{t("order")}</p>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form, and these are buttons. */}
      <div class="built" role="group" aria-label={t("yours")}>
        {order.map((tile) => (
          <button key={tile} type="button" onClick={() => back(tile)}>
            <New>{e.tiles[tile] ?? ""}</New>
          </button>
        ))}
      </div>
      <p class="hidden" role="log" aria-atomic="true" aria-label={t("yours")}>
        {order.length ? <New>{order.map((i) => e.tiles[i]).join(gap)}</New> : t("nothing")}
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form, and these are buttons. */}
      <div class="bank" role="group" aria-label={t("words")}>
        {e.tiles.map((text, tile) => (
          <button
            key={tile}
            type="button"
            data-tile={tile}
            class={order.includes(tile) ? "used" : ""}
            onClick={() => put(tile)}
          >
            <New>{text}</New>
          </button>
        ))}
      </div>
      <button
        type="button"
        class="main"
        aria-disabled={!order.length}
        onClick={() => order.length && act(player.build(order))}
      >
        {t("check")}
      </button>
      <button type="button" onClick={() => act(player.show())}>
        {t("show")}
      </button>
    </div>
  );
}
