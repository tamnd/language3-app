// The parts of the address behind '#' say which screen is open: a round, the review, the page to read, or the unit.

import { useEffect, useMemo, useState } from "preact/hooks";
import type { Round } from "../cards.ts";
import { SKILLS, type Skill } from "../data.ts";
import { today } from "../record.ts";
import { reviewOf, roundOf } from "../rounds.ts";
import { dueOf, Home, titleOf } from "./home.tsx";
import { RoundView } from "./round.tsx";
import { type Stage, StageContext } from "./stage.ts";
import { View } from "./view.tsx";

const isSkill = (name: string): name is Skill => (SKILLS as readonly string[]).includes(name);

export function App({ stage, onKept }: { stage: Stage; onKept: Promise<boolean> }) {
  const [place, setPlace] = useState(location.hash.slice(1));
  const [kept, setKept] = useState(false);
  /** Each start of a round has a new number, so that its cards come in a new order. */
  const [starts, setStarts] = useState(0);
  useEffect(() => {
    const move = () => {
      setPlace(location.hash.slice(1));
      setStarts((n) => n + 1);
      scrollTo(0, 0);
    };
    addEventListener("hashchange", move);
    onKept.then(setKept);
    return () => removeEventListener("hashchange", move);
  }, [onKept]);

  const { source, t } = stage;
  const seed = `${today()}.${starts}`;
  const round = useMemo((): Round | undefined => {
    if (isSkill(place)) return roundOf(source, place, seed, dueOf(stage));
    if (place !== "review") return undefined;
    const due = dueOf(stage);
    return due.length ? reviewOf(source, due, seed) : undefined;
    // `seed` changes with each start. The record changes in a round, and the round must stay as it is.
  }, [place, seed, source, stage]);
  useEffect(() => {
    const name = isSkill(place) ? t.skills[place] : place === "view" ? t.view : place === "review" ? t.reviewTitle : "";
    document.title = titleOf(source.unit.title, name);
  }, [place, source, t]);

  return (
    <StageContext.Provider value={stage}>
      {round ? <RoundView key={seed} round={round} seed={seed} /> : place === "view" ? <View /> : <Home kept={kept} />}
    </StageContext.Provider>
  );
}
