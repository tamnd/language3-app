// Draw one card of a round. Each card asks for one thing, and its main button stands at the bottom of the screen.

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { check, exerciseOf } from "../../check.ts";
import { Random } from "../../exercises/random.ts";
import { type Key, LetterRow } from "../../letters/index.ts";
import type { StrokePack } from "../../writing/pack.ts";
import type {
  Card,
  Chat,
  Choose,
  Free,
  Match,
  NewWord,
  Order,
  Play,
  Quiz,
  SayPair,
  Scene,
  Sign,
  Story,
  Think,
  Tune,
  TypeIn,
} from "../cards.ts";
import type { Text } from "../data.ts";
import { plain, simple } from "../text.ts";
import { Blocks, Curve } from "./blocks.tsx";
import { Icon } from "./icons.tsx";
import { useStage } from "./stage.ts";
import { Drawing, Face, Foot, Hear, Main, Mute, Rich, Tappable, Target, usePlay } from "./text.tsx";
import { fill } from "./texts.ts";

export interface CardProps<C extends Card> {
  card: C;
  /** The learner sees the card again after a wrong answer. */
  back: boolean;
  onAnswer: (right: boolean, missed?: readonly number[]) => void;
  onNext: () => void;
}

export function CardView(props: CardProps<Card>) {
  const { card } = props;
  const all = props as never;
  switch (card.kind) {
    case "choose":
      return <ChooseCard {...(all as CardProps<Choose>)} />;
    case "order":
      return <OrderCard {...(all as CardProps<Order>)} />;
    case "type":
      return <TypeCard {...(all as CardProps<TypeIn>)} />;
    case "match":
      return <MatchCard {...(all as CardProps<Match>)} />;
    case "think":
      return <ThinkCard {...(all as CardProps<Think>)} />;
    case "chat":
      return <ChatCard {...(all as CardProps<Chat>)} />;
    case "play":
      return <PlayCard {...(all as CardProps<Play>)} />;
    case "new":
      return <NewCard {...(all as CardProps<NewWord>)} />;
    case "tune":
      return <TuneCard {...(all as CardProps<Tune>)} />;
    case "say":
      return <SayCard {...(all as CardProps<SayPair>)} />;
    case "story":
      return <StoryCard {...(all as CardProps<Story>)} />;
    case "sign":
      return <SignCard {...(all as CardProps<Sign>)} />;
    case "free":
      return <FreeCard {...(all as CardProps<Free>)} />;
    default:
      return <SceneCard {...(all as CardProps<Scene>)} />;
  }
}

/** The sound of a card starts with the card. A browser that does not permit it leaves the button. */
function useSound(text: string | undefined, who?: string) {
  const play = usePlay();
  useEffect(() => {
    if (text) play(text, who).catch(() => {});
  }, []);
  return play;
}

/** The quiet line above a card: what the learner must do. */
function Task({ card, back }: { card: Exclude<Quiz, Match>; back: boolean }) {
  const { t } = useStage();
  const text = t.ask[card.ask];
  return (
    <div class="task">
      {back && <p class="again">{t.back}</p>}
      {text && <p>{text}</p>}
      {card.ask === "book" && (
        <>
          {card.title && (
            <p>
              <b>
                <Rich>{card.title}</Rich>
              </b>
            </p>
          )}
          {card.about?.map((x, i) => (
            <p key={i}>
              <Rich>{x}</Rich>
            </p>
          ))}
        </>
      )}
      {card.mute && <Mute />}
    </div>
  );
}

/** What the learner reads or hears. A long text is smaller. */
function Given({ card }: { card: Exclude<Quiz, Match> }) {
  const { prompt, help, clue, heard, ask } = card;
  // The meaning of a word is in the language of the learner. The word itself is in the language of the book.
  const own = ask === "meaning" && prompt !== undefined;
  const size = plain(prompt ?? []).length > 60 ? "prompt long" : "prompt";
  return (
    <>
      {prompt && plain(prompt).trim() && (
        <div class={size}>
          {own ? <Target>{prompt}</Target> : <Rich>{prompt}</Rich>}
          {heard && own && <Hear text={[heard]} slow />}
        </div>
      )}
      {heard && !own && card.kind !== "think" && <Hear big text={[heard]} />}
      {help && (
        <p class="help">
          <Rich>{help}</Rich>
        </p>
      )}
      {clue && (
        <p class="clue">
          <span class="gap" aria-hidden="true" /> <Rich>{clue}</Rich>
        </p>
      )}
    </>
  );
}

