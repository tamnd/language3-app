import { useState } from "preact/hooks";
import type { AnswerAloud, Echo, Role as Scene } from "../exercises/index.ts";
import { blob, Listen, useClip, VoiceNote } from "./listen.tsx";
import { Recorder } from "./recorder.tsx";
import { play } from "./sound.ts";
import { useStage } from "./stage.ts";
import { New, nameOf, Own, Readings, Sentence } from "./text.tsx";
import { t } from "./words.ts";

/** Two buttons of the same size. The learner alone says how it was, because no program here can hear it. */
function Judge() {
  const { player, act } = useStage();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form, and here each press is an answer.
    <div class="judge" role="group" aria-labelledby="how">
      <p id="how">{t("how")}</p>
      <button type="button" class="main" onClick={() => act(player.speak(true))}>
        {t("well")}
      </button>
      <button type="button" class="main" onClick={() => act(player.speak(false))}>
        {t("notWell")}
      </button>
    </div>
  );
}

/** The learner hears a sentence and says it. */
export const EchoBody = ({ exercise: e }: { exercise: Echo }) => (
  <>
    <Sentence of={e.sentence} />
    <Recorder />
    <Judge />
  </>
);

/** The learner hears a question and answers aloud. A good answer comes only after that. */
export function AnswerBody({ exercise: e }: { exercise: AnswerAloud }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      {shown ? <Sentence of={e.prompt} /> : <Listen main clip={e.prompt.clip} />}
      <Recorder />
      {shown ? (
        <>
          <h2 class="label" tabIndex={-1} ref={(h) => h?.focus()}>
            {t("model")}
          </h2>
          <Sentence of={e.model} />
          <Judge />
        </>
      ) : (
        <button type="button" class="main" onClick={() => setShown(true)}>
          {t("compare")}
        </button>
      )}
    </>
  );
}

/** The learner plays one person, and the app plays the others, one line after the other. */
export function RoleBody({ exercise: e }: { exercise: Scene }) {
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const { player } = useStage();
  const turn = e.turns[at];
  const next = e.turns[at + 1];
  const sound = useClip(next?.mine ? undefined : next?.clip);
  const go = () => {
    setAt(at + 1);
    setShown(false);
    if (sound && !player.view.cannot.includes("listen")) play(blob(sound)).catch(console.warn);
  };
  const waits = turn?.mine && !shown;
  return (
    <>
      <p>{t("person", { name: nameOf(e.who) })}</p>
      <div role="log" aria-label={t("story")}>
        <ol class="story">
          {e.turns.slice(0, at + 1).map((line, i) => (
            <li key={line.id}>
              <span class="who">{line.mine ? t("you") : nameOf(line.who)}: </span>
              {waits && i === at ? (
                <>
                  {t("say")} <Own>{line.meaning}</Own>
                </>
              ) : (
                <>
                  <New>{line.text}</New>
                  <Readings of={line.readings} />
                  <Listen quiet clip={line.clip}>
                    {t("listen")} <span class="hidden">{t("line", { number: i + 1 })}</span>
                  </Listen>
                </>
              )}
            </li>
          ))}
        </ol>
      </div>
      <VoiceNote clips={e.turns.map((line) => line.clip)} />
      {waits || next ? (
        <button type="button" class="main" onClick={waits ? () => setShown(true) : go}>
          {waits ? t("showLine") : t("nextLine")}
        </button>
      ) : (
        <Judge />
      )}
    </>
  );
}
