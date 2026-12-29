import type { HearPick, Pair, ScriptPick, StoryAsk, Tone } from "../exercises/index.ts";
import type { StepView } from "../player/index.ts";
import { Listen, VoiceNote } from "./listen.tsx";
import { Option } from "./result.tsx";
import { useStage } from "./stage.ts";
import { New, nameOf, Own, Readings, Sign } from "./text.tsx";
import { t } from "./words.ts";

/** The learner presses one of some options, and the press is the answer. */
export function Choice({
  view,
  exercise: e,
}: {
  view: StepView;
  exercise: ScriptPick | Pair | Tone | HearPick | StoryAsk;
}) {
  const { player, act } = useStage();
  const done = view.phase === "done";
  return (
    <>
      {e.type === "story-ask" ? (
        <Story exercise={e} done={done} />
      ) : e.type === "script-pick" ? (
        <div class="given">
          <Sign of={e} />
        </div>
      ) : (
        <Listen main clip={e.type === "hear-pick" ? e.sentence.clip : e.clip} />
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form, and here each press is an answer. */}
      <div class="options" role="group" aria-label={t("options")}>
        {e.options.map((text, at) => {
          const wrong = view.wrong.includes(at);
          const right = done && at === e.answer;
          return (
            <button
              key={text}
              type="button"
              aria-disabled={done || wrong}
              class={right ? "right" : wrong ? "wrong" : ""}
              onClick={() => !done && !wrong && act(player.pick(at))}
            >
              {right && <span aria-hidden="true">{"\u2713 "}</span>}
              {wrong && <span aria-hidden="true">{"\u2717 "}</span>}
              <Option type={e.type} ask={"ask" in e ? e.ask : undefined} text={text} />
              {wrong && <span class="hidden"> ({t("yourChoice")})</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function Story({ exercise: e, done }: { exercise: StoryAsk; done: boolean }) {
  const listen = e.needs.includes("listen");
  return (
    <>
      <p class="label" id="story">
        {t("story")}
      </p>
      <ol class="story" aria-labelledby="story">
        {e.story.map((line, at) => (
          <li key={line.id}>
            {/* The names say who speaks, so they wait when that is the question. */}
            {line.who && (done || e.ask !== "who") && <span class="who">{nameOf(line.who)}: </span>}
            {listen && (
              <Listen quiet clip={line.clip}>
                {t("line", { number: at + 1 })}
              </Listen>
            )}
            {(done || !listen) && (
              <>
                <New>{line.text}</New>
                <Readings of={line.readings} />
              </>
            )}
            {done && (
              <span class="reading">
                <Own>{line.meaning}</Own>
              </span>
            )}
          </li>
        ))}
      </ol>
      {listen && <VoiceNote clips={e.story.map((line) => line.clip)} />}
      {e.line && (
        <div class="given">
          <p class="label">{t("asked")}</p>
          {listen && !done ? (
            <Listen quiet main clip={e.line.clip} />
          ) : (
            <p>
              <New>{e.line.text}</New>
              <Readings of={e.line.readings} />
            </p>
          )}
        </div>
      )}
    </>
  );
}
