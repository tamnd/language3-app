// The app: the way from screen to screen. The address says which screen is open, so the button "back" works.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { type Clip, clipOf } from "../packs/clips.ts";
import { Player, readPlace, today } from "../player/index.ts";
import { ProgressFile } from "./file.tsx";
import type { Loaded } from "./load.ts";
import { Path } from "./path.tsx";
import { Lesson } from "./screen.tsx";
import { silence } from "./sound.ts";
import { Today } from "./today.tsx";
import { Words } from "./word-list.tsx";
import { t } from "./words.ts";

type Route = { screen: "today" | "path" | "words" | "review" } | { screen: "lesson"; unit: string };

export const toLesson = (unit: string) => `#lesson/${unit}`;

/** The screen that the address names. When the course does not have it, this is the screen Today. */
function routeOf(hash: string, units: readonly string[]): Route {
  const [screen, unit = ""] = hash.slice(1).split("/");
  if (screen === "path" || screen === "words" || screen === "review") return { screen };
  return screen === "lesson" && units.includes(unit) ? { screen, unit } : { screen: "today" };
}

export function App({ course, journal, preview, keeperOf, sounds, writing, save }: Loaded) {
  const read = () =>
    routeOf(
      location.hash,
      course.units.map((u) => u.unit),
    );
  const [route, setRoute] = useState(read);
  const [clips, setClips] = useState<ReadonlyMap<string, Clip>>();
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  // Another number after each new event and at each return to the page, because the day can be another one.
  const [news, setNews] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const { screen } = route;
  const unit = route.screen === "lesson" ? route.unit : undefined;

  const has = clips && ((clip: { of: string; text: string }) => clipOf(clips, clip.of, clip.text) !== undefined);
  const now = () => {
    const zone = 0 - new Date().getTimezoneOffset();
    return today(course, journal.events, {
      now: Date.now(),
      zone,
      placeOf: (id) => readPlace(keeperOf(id).get()),
      has,
    });
  };
  const keep = useCallback((saved: Promise<unknown>) => {
    saved.then(
      () => setNews((n) => n + 1),
      () => setFailed(true),
    );
  }, []);

  useEffect(() => {
    const go = () => setRoute(read());
    const back = () => document.visibilityState === "visible" && setNews((n) => n + 1);
    addEventListener("hashchange", go);
    document.addEventListener("visibilitychange", back);
    const start = async () => {
      setClips(await sounds());
      setSaved(await save());
    };
    start();
    return () => {
      removeEventListener("hashchange", go);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  const plans = screen === "today" || screen === "path";
  const shows = plans || screen === "words";
  const day = useMemo(() => (plans ? now() : undefined), [plans, news, clips]);
  // A review has only exercises with sounds of this device, so it waits until the app knows them.
  const player = useMemo(() => {
    if (shows || (screen === "review" && !has)) return undefined;
    const exercises = screen === "review" ? now().exercises : [];
    if (!unit && !exercises.length) return undefined;
    // The place of a review is not kept, because the plan makes the rest of it again.
    const keeper = unit ? keeperOf(unit) : { get: () => null, set: () => {} };
    const made = new Player({ course, unit: unit ?? exercises, journal, keeper });
    if (has) keep(made.hear(has));
    return made;
  }, [screen, unit, screen === "review" && !has]);

  // An old address can name a review when there is none.
  const none = screen === "review" && !!has && !player;
  useEffect(() => {
    if (none) location.replace("#today");
  }, [none]);

  // A new screen starts at its top, and the focus is at its heading. The first screen does not move it.
  const first = useRef(true);
  const open = `${screen}/${unit}/${!!player}`;
  useLayoutEffect(() => {
    const name = screen === "lesson" ? unit && unitName(unit) : t(screen);
    document.title = `${name} | ${course.name} | Language 3.0`;
    if (!first.current) {
      scrollTo(0, 0);
      box.current?.querySelector<HTMLElement>("h1")?.focus();
    }
    first.current = false;
    return silence;
  }, [open]);

  const link = (to: "today" | "path" | "words") => (
    <a href={`#${to}`} aria-current={screen === to ? "page" : undefined}>
      {t(to)}
    </a>
  );
  return (
    <div ref={box}>
      <nav aria-label={t("screens")}>
        {link("today")}
        {link("path")}
        {link("words")}
      </nav>
      {preview && <p class="preview">{t("preview")}</p>}
      {screen === "today" && day && (
        <>
          <Today day={day} onMinutes={(value) => keep(journal.record({ kind: "setting", name: "minutes", value }))} />
          <ProgressFile journal={journal} keep={keep} />
        </>
      )}
      {screen === "path" && day && <Path course={course} units={day.units} />}
      {screen === "words" && <Words course={course} journal={journal} clips={clips} news={news} />}
      {player && <Lesson key={open} player={player} clips={clips} writing={writing} keep={keep} />}
      {!shows && !player && (
        <h1 tabIndex={-1} class="note">
          {t("soundLoads")}
        </h1>
      )}
      <p role="alert">{failed && t("notSaved")}</p>
      {saved && <p class="saved">{t("saved")}</p>}
    </div>
  );
}

/** The name of a unit on the screen. The id `a1-u03` is the third unit of the level A1. */
export function unitName(unit: string): string {
  const [level = "", number = ""] = unit.split("-u");
  return t("unit", { level: level.toUpperCase(), number: Number(number) });
}
