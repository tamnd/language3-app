import type { Today as Day } from "../player/index.ts";
import { DAY } from "../review/scheduler.ts";
import { toLesson, unitName } from "./app.tsx";
import { type Name, t } from "./words.ts";

const MINUTES = [5, 10, 15, 20, 30, 45, 60];

/** A sentence about this day, when it is not a usual one. */
function about({ next, no, done, minutes, review }: Day): Name | undefined {
  if (no === "back" && review) return "welcomeBack";
  if (no === "hard" && review) return "onlyReview";
  if (!next) return no === "end" ? "allDone" : "nothingNow";
  return done >= minutes ? "enough" : undefined;
}

/** What the learner does today, in minutes. It never says how many reviews wait. */
export function Today({ day, onMinutes }: { day: Day; onMinutes: (minutes: number) => void }) {
  const { next, minutes, done, review, lesson, week, units } = day;
  const text = about(day);
  const unit = next?.kind === "lesson" ? next.unit : undefined;
  const begun = done > 0 || (unit !== undefined && units.get(unit) === "begun");
  return (
    <>
      <h1 tabIndex={-1}>{t("today")}</h1>
      {text && <p>{t(text)}</p>}
      {next && (
        <>
          <ul class="plan">
            {review > 0 && <li>{t("planReview", { minutes: review })}</li>}
            {lesson > 0 && <li>{t("planLesson", { minutes: lesson })}</li>}
          </ul>
          {unit && <p>{unitName(unit)}</p>}
          <a class="main" href={unit ? toLesson(unit) : "#review"}>
            {t(begun ? "goOn" : "start")}
          </a>
        </>
      )}
      {done > 0 && <p>{t("didToday", { done, minutes })}</p>}
      <h2 id="week">{t("week")}</h2>
      <Week week={week} />
      <label>
        {t("minutesEach")}
        <select value={minutes} onChange={(e) => onMinutes(Number(e.currentTarget.value))}>
          {[...new Set([...MINUTES, minutes])]
            .sort((a, b) => a - b)
            .map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
        </select>
      </label>
    </>
  );
}

/** The last seven days. A day without learning is an empty circle, and no number goes back to zero. */
function Week({ week }: { week: Day["week"] }) {
  const { lang } = document.documentElement;
  const name = (day: number, weekday: "short" | "long") =>
    new Intl.DateTimeFormat(lang, { weekday, timeZone: "UTC" }).format(day * DAY);
  return (
    <ol class="week" aria-labelledby="week">
      {week.map(({ day, learned }) => (
        <li key={day}>
          <span aria-hidden="true">{name(day, "short")}</span>
          <span aria-hidden="true">{learned ? "\u25cf" : "\u25cb"}</span>
          <span class="hidden">
            {name(day, "long")}: {t(learned ? "practised" : "notPractised")}
          </span>
        </li>
      ))}
    </ol>
  );
}
