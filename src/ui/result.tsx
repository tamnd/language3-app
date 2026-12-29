import type { StepView } from "../player/index.ts";
import { New, Own, Pieces } from "./text.tsx";
import { message, t } from "./words.ts";

/** The result of the last attempt. The element stays in the page, so that a screen reader says each change. */
export function ResultBox({ view }: { view: StepView }) {
  const said = message(view);
  const { exercise: e, got, want, phase, result } = view;
  // The right option also has a sign. This line is for a learner who does not see it.
  const option = phase === "done" && result?.verdict !== "right" && "options" in e ? e.options[e.answer] : undefined;
  const reading = e.type === "script-type" && e.ask === "reading";
  return (
    <div class="result" role="status">
      {said && (
        <>
          <p class="head">
            <span aria-hidden="true">{said.sign} </span>
            {said.head}
          </p>
          {said.reason && <p>{said.reason}</p>}
          {got.length > 0 && (
            <>
              <p class="label">{t("wrote")}</p>
              <Pieces of={got} reading={reading} />
            </>
          )}
          {want.length > 0 && (
            <>
              <p class="label">{t("rightAnswer")}</p>
              <Pieces of={want} reading={reading} />
            </>
          )}
          {option && (
            <p>
              {t("rightAnswer")} <Option type={e.type} ask={"ask" in e ? e.ask : undefined} text={option} />
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** The text of an option, in its own language. The name of a tone or of a person has no sure language. */
export function Option({ type, ask, text }: { type: string; ask: string | undefined; text: string }) {
  if (type === "pair") return <New>{text}</New>;
  if (type === "script-pick") return <New reading={ask === "reading"}>{text}</New>;
  if (type === "tone") return <bdi>{text}</bdi>;
  if (ask === "who") return <bdi>{text.charAt(0).toUpperCase() + text.slice(1)}</bdi>;
  return <Own>{text}</Own>;
}
