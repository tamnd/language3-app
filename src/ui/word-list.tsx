import { useMemo, useState } from "preact/hooks";
import { isShown } from "../exercises/unit.ts";
import type { PlayedCourse } from "../player/index.ts";
import { fold, type Journal, level, type State } from "../progress/index.ts";
import { type Entry, WordList } from "../words/index.ts";
import { VoiceNote } from "./listen.tsx";
import { type Texts, TextsContext } from "./stage.ts";
import { ListenTo, New, Own, Readings } from "./text.tsx";
import { t } from "./words.ts";

/** The number of words that the screen shows at first, and that each press of the button adds. */
const MORE = 50;

interface Props {
  course: PlayedCourse;
  journal: Journal;
  clips: Texts["clips"];
  /** Another number when the log has new events. */
  news: number;
}

/** The words that the learner met, and a field that finds each word of the course. */
export function Words({ course, journal, clips, news }: Props) {
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(MORE);
  const list = useMemo(() => new WordList(course), [course]);
  const state = useMemo(() => fold(journal.events), [news]);
  const searches = query.trim() !== "";
  const entries = useMemo(() => (searches ? list.find(query) : list.met(state)), [list, state, query]);
  const shown = entries.slice(0, most);
  const count = entries.length;
  const shows = (name: string) => state.settings.get(`reading/${course.target}/${name}`) !== false;
  return (
    <TextsContext.Provider value={{ course, clips, shows }}>
      <h1 tabIndex={-1}>{t("words")}</h1>
      <label>
        {t("search")}
        <input
          type="search"
          dir="auto"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck={false}
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setMost(MORE);
          }}
        />
      </label>
      <p class="note" role="status">
        {count ? t("found", { count }) : t(searches ? "notFound" : "noWords")}
      </p>
      <VoiceNote clips={shown.map(({ word }) => ({ of: word.id, text: word.text }))} />
      <ul class="words">
        {shown.map((entry) => (
          <Word key={entry.word.id} of={entry} course={course} state={state} />
        ))}
      </ul>
      {count > most && (
        <button type="button" onClick={() => setMost(most + MORE)}>
          {t("moreWords")}
        </button>
      )}
    </TextsContext.Provider>
  );
}

function Word({ of, course, state }: { of: Entry; course: PlayedCourse; state: State }) {
  const { word, unit, sentence } = of;
  // A word keeps the readings that the learner saw in its unit.
  const readings = Object.entries(word.readings ?? {}).filter(([name]) => isShown(course, unit, name));
  return (
    <li>
      <p class="big">
        <New>{word.text}</New>
        <Readings of={Object.fromEntries(readings)} />
      </p>
      <p>
        <Own>{word.meanings.join("; ")}</Own>
      </p>
      <p class="note">{t(`level-${level(state.items.get(word.id))}`)}</p>
      {sentence && (
        <>
          <p>
            <New>{sentence.text}</New>
          </p>
          <p>
            <Own>{sentence.meaning}</Own>
          </p>
        </>
      )}
      <ListenTo quiet clip={{ of: word.id, text: word.text }} />
      {sentence && <ListenTo quiet clip={{ of: sentence.id, text: sentence.text }} />}
    </li>
  );
}
