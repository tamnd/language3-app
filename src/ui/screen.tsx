import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Trains } from "../exercises/index.ts";
import { type Clip, clipOf } from "../packs/clips.ts";
import type { EndView, Need, RestView, View, WaitView } from "../player/index.ts";
import type { Loaded } from "./load.ts";
import { ByHand } from "./hand.tsx";
import { silence } from "./sound.ts";
import { StageContext, useStage } from "./stage.ts";
import { Step } from "./step.tsx";
import { Own } from "./text.tsx";
import { type Name, t } from "./words.ts";

/** Another text for each place where the focus must move. */
const placeOf = (view: View) =>
  view.kind === "step"
    ? `${view.key} ${view.phase} ${view.wrong.length}`
    : `${view.kind} ${"part" in view && view.part}`;

export function Screen({ player, preview, sounds, writing, save }: Loaded) {
  const [view, setView] = useState(player.view);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [clips, setClips] = useState<ReadonlyMap<string, Clip>>();
  const box = useRef<HTMLDivElement>(null);

  const act = (done: Promise<void> | void) => {
    done?.catch(() => setFailed(true));
    if (player.view !== view) silence();
    setView(player.view);
  };

  // After each change the focus is at the place where the learner goes on. The first draw does not move it.
  const last = useRef(view);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = view;
    if (before === view) return;
    const find = (selector: string) => box.current?.querySelector<HTMLElement>(selector);
    const lost = document.activeElement === document.body;
    if (placeOf(before) === placeOf(view) && !lost) return;
    const again = view.kind === "step" && view.phase === "again";
    const target =
      find('[data-next="true"]') ?? find("form:not([hidden]) input") ?? (again && !lost ? null : find("h1"));
    target?.focus();
  }, [view]);

  useEffect(() => {
    const start = async () => {
      const found = await sounds();
      setClips(found);
      act(player.hear((clip) => clipOf(found, clip.of, clip.text) !== undefined));
      setSaved(await save());
    };
    start();
    return silence;
  }, []);

  return (
    <StageContext.Provider value={{ player, clips, act }}>
      <div ref={box}>
        {preview && <p class="preview">{t("preview")}</p>}
        {view.kind === "step" && <Step key={view.key} view={view} />}
        {view.kind === "rest" && <Rest view={view} writing={writing} />}
        {view.kind === "wait" && <Wait view={view} />}
        {view.kind === "end" && <End view={view} writing={writing} />}
        {(view.kind === "step" || view.kind === "rest") && <Waits cannot={view.cannot} />}
        <p role="alert">{failed && t("notSaved")}</p>
        {saved && <p class="saved">{t("saved")}</p>}
      </div>
    </StageContext.Provider>
  );
}

/** What the learner cannot do now, and the way back. */
function Waits({ cannot }: { cannot: readonly Need[] }) {
  const { player, act } = useStage();
  return (
    <div role="status">
      {cannot.map((need) => (
        <div key={need} class="ways">
          <p class="note">{need === "listen" ? t("waitListen") : t("waitSpeak")}</p>
          <button type="button" class="small" onClick={() => act(player.can(need))}>
            {need === "listen" ? t("canListen") : t("canSpeak")}
          </button>
        </div>
      ))}
    </div>
  );
}

const Head = ({ children }: { children: string }) => (
  <h1 id="task" tabIndex={-1}>
    {children}
  </h1>
);

/** The end of a part. To stop is as easy as to go on. */
function Rest({ view, writing }: { view: RestView; writing: Loaded["writing"] }) {
  const { player, act } = useStage();
  const [stopped, setStopped] = useState(false);
  return (
    <>
      <Head>{t("partEnd", { part: view.part, parts: view.parts })}</Head>
      <progress aria-labelledby="task" max={view.parts} value={view.part} />
      <div class="two">
        <button type="button" class="main" onClick={() => act(player.next())}>
          {t("more")}
        </button>
        <button type="button" class="main" onClick={() => setStopped(true)}>
          {t("stop")}
        </button>
      </div>
      <p role="status">{stopped && t("stopped")}</p>
      <ByHand key={view.part} writing={writing} />
    </>
  );
}

function Wait({ view }: { view: WaitView }) {
  const { player, act } = useStage();
  return (
    <>
      <Head>{t("wait", { count: view.count })}</Head>
      <p>{t("waitWhy")}</p>
      <div class="two">
        <button type="button" class="main" onClick={() => act(player.resume())}>
          {t("waitDo")}
        </button>
        <button type="button" class="main" onClick={() => act(player.finish())}>
          {t("finish")}
        </button>
      </div>
    </>
  );
}

const SKILLS: [Trains, Name][] = [
  ["listening", "listening"],
  ["reading", "reading-skill"],
  ["speaking", "speaking"],
  ["writing", "writing"],
  ["sound", "sound-skill"],
];

function End({ view, writing }: { view: EndView; writing: Loaded["writing"] }) {
  const { player, act } = useStage();
  const say = (skill: Trains) => {
    const found = view.report[skill];
    if (!found) return t("notCounted");
    // Nobody but the learner judged the speaking, so it has no score.
    return t(skill === "speaking" ? "aloud" : "score", { ...found });
  };
  return (
    <>
      <Head>{t("end")}</Head>
      {view.goal && (
        <p>
          {t("goal")} <Own>{view.goal}</Own>
        </p>
      )}
      <h2>{t("report")}</h2>
      <dl>
        {SKILLS.map(([skill, name]) => (
          <div key={skill}>
            <dt>{t(name)}</dt>
            <dd>{say(skill)}</dd>
          </div>
        ))}
      </dl>
      {view.silent > 0 && <p class="note">{t("silent", { count: view.silent })}</p>}
      <button type="button" class="main" onClick={() => act(player.restart())}>
        {t("restart")}
      </button>
      <ByHand writing={writing} />
    </>
  );
}
