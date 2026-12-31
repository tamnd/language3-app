// Draw the blocks of a unit. The page to read uses all of them, and the rounds use the short texts and the things.

import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Block, BlockOf, ExerciseItem, Gloss, Text } from "../data.ts";
import { plain } from "../text.ts";
import { useStage } from "./stage.ts";
import { Drawing, Face, Hear, Rich, Tappable, Target } from "./text.tsx";

export const Blocks = ({ blocks }: { blocks: readonly Block[] }) => (
  <>
    {blocks.map((block, i) => (
      <Part key={i} block={block} />
    ))}
  </>
);

const Paragraphs = ({ rows }: { rows: readonly Text[] }) => (
  <>
    {rows.map((x, i) => (
      <p key={i}>
        <Rich>{x}</Rich>
      </p>
    ))}
  </>
);

const Title = ({ of: { title }, level: H = "h3" }: { of: { title?: Text }; level?: "h2" | "h3" }) =>
  title && plain(title) ? (
    <H>
      <Rich>{title}</Rich>
    </H>
  ) : null;

/** A list of texts in the target language, each one with its sound and its meaning. */
const Rows = ({ rows }: { rows: readonly { text: Text; meaning: Text; note?: Text }[] }) => (
  <dl class="rows">
    {rows.map((r, i) => (
      <div key={i}>
        <dt>
          <Target>{r.text}</Target> <Hear text={r.text} />
        </dt>
        <dd>
          <Rich>{r.meaning}</Rich>
          {r.note && plain(r.note) && (
            <small>
              <Rich>{r.note}</Rich>
            </small>
          )}
        </dd>
      </div>
    ))}
  </dl>
);

/** Signs with their sound, their meaning and a line of help. */
const Signs = ({ rows }: { rows: readonly (Gloss & { reading: Text; about: Text; words?: Text })[] }) => (
  <dl class="rows">
    {rows.map((r, i) => (
      <div key={i}>
        <dt class="sign">
          <Target>{r.text}</Target>
        </dt>
        <dd>
          <Target>{r.reading}</Target> <Rich>{r.meaning}</Rich>
          <small>
            <Rich>{r.about}</Rich> {r.words && <Target>{r.words}</Target>}
          </small>
        </dd>
      </div>
    ))}
  </dl>
);