/** The result of an answer: right or wrong, the right answer, and one reason. It stands above the main button. */
function Verdict({
  right,
  almost = false,
  full,
  target = false,
  reason,
  last,
  mood,
}: {
  right: boolean;
  almost?: boolean;
  full?: Text | undefined;
  target?: boolean;
  reason?: Text | undefined;
  last?: boolean;
  mood?: string | undefined;
}) {
  const { t } = useStage();
  return (
    <div class={right ? "verdict good" : "verdict bad"} role="status">
      {mood && <Face who={mood} mood={right ? "happy" : "surprised"} />}
      <div>
        <p class="mark">
          <Icon name={right ? "yes" : "no"} /> {almost ? t.almost : right ? t.right : t.wrong}
        </p>
        {full && <p class="full">{target ? <Target>{full}</Target> : <Rich>{full}</Rich>}</p>}
        {reason && (
          <p class="reason">
            <Rich>{reason}</Rich>
          </p>
        )}
        {!right && !last && <p class="quiet">{t.comesBack}</p>}
      </div>
    </div>
  );
}

/** A person of the unit who looks at the answers. All cards of one unit have the same one. */
function useMood(): string | undefined {
  const { source, picture } = useStage();
  return Object.keys(source.unit.people).find((who) => picture(`face-${who}-happy`));
}

