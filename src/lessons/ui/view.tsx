// The whole unit as one page to read, with the meanings and the readings of the words.

import { type Block, SKILLS, stepsOf } from "../data.ts";
import { plain } from "../text.ts";
import { Blocks } from "./blocks.tsx";
import { Top } from "./home.tsx";
import { Readings } from "./round.tsx";
import { useStage } from "./stage.ts";
import { Rich, Target } from "./text.tsx";

export function View() {
  const { t, source } = useStage();
  const { unit } = source;
  const { step, first, after } = stepsOf(unit);
  const part = (blocks: Block[]) => <Blocks blocks={blocks} />;
  return (
    <>
      <Top back="#unit" />
      <main class="view">
        <h1>
          <Target>{unit.title}</Target>
        </h1>
        <p class="sub">
          <Rich>{unit.subtitle}</Rich>
        </p>
        <p class="quiet">
          {t.wordHelp} <Readings />
        </p>
        {part(first)}
        {SKILLS.map((skill, i) => (
          <section key={skill} class={`step of-${skill}`} aria-labelledby={`step-${skill}`}>
            <h2 id={`step-${skill}`}>
              <span class="number" aria-hidden="true">
                {i + 1}
              </span>
              {t.skills[skill]}
              {plain(step[skill].title) && plain(step[skill].title) !== t.skills[skill] && (
                <small>
                  <Rich>{step[skill].title}</Rich>
                </small>
              )}
            </h2>
            {part(step[skill].blocks)}
          </section>
        ))}
        {part(after)}
        <p class="last">
          <a class="main" href="#unit">
            {t.home}
          </a>
        </p>
      </main>
    </>
  );
}