function Part({ block }: { block: Block }): ComponentChildren {
  switch (block.kind) {
    case "step":
      return null;
    case "h2":
    case "h3":
      return <Title of={block} />;
    case "p":
      return <Paragraphs rows={block.rows} />;
    case "big":
      return (
        <div class="large">
          <Paragraphs rows={block.rows} />
        </div>
      );
    case "ul":
    case "ol": {
      const List = block.kind;
      return (
        <List class="list">
          {block.rows.map((x, i) => (
            <li key={i}>
              <Rich>{x}</Rich>
            </li>
          ))}
        </List>
      );
    }
    case "table":
      return (
        <table>
          <tbody>
            {block.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>
                    <Rich>{cell}</Rich>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "talk":
      return (
        <>
          <Title of={block} />
          <Talk block={block} />
        </>
      );
    case "story":
      return (
        <>
          <Title of={block} />
          <p class="quiet">
            <Rich>{block.meaning}</Rich>
          </p>
          <div class="story">
            {block.rows.map((r, i) => (
              <p key={i}>
                <Tappable glosses={r.glosses}>{r.text}</Tappable> <Hear text={r.text} />
              </p>
            ))}
          </div>
        </>
      );
    case "song":
      return (
        <>
          <Title of={block} />
          <p class="quiet">
            <Rich>{block.meaning}</Rich>
          </p>
          {block.verses.map((verse, i) => (
            <Rows key={i} rows={verse} />
          ))}
          <p class="quiet small">
            <Rich>{block.by}</Rich>
          </p>
        </>
      );
    case "words":
      return (
        <>
          <Title of={block} />
          <Rows
            rows={block.rows.map((r) => ({
              text: r.text,
              meaning: r.meaning,
              note: r.example.length ? [{ target: r.example }] : [],
            }))}
          />
        </>
      );
    case "examples":
    case "ladder":
      return <Rows rows={block.rows} />;
    case "pattern":
      return <Pattern block={block} />;
    case "mistake":
      return (
        <div class="mistake">
          <p class="wrong">
            <Target>{block.no}</Target>
          </p>
          <p class="yes">
            <Target>{block.yes}</Target>
          </p>
          <p>
            <Rich>{block.why}</Rich>
          </p>
        </div>
      );
    case "signs":
      return <Signs rows={block.rows} />;
    case "strokes":
      return (
        <>
          <Title of={block} />
          <Signs rows={block.rows} />
          <Rows
            rows={block.words.map((r) => ({
              text: r.text,
              meaning: r.meaning,
              note: r.letters.length ? r.letters : [{ target: r.reading }],
            }))}
          />
        </>
      );
    case "recall":
      return <Hidden rows={block.rows.map((r) => ({ text: r.text, answer: [{ target: r.answer }] }))} />;
    case "can":
      return <Hidden rows={block.rows.map((r) => ({ text: r.goal, answer: [{ target: r.text }] }))} />;
    case "tones":
    case "pitch":
      return (
        <div class="tunes">
          {block.rows.map((r, i) => (
            <div key={i}>
              <Curve heights={r.heights} {...("beats" in r && { beats: r.beats })} />
              <p>
                <Target>{r.text}</Target> <Hear text={r.text} />
                <small>
                  {"name" in r && (
                    <>
                      <Target>{r.name}</Target>
                      {": "}
                    </>
                  )}
                  <Rich>{r.meaning}</Rich>
                </small>
              </p>
            </div>
          ))}
        </div>
      );
    case "say":
      return (
        <>
          <Paragraphs rows={block.text} />
          <ul class="pairs">
            {block.rows.map((row, i) => (
              <li key={i}>
                {row.map((x, j) => (
                  <span key={j}>
                    <Target>{x}</Target> <Hear text={x} />
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </>
      );
    case "role":
      return (
        <div class="roles">
          {block.cards.map((card, i) => (
            <section key={i}>
              <h4>
                <Rich>{card.name}</Rich>
              </h4>
              <ol class="list">
                {card.items.map((x, j) => (
                  <li key={j}>
                    <Rich>{x}</Rich>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      );
    case "real":
      return <Real block={block} />;
    case "write":
      return (
        <>
          <Title of={block} />
          <Blocks blocks={block.text} />
          <Answers>
            <Paragraphs rows={block.example} />
          </Answers>
        </>
      );
    case "puzzle":
      return (
        <>
          <Title of={block} />
          <Rows rows={block.rows} />
        </>
      );
    case "picture":
    case "pictures":
      return (
        <div class="pictures">
          {block.rows.map((r, i) => (
            <figure key={i}>
              <Drawing name={r.picture} />
              <figcaption>
                <Rich>{r.caption}</Rich>
              </figcaption>
            </figure>
          ))}
        </div>
      );
    case "exercise":
    case "try":
      return <Exercise block={block} />;
    case "sources":
      return (
        <div class="quiet small">
          <Blocks blocks={block.blocks} />
        </div>
      );
    default:
      return (
        <section class={`part ${block.kind}`}>
          <Title of={block} />
          <Blocks blocks={block.blocks} />
        </section>
      );
  }
}

function Talk({ block }: { block: BlockOf<"talk"> }) {
  const { source } = useStage();
  const people = [...new Set(block.rows.map((r) => r.who))];
  return (
    <div class="talk">
      {block.rows.map((r, i) => (
        <div key={i} class={people.indexOf(r.who) % 2 ? "line right" : "line"}>
          <Face who={r.who} />
          <div>
            <b class="who">
              <Rich>{source.unit.people[r.who]?.name ?? [r.who]}</Rich>
            </b>
            <p class="said">
              <Tappable glosses={r.glosses}>{r.text}</Tappable> <Hear text={r.text} who={r.who} />
            </p>
            <p class="quiet">
              <Rich>{r.meaning}</Rich>
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The parts of a sentence, and below each part its meaning and the other words that fit there. */
function Pattern({ block }: { block: BlockOf<"pattern"> }) {
  return (
    <table class="pattern">
      <tbody>
        <tr>
          {block.parts.map((x, i) => (
            <th key={i} scope="col" class={block.change[i] ? "change" : ""}>
              <Target>{x}</Target>
            </th>
          ))}
        </tr>
        <tr class="quiet">
          {block.meanings.map((x, i) => (
            <td key={i}>
              <Rich>{x}</Rich>
            </td>
          ))}
        </tr>
        {block.more.map((row, i) => (
          <tr key={i}>
            {row.map((x, j) => (
              <td key={j} class={block.change[j] ? "change" : ""}>
                <Target>{x}</Target>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A sign, a menu, a note or a chat of real life. */
export function Real({ block }: { block: BlockOf<"real"> }) {
  return (
    <div class={`real ${block.form}`}>
      {block.title && plain(block.title) && (
        <p class="head">
          <Target>{block.title}</Target>
        </p>
      )}
      {block.rows.map((r, i) => (
        <p key={i} class={r.me ? "me" : ""}>
          <Tappable>{r.text}</Tappable>
          {r.second && (
            <span class="second">
              <Target>{r.second}</Target>
            </span>
          )}
        </p>
      ))}
    </div>
  );
}

/** The way of the voice. The heights go from 1 to 5. */
export function Curve({ heights, beats }: { heights: readonly number[]; beats?: readonly string[] }) {
  const { tag } = useStage();
  const [wide, y] = [beats ? 56 * heights.length : 140, (h: number) => 90 - h * 15];
  const x = (i: number) => (beats ? 28 + i * 56 : 12 + (i * (wide - 24)) / Math.max(heights.length - 1, 1));
  const line = heights.map((h, i) => `${x(i)},${y(h)}`).join(" ");
  return (
    <svg class="curve" viewBox={`0 0 ${wide} ${beats ? 112 : 90}`} width={wide} aria-hidden="true">
      <path class="level" d={`M0 ${y(1)}H${wide}M0 ${y(5)}H${wide}`} />
      <polyline points={line} />
      {beats?.map((b, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(heights[i] ?? 1)} r="6" />
          <text x={x(i)} y="108" lang={tag}>
            {b}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Questions for the memory. The answer stands behind a button. */
const Hidden = ({ rows }: { rows: readonly { text: Text; answer: Text }[] }) => (
  <ul class="hidden-rows">
    {rows.map((r, i) => (
      <li key={i}>
        <details>
          <summary>
            <Rich>{r.text}</Rich>
          </summary>
          <p>
            <Rich>{r.answer}</Rich>
          </p>
        </details>
      </li>
    ))}
  </ul>
);

function Answers({ children }: { children: ComponentChildren }) {
  const { t } = useStage();
  const [open, setOpen] = useState(false);
  return open ? (
    <div class="answers">{children}</div>
  ) : (
    <button type="button" class="link" onClick={() => setOpen(true)}>
      {t.answers}
    </button>
  );
}

function Exercise({ block }: { block: BlockOf<"exercise"> | BlockOf<"try"> }) {
  const { sounds } = useStage();
  const line = (x: ExerciseItem, i: number) => (
    <li key={i}>
      <Rich>{x.text}</Rich>
      {x.heard && (sounds.of(plain(x.heard)) ? <Hear text={x.heard} /> : <Target>{x.heard}</Target>)}
    </li>
  );
  const some = block.items.some((x) => x.answer);
  return (
    <section class="exercise">
      <Title of={block} />
      <Blocks blocks={block.text} />
      {block.bank.length > 0 && (
        <ul class="bank-words">
          {block.bank.map((x, i) => (
            <li key={i}>
              <Rich>{x}</Rich>
            </li>
          ))}
        </ul>
      )}
      {block.items.length > 0 && <ol class="list">{block.items.map(line)}</ol>}
      {some && (
        <Answers>
          <ol class="list">
            {block.items.map((x, i) => (
              <li key={i}>
                <Rich>{x.answer?.text ?? []}</Rich>
              </li>
            ))}
          </ol>
        </Answers>
      )}
    </section>
  );
}