function ChooseCard({ card, back, onAnswer, onNext }: CardProps<Choose>) {
  const { t } = useStage();
  const mood = useMood();
  const { heard, options, right, target } = card;
  const play = useSound(heard);
  const [chosen, setChosen] = useState<number>();
  // The learner thinks of the word before the options show it. Then the memory works, and not only the eye.
  const [open, setOpen] = useState(!["word", "line"].includes(card.ask));
  useEffect(() => {
    if (open) return;
    const wait = setTimeout(() => setOpen(true), 1400);
    return () => clearTimeout(wait);
  }, [open]);
  const done = chosen !== undefined;
  const answer = (i: number) => () => {
    if (done) return;
    setChosen(i);
    onAnswer(i === right);
    const text = heard ?? (target ? plain(options[right] as Text) : undefined);
    if (text) play(text).catch(() => {});
  };
  const best = options[right] as Text;
  const known = [plain(card.prompt ?? []), plain(best), plain(card.reason ?? [])].map(simple);
  return (
    <>
      <Task card={card} back={back} />
      <Given card={card} />
      {open ? (
        <ul class={options.some((x) => plain(x).length > 24) ? "options long" : "options"}>
          {options.map((x, i) => (
            <li key={i}>
              <button
                type="button"
                data-key={i + 1}
                aria-disabled={done}
                class={!done ? "" : i === right ? "good" : i === chosen ? "bad" : "off"}
                onClick={answer(i)}
              >
                <span class="key" aria-hidden="true">
                  {done && i === right ? <Icon name="yes" /> : done && i === chosen ? <Icon name="no" /> : i + 1}
                </span>
                {target ? <Target>{x}</Target> : <Rich>{x}</Rich>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" class="wait" onClick={() => setOpen(true)}>
          {t.thinkFirst}
        </button>
      )}
      <Foot>
        {done && (
          <>
            <Verdict
              right={chosen === right}
              full={chosen === right ? undefined : best}
              target={target}
              reason={card.reason ?? (heard && !known.includes(simple(heard)) ? [{ target: [heard] }] : undefined)}
              mood={mood}
            />
            <Main onClick={onNext}>{t.goOn}</Main>
          </>
        )}
      </Foot>
    </>
  );
}

function OrderCard({ card, back, onAnswer, onNext }: CardProps<Order>) {
  const { t, source, tag } = useStage();
  const mood = useMood();
  const play = useSound(card.heard);
  const [order, setOrder] = useState<readonly number[]>([]);
  const [verdict, setVerdict] = useState<boolean>();
  const { tiles, right, also, end, full } = card;
  const joint = /^(zh|ja)/.test(source.unit.book.target) ? "" : " ";
  const textOf = (places: readonly number[]) => places.map((i) => plain(tiles[i] as Text)).join(joint);
  const done = verdict !== undefined;
  const test = () => {
    const text = textOf(order);
    const good = text === textOf(right) || also.includes(simple(text));
    setVerdict(good);
    onAnswer(good);
    play(plain(full)).catch(() => {});
  };
  return (
    <>
      <Task card={card} back={back} />
      <Given card={card} />
      <fieldset class="built">
        <legend class="unseen">{t.yours}</legend>
        {order.map((i) => (
          <button
            key={i}
            type="button"
            aria-label={fill(t.undo, { text: plain(tiles[i] as Text) })}
            aria-disabled={done}
            onClick={() => !done && setOrder(order.filter((x) => x !== i))}
          >
            <Target>{tiles[i] as Text}</Target>
          </button>
        ))}
        {order.length === tiles.length && <span class="end">{end}</span>}
      </fieldset>
      <p class="unseen" role="log" aria-atomic="true" lang={tag}>
        {textOf(order)}
      </p>
      {!done && (
        <fieldset class="tiles">
          <legend class="unseen">{t.wordsLeft}</legend>
          {tiles.map((x, i) => (
            <button
              key={i}
              type="button"
              data-key={i + 1}
              disabled={order.includes(i)}
              onClick={() => setOrder([...order, i])}
            >
              <Target>{x}</Target>
            </button>
          ))}
        </fieldset>
      )}
      <Foot>
        {done ? (
          <>
            <Verdict
              right={verdict}
              full={verdict && textOf(order) === textOf(right) ? undefined : full}
              target
              reason={card.reason}
              mood={mood}
            />
            <Main onClick={onNext}>{t.goOn}</Main>
          </>
        ) : (
          <Main disabled={order.length < tiles.length} onClick={test}>
            {t.check}
          </Main>
        )}
      </Foot>
    </>
  );
}

function TypeCard({ card, back, onAnswer, onNext }: CardProps<TypeIn>) {
  const { t, source, course, tag } = useStage();
  const mood = useMood();
  const play = useSound(card.heard);
  const input = useRef<HTMLInputElement>(null);
  /** The key Enter that ends a word of an input method is not an answer. */
  const composing = useRef(false);
  const [verdict, setVerdict] = useState<"right" | "almost" | "wrong">();
  const done = verdict !== undefined;
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  const finish = (result: "right" | "almost" | "wrong") => {
    setVerdict(result);
    onAnswer(result !== "wrong");
    play(card.heard ?? plain(card.full)).catch(() => {});
  };
  const submit = (event: Event) => {
    event.preventDefault();
    const text = input.current?.value.trim() ?? "";
    if (done || composing.current || !text) return;
    const { level } = source.unit.book;
    const unit = `${level}-u${String(source.unit.unit).padStart(2, "0")}`;
    const exercise = exerciseOf(course, unit, [{ kind: "right", note: null, answers: card.answers }]);
    const { verdict: result } = check(exercise, text);
    finish(result === "almost" || result === "wrong" ? result : "right");
  };
  return (
    <>
      <Task card={card} back={back} />
      <Given card={card} />
      <form id="answer-form" onSubmit={submit}>
        <input
          ref={input}
          class="answer"
          lang={tag}
          aria-label={t.yours}
          readOnly={done}
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck={false}
          enterkeyhint="go"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !(event.isComposing || event.keyCode === 229)) return;
            composing.current = true;
            setTimeout(() => {
              composing.current = false;
            });
          }}
        />
        {!done && <Letters input={input} />}
      </form>
      <Foot>
        {done ? (
          <>
            <Verdict
              right={verdict !== "wrong"}
              almost={verdict === "almost"}
              full={verdict === "right" ? undefined : card.full}
              target
              reason={card.reason}
              mood={mood}
            />
            <Main onClick={onNext}>{t.goOn}</Main>
          </>
        ) : (
          <>
            <button type="button" class="link" onClick={() => finish("wrong")}>
              {t.look}
            </button>
            <button type="submit" form="answer-form" class="main">
              {t.check}
            </button>
          </>
        )}
      </Foot>
    </>
  );
}

/** The letters that the keyboard of the learner does not have. The row is one stop of the Tab key. */
function Letters({ input }: { input: { current: HTMLInputElement | null } }) {
  const { course, t, tag } = useStage();
  const row = useMemo(() => new LetterRow(course), [course]);
  const [at, setAt] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  if (!row.keys.length || row.needsKeyboard) return null;
  const press = (key: Key, capital: boolean) => {
    const field = input.current;
    if (!field) return;
    const end = field.value.length;
    const now = { text: field.value, start: field.selectionStart ?? end, end: field.selectionEnd ?? end };
    const next = row.press(now, key, capital);
    field.value = next.text;
    field.setSelectionRange(next.start, next.end);
  };
  const move = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const to = (at + step + row.keys.length) % row.keys.length;
    setAt(to);
    (bar.current?.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <div class="letters" role="toolbar" aria-label={t.otherLetters} ref={bar} onKeyDown={move}>
      {row.keys.map((key, i) => (
        <button
          key={key.small}
          type="button"
          lang={tag}
          tabIndex={i === at ? 0 : -1}
          // The cursor stays in the field, so a phone does not close its keyboard.
          onMouseDown={(event) => event.preventDefault()}
          onFocus={() => setAt(i)}
          onClick={(event) => press(key, event.shiftKey)}
        >
          {key.small}
        </button>
      ))}
    </div>
  );
}

function MatchCard({ card, onAnswer, onNext }: CardProps<Match>) {
  const { t } = useStage();
  const mood = useMood();
  const play = usePlay();
  const { pairs } = card;
  const mixed = useMemo(() => {
    const order = new Random(pairs.map((p) => plain(p.left)).join()).shuffle(pairs.map((_, i) => i));
    // Pairs that already stand side by side are no exercise.
    return order.every((x, i) => x === i) ? [...order.slice(1), 0] : order;
  }, [pairs]);
  const [open, setOpen] = useState<{ side: "left" | "right"; at: number }>();
  const [found, setFound] = useState<readonly number[]>([]);
  const [bad, setBad] = useState<readonly number[]>([]);
  const missed = useRef(new Set<number>());
  const done = found.length === pairs.length;
  // At the end each word stands next to its meaning, because this is the last thing that the learner sees.
  const rights = done ? pairs.map((_, i) => i) : mixed;
  useEffect(() => {
    if (!bad.length) return;
    const wait = setTimeout(() => setBad([]), 700);
    return () => clearTimeout(wait);
  }, [bad]);
  const tap = (side: "left" | "right", at: number) => () => {
    if (found.includes(at)) return;
    if (side === "left") play(plain(pairs[at]?.left ?? [])).catch(() => {});
    if (!open || open.side === side) return setOpen(open?.at === at ? undefined : { side, at });
    setOpen(undefined);
    if (open.at !== at) {
      // The word on the left is the one that the learner does not know yet.
      missed.current.add(side === "left" ? at : open.at);
      return setBad([open.at, at]);
    }
    const now = [...found, at];
    setFound(now);
    if (now.length === pairs.length) onAnswer(!missed.current.size, [...missed.current]);
  };
  const look = (side: "left" | "right", at: number) =>
    found.includes(at)
      ? "good"
      : open?.side === side && open.at === at
        ? "open"
        : bad[side === "left" ? 0 : 1] === at || bad[side === "left" ? 1 : 0] === at
          ? "bad"
          : "";
  const key = (side: "left" | "right", at: number, n: number, text: Text) => (
    <button
      type="button"
      data-key={n}
      class={look(side, at)}
      aria-pressed={open?.side === side && open.at === at}
      aria-disabled={found.includes(at)}
      onClick={tap(side, at)}
    >
      {side === "left" ? <Target>{text}</Target> : <Rich>{text}</Rich>}
    </button>
  );
  return (
    <>
      <div class="task">
        <p>{t.ask.pairs}</p>
      </div>
      <div class="match">
        <div>{pairs.map((p, i) => key("left", i, i + 1, p.left))}</div>
        <div>{rights.map((i, n) => key("right", i, pairs.length + n + 1, pairs[i]?.right ?? []))}</div>
      </div>
      <Foot>
        {done && (
          <>
            <Verdict
              right={!missed.current.size}
              full={
                missed.current.size
                  ? [...missed.current].flatMap((i, n): Text => {
                      const pair = pairs[i] as Match["pairs"][number];
                      return [n ? ", " : "", { target: pair.left }, " = ", ...pair.right];
                    })
                  : undefined
              }
              mood={mood}
            />
            <Main onClick={onNext}>{t.goOn}</Main>
          </>
        )}
      </Foot>
    </>
  );
}

function ThinkCard({ card, back, onAnswer, onNext }: CardProps<Think>) {
  const { t } = useStage();
  const play = usePlay();
  const [open, setOpen] = useState(false);
  const { answer, see, ask } = card;
  const own = ask === "recall" || ask === "can";
  const say = (right: boolean) => () => {
    onAnswer(right);
    onNext();
  };
  return (
    <>
      <Task card={card} back={back} />
      {ask === "book" && <p class="quiet">{t.ask.think}</p>}
      {see && see.kind === "story" ? (
        <details class="see">
          <summary>
            {t.story}: <Rich>{see.title ?? []}</Rich>
          </summary>
          <div class="story">
            {see.rows.map((r, i) => (
              <p key={i}>
                <Tappable glosses={r.glosses}>{r.text}</Tappable>
              </p>
            ))}
          </div>
        </details>
      ) : (
        see && (
          <div class="see">
            <Blocks blocks={[see]} />
          </div>
        )
      )}
      <Given card={card} />
      {open && (
        <div class="shown" role="status">
          <p class="full">{own ? <Target>{answer}</Target> : <Rich>{answer}</Rich>}</p>
          <Hear text={answer} />
        </div>
      )}
      <Foot>
        {open ? (
          <>
            <button type="button" class="link" onClick={say(false)}>
              {t.notYet}
            </button>
            <Main onClick={say(true)}>{t.knew}</Main>
          </>
        ) : (
          <Main
            onClick={() => {
              setOpen(true);
              play(plain(answer)).catch(() => {});
            }}
          >
            {t.look}
          </Main>
        )}
      </Foot>
    </>
  );
}

/** One line of a dialogue, with the face of the person. */
function Line({
  who,
  side,
  text,
  glosses,
  meaning,
  children,
}: {
  who: string;
  side: number;
  text?: Text;
  glosses?: Chat["rows"][number]["glosses"];
  meaning?: Text | undefined;
  children?: ComponentChildren;
}) {
  const { source } = useStage();
  return (
    <div class={side % 2 ? "line right" : "line"}>
      <Face who={who} />
      <div>
        <b class="who">
          <Rich>{source.unit.people[who]?.name ?? [who]}</Rich>
        </b>
        {text && (
          <p class="said">
            <Tappable {...(glosses && { glosses })}>{text}</Tappable> <Hear text={text} who={who} slow />
          </p>
        )}
        {meaning && (
          <p class="quiet">
            <Rich>{meaning}</Rich>
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

/** Keep the last line in view, above the button. */
function useLast(count: number) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (count > 1) box.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [count]);
  return box;
}

const peopleOf = (rows: Chat["rows"]) => [...new Set(rows.map((r) => r.who))];

function ChatCard({ card, onNext }: CardProps<Chat>) {
  const { t, skill, sounds } = useStage();
  const { rows } = card;
  const mute = !rows.some((r) => sounds.of(plain(r.text), r.who));
  const play = useSound(plain(rows[0]?.text ?? []), rows[0]?.who);
  const [count, setCount] = useState(1);
  // In the first step the meaning comes with the line. Later the learner tries without it.
  const [helps, setHelps] = useState(skill !== "speak");
  const box = useLast(count);
  const people = peopleOf(rows);
  const next = () => {
    const row = rows[count];
    if (!row) return onNext();
    setCount(count + 1);
    play(plain(row.text), row.who).catch(() => {});
  };
  return (
    <>
      <h2>
        <Rich>{card.title}</Rich>
      </h2>
      {card.about.map((x, i) => (
        <p key={i}>
          <Rich>{x}</Rich>
        </p>
      ))}
      {mute && <Mute />}
      <p class="quiet">
        {t.wordHelp}{" "}
        <button type="button" class="link" onClick={() => setHelps(!helps)}>
          {helps ? t.hideMeanings : t.meanings}
        </button>
      </p>
      <div class="talk" ref={box} aria-live="polite">
        {rows.slice(0, count).map((r, i) => (
          <Line
            key={i}
            who={r.who}
            side={people.indexOf(r.who)}
            text={r.text}
            glosses={r.glosses}
            meaning={helps ? r.meaning : undefined}
          />
        ))}
      </div>
      <Foot>
        <Main onClick={next}>{count < rows.length ? t.next : t.goOn}</Main>
      </Foot>
    </>
  );
}

function PlayCard({ card, onNext }: CardProps<Play>) {
  const { t, source } = useStage();
  const { rows, me } = card;
  const [first] = rows;
  const play = useSound(first && first.who !== me ? plain(first.text) : undefined, first?.who);
  const [count, setCount] = useState(1);
  const [said, setSaid] = useState(false);
  const box = useLast(count);
  const people = peopleOf(rows);
  const now = rows[count - 1];
  const waits = now?.who === me && !said;
  const name = plain(source.unit.people[me]?.name ?? [me]);
  const next = () => {
    if (waits && now) {
      setSaid(true);
      play(plain(now.text), now.who).catch(() => {});
      return;
    }
    const row = rows[count];
    if (!row) return onNext();
    setCount(count + 1);
    setSaid(false);
    if (row.who !== me) play(plain(row.text), row.who).catch(() => {});
  };
  return (
    <>
      <h2>{fill(t.youAre, { name })}</h2>
      <p class="quiet">{fill(t.youAreAbout, { name })}</p>
      <div class="talk" ref={box} aria-live="polite">
        {rows.slice(0, count).map((r, i) =>
          r.who === me && i === count - 1 && !said ? (
            <Line key={i} who={me} side={people.indexOf(me)}>
              <p class="turn">
                {t.yourTurn}{" "}
                <b>
                  <Rich>{r.meaning}</Rich>
                </b>
              </p>
            </Line>
          ) : (
            <Line key={i} who={r.who} side={people.indexOf(r.who)} text={r.text} glosses={r.glosses} />
          ),
        )}
      </div>
      <Foot>
        <Main onClick={next}>{waits ? t.look : count < rows.length ? t.next : t.goOn}</Main>
      </Foot>
    </>
  );
}

function NewCard({ card, onNext }: CardProps<NewWord>) {
  const { t } = useStage();
  useSound(plain(card.text));
  return (
    <>
      <div class="task">
        <p>{t.newWord}</p>
      </div>
      <Drawing name={card.picture} />
      <div class="prompt">
        <Target>{card.text}</Target>
        <Hear text={card.text} slow />
      </div>
      {plain(card.reading) && plain(card.reading) !== plain(card.text) && (
        <p class="help">
          <Target>{card.reading}</Target>
        </p>
      )}
      <p class="sense">
        <Rich>{card.meaning}</Rich>
      </p>
      {plain(card.example) && (
        <p class="example">
          <span class="quiet">{t.example}</span>
          <Tappable>{card.example}</Tappable> <Hear text={card.example} />
        </p>
      )}
      <Foot>
        <Main onClick={onNext}>{t.goOn}</Main>
      </Foot>
    </>
  );
}

function TuneCard({ card, onNext }: CardProps<Tune>) {
  const { t } = useStage();
  const { row } = card;
  useSound(plain(row.text));
  return (
    <>
      <div class="task">
        <p>{t.sayTune}</p>
      </div>
      <Curve heights={row.heights} {...(row.beats && { beats: row.beats })} />
      <div class="prompt">
        <Target>{row.text}</Target>
        <Hear text={row.text} slow />
      </div>
      {row.name && plain(row.name) && (
        <p class="help">
          <Target>{row.name}</Target>
        </p>
      )}
      <p class="sense">
        <Rich>{row.meaning}</Rich>
      </p>
      <Foot>
        <Main onClick={onNext}>{t.goOn}</Main>
      </Foot>
    </>
  );
}

function SayCard({ card, onNext }: CardProps<SayPair>) {
  const { t } = useStage();
  return (
    <>
      <div class="task">
        {card.about.length ? (
          card.about.map((x, i) => (
            <p key={i}>
              <Rich>{x}</Rich>
            </p>
          ))
        ) : (
          <p>{t.hearBoth}</p>
        )}
      </div>
      {card.texts.map((x, i) => (
        <div key={i} class="prompt">
          <Target>{x}</Target>
          <Hear text={x} slow />
        </div>
      ))}
      <Foot>
        <Main onClick={onNext}>{t.goOn}</Main>
      </Foot>
    </>
  );
}

function StoryCard({ card, onNext }: CardProps<Story>) {
  const { t } = useStage();
  return (
    <>
      <div class="task">
        <p>{t.story}</p>
      </div>
      <h2>
        <Rich>{card.title}</Rich>
      </h2>
      <p>
        <Rich>{card.meaning}</Rich>
      </p>
      <p class="quiet">{t.wordHelp}</p>
      <div class="story">
        {card.rows.map((r, i) => (
          <p key={i}>
            <Tappable glosses={r.glosses}>{r.text}</Tappable> <Hear text={r.text} />
          </p>
        ))}
      </div>
      <Foot>
        <Main onClick={onNext}>{t.goOn}</Main>
      </Foot>
    </>
  );
}

/** Short texts, a thing of real life, or the story without help. */
function SceneCard({ card, onNext }: CardProps<Scene>) {
  const { t } = useStage();
  const [block] = card.blocks;
  return (
    <>
      {card.title && plain(card.title) && (
        <h2>
          <Rich>{card.title}</Rich>
        </h2>
      )}
      {card.kind === "after" && !card.title && <h2 class="unseen">{t.after}</h2>}
      <div class={card.kind === "first" ? "scene first" : "scene"}>
        {card.kind === "read" ? (
          <>
            <Blocks blocks={card.blocks.filter((b) => b.kind !== "story")} />
            {card.blocks.length < 2 && <p>{t.storyAgain}</p>}
            {card.blocks.map(
              (b, i) =>
                b.kind === "story" && (
                  <div class="story" key={i}>
                    {b.rows.map((r, j) => (
                      <p key={j}>
                        <Target>{r.text}</Target>
                      </p>
                    ))}
                  </div>
                ),
            )}
          </>
        ) : (
          <Blocks blocks={card.blocks} />
        )}
      </div>
      {block?.kind === "real" && <p class="quiet">{t.wordHelp}</p>}
      <Foot>
        <Main onClick={onNext}>{t.goOn}</Main>
      </Foot>
    </>
  );
}

function FreeCard({ card, onNext }: CardProps<Free>) {
  const { t, tag } = useStage();
  const { block } = card;
  const [open, setOpen] = useState(false);
  return (
    <>
      {block.title && (
        <h2>
          <Rich>{block.title}</Rich>
        </h2>
      )}
      <Blocks blocks={block.text} />
      <textarea class="answer hand" rows={4} lang={tag} aria-label={t.yourText} spellcheck={false}>
        {plain(block.start) && `${plain(block.start)} `}
      </textarea>
      {open && (
        <div class="shown" role="status">
          <p class="quiet">{t.example}</p>
          {block.example.map((x, i) => (
            <p key={i} class="full">
              <Rich>{x}</Rich>
            </p>
          ))}
        </div>
      )}
      <Foot>
        <Main onClick={() => (open || !block.example.length ? onNext() : setOpen(true))}>
          {open || !block.example.length ? t.goOn : t.compare}
        </Main>
      </Foot>
    </>
  );
}

type FieldModule = typeof import("../../writing/field.tsx");

function SignCard({ card, onNext }: CardProps<Sign>) {
  const { t, strokes, learner } = useStage();
  const { row } = card;
  const [field, setField] = useState<{ Field: FieldModule["Field"]; pack: StrokePack }>();
  // The field for the signs has its own file. A lesson without signs does not load it.
  useEffect(() => {
    if (!strokes) return;
    Promise.all([import("../../writing/field.tsx"), strokes()]).then(
      ([{ Field }, file]) =>
        setField({ Field, pack: { ...file, characters: new Map(file.characters.map((c) => [c.char, c.strokes])) } }),
      () => {},
    );
  }, [strokes]);
  return (
    <>
      <div class="task">
        <p>{t.signHelp}</p>
      </div>
      <div class="sign-card">
        <div>
          <div class="prompt">
            <Target>{row.text}</Target>
            <Hear text={row.text} />
          </div>
          <p class="help">
            <Target>{row.reading}</Target> <Rich>{row.meaning}</Rich>
          </p>
          <p>
            <Rich>{row.about}</Rich>
          </p>
        </div>
        <div>
          {field && (
            <field.Field pack={field.pack} char={plain(row.text)} language={learner} onDone={() => {}} styled={false} />
          )}
        </div>
      </div>
      <Foot>
        <Main onClick={onNext}>{t.goOn}</Main>
      </Foot>
    </>
  );
}
