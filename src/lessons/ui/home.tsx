// The first screen of a unit: what the learner can do after it, and the way of its six rounds.

import { useReducer } from "preact/hooks";
import { SKILLS } from "../data.ts";
import { entriesOf, roundsOf, secondsOf } from "../rounds.ts";
import { plain } from "../text.ts";
import { Icon } from "./icons.tsx";
import { useStage } from "./stage.ts";
import { Face, Rich, Target } from "./text.tsx";
import { fill } from "./texts.ts";

/** The names of the languages of the learners, each one in its own language. */
const NAMES: Record<string, string> = { en: "English", vi: "Tiếng Việt", zh: "中文" };
/** The site has one part for each language of the learners. */
const PREFIX: Record<string, string> = { vi: "/vi", zh: "/zh" };

export function Theme() {
  const { t } = useStage();
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const { dataset } = document.documentElement;
  const isDark = dataset.theme === "dark";
  return (
    <button
      type="button"
      class="link theme"
      onClick={() => {
        dataset.theme = isDark ? "light" : "dark";
        try {
          localStorage.setItem("theme", dataset.theme);
        } catch {
          // The choice is then only for this page.
        }
        draw(0);
      }}
    >
      {isDark ? t.light : t.dark}
    </button>
  );
}

/** The line at the top of a page that is no round. */
export function Top({ back }: { back?: string }) {
  const { t, learner, source } = useStage();
  const { target } = source.unit.book;
  return (
    <header class="top">
      <a class="brand" href={`${PREFIX[learner] ?? ""}/`}>
        Language 3.0
      </a>
      <a href={back ?? `${PREFIX[learner] ?? ""}/learn/${target}/`}>{back ? t.home : t.course}</a>
      <Theme />
    </header>
  );
}

export function dueOf(stage: ReturnType<typeof useStage>) {
  const { source, record } = stage;
  return record.due(new Set(entriesOf([source.unit, ...source.before]).map((e) => e.id)));
}

export function Home({ kept }: { kept: boolean }) {
  const stage = useStage();
  const { t, source, record, learner, learners, tag, media } = stage;
  const { unit } = source;
  const { book } = unit;
  const { steps } = record;
  const next = SKILLS.find((skill) => !steps.includes(skill));
  const due = dueOf(stage);
  const rounds = roundsOf(source);
  const minutes = (i: number) =>
    Math.max(1, Math.round((rounds[i]?.cards.reduce((sum, c) => sum + secondsOf(c), 0) ?? 0) / 60));
  const cast = Object.keys(unit.people).filter((who) => stage.picture(`face-${who}`));
  return (
    <>
      <Top />
      <main class="home">
        <div class="intro">
          <p class="quiet">
            <span lang={tag}>{book.own_name}</span> {book.level.toUpperCase()}, {t.unit} {unit.unit}
          </p>
          <h1>
            <Target>{unit.title}</Target>
          </h1>
          <p class="sub">
            <Rich>{unit.subtitle}</Rich>
          </p>
          {cast.length > 0 && (
            <ul class="cast">
              {cast.map((who) => (
                <li key={who}>
                  <Face who={who} />
                  <span>
                    <Rich>{unit.people[who]?.name ?? []}</Rich>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div class="start">
            <a class="main" href={`#${next ?? "listen"}`}>
              {next ? (steps.length ? t.goOn : t.start) : t.again}
            </a>
            {!next && <p>{t.allDone}</p>}
            {due.length > 0 && (
              <p>
                <a href="#review">{fill(t.review, { n: due.length })}</a>
              </p>
            )}
            <p>
              <a href="#view">{t.view}</a>
            </p>
          </div>
          <h2>{t.goals}</h2>
          <ul class="goals">
            {unit.goals.map((x, i) => (
              <li key={i}>
                <Rich>{x}</Rich>
              </li>
            ))}
          </ul>
        </div>
        <div class="way">
          <h2 class="unseen">{t.steps}</h2>
          <ol class="steps">
            {SKILLS.map((skill, i) => {
              const done = steps.includes(skill);
              return (
                <li key={skill} class={`of-${skill}${done ? " done" : skill === next ? " next" : ""}`}>
                  <a href={`#${skill}`}>
                    <span class="number" aria-hidden="true">
                      {done ? <Icon name="yes" /> : i + 1}
                    </span>
                    <span>
                      <b>{t.skills[skill]}</b>
                      <small>{done ? t.done : fill(t.minutes, { n: minutes(i) })}</small>
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </div>
      </main>
      <footer>
        {learners.length > 1 && (
          <p>
            {t.explained}{" "}
            {learners.map((code) =>
              code === learner ? (
                <b key={code}>{NAMES[code]} </b>
              ) : (
                <a key={code} href={`?from=${code}`} lang={code}>
                  {NAMES[code]}{" "}
                </a>
              ),
            )}
          </p>
        )}
        {book.state === "draft" && <p>{t.draft}</p>}
        <p>
          {t.creditText} <a href={media("licences.txt")}>licences.txt</a>.
        </p>
        <p role="status" {...(kept && { "data-kept": "" })}>
          {kept && t.offline}
        </p>
      </footer>
    </>
  );
}

/** The title of the page in the browser. */
export const titleOf = (title: Parameters<typeof plain>[0], more = "") =>
  `${more && `${more}: `}${plain(title)} - Language 3.0`;
