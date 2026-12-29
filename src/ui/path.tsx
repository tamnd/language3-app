import type { PlayedCourse, UnitState } from "../player/index.ts";
import { toLesson, unitName } from "./app.tsx";
import { type Name, t } from "./words.ts";

const STATES: Record<UnitState, Name> = { new: "unitNew", begun: "unitBegun", done: "unitDone" };

/** All units of the course. The learner can open each one, also when an earlier one is not done. */
export function Path({ course, units }: { course: PlayedCourse; units: ReadonlyMap<string, UnitState> }) {
  return (
    <>
      <h1 tabIndex={-1}>{t("path")}</h1>
      <p>{t("anyUnit")}</p>
      <ol class="path">
        {course.units.map(({ unit, can_do }) => (
          <li key={unit}>
            <a href={toLesson(unit)}>{unitName(unit)}</a>
            {can_do && (
              <p>
                <bdi lang={course.source}>{can_do}</bdi>
              </p>
            )}
            <p class="note">{t(STATES[units.get(unit) ?? "new"])}</p>
          </li>
        ))}
      </ol>
    </>
  );
}
