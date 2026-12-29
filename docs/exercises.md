# The exercises

The function `make` makes the exercises of one unit from the data of a course. It needs no screen, no network and no audio file.

```ts
import { make } from "language3-app/exercises";

const { exercises, missing } = make(course, "a1-u03", "2026-12-29");
```

`course` is the output of `lhb join`, the same as for [the answer check](answer-check.md). The third value is the seed. The same course, unit and seed give the same exercises in the same order. Another seed gives other sentences and another order of the options.

A type has at most 3 to 6 exercises in one unit, so that a lesson is not too long. With the option `{ all: true }` as the fourth value there is no such limit. [A review](today.md) uses it, because each item needs an exercise. Then `match` has all new words with their sounds, and `echo` has all short sentences.

The result has no order for a learner. [The player](player.md) decides which exercises the learner gets, and when.

## The types

| Type | The learner | Made from | Event |
| --- | --- | --- | --- |
| `show` | sees a new word in a sentence, and goes on | each new word, and the first sentence that has it | none |
| `match` | joins words with meanings or with sounds | the new words, five at most in one exercise | `read`, `hear` |
| `pair` | hears one of two near words, and picks it | the examples of a sound contrast | `hear` |
| `tone` | hears a word, and picks its tone or its pitch | a contrast of the kind `tone` or `pitch` | `hear` |
| `hear-pick` | hears a sentence, and picks the meaning | the sentences that are not only in the story | `hear` |
| `dictation` | hears a sentence, and types it or builds it from tiles | a sentence of 2 to 10 words | `hear` |
| `tiles` | puts the words of a sentence in order | a sentence of 3 to 10 words | `read` |
| `gap` | types the word that is missing | each new word, and one sentence that has it | `write` |
| `change` | changes a sentence into another one | two sentences of the same pattern | `write` |
| `say-in` | reads a situation, and types what to say | the questions of the unit | `write` |
| `echo` | listens, records, and compares | one sentence of each pattern | `say` |
| `answer-aloud` | hears a sentence of the scene, and says an answer | two lines of the scene that follow each other | `say` |
| `role` | plays one person of the scene | the scene | `say` |
| `story-ask` | answers a question about the story | the lines of the story | none |

`missing` has each type that the unit cannot give, with the reason. For example, the course for Latin has no contrast of tones, so `missing` has `{ type: "tone", reason: "the course has no contrast of tones or of pitch" }`.

## The fields of each exercise

| Field | Meaning |
| --- | --- |
| `id` | The name of the exercise, as `a1-u03/gap/vi.w.uong`. It does not have the seed. With another seed, the same id can have another sentence or other options |
| `type`, `unit` | The type, and the unit that it comes from |
| `trains` | The skills that the exercise names to the learner |
| `event` | The skill of the events in [the log](progress.md). It is `null` when the exercise makes no event |
| `items` | The words, the pattern, the question or the contrast that the exercise trains. The app writes one event for each |
| `needs` | `listen`, `speak`, or both. The app uses it for "I cannot listen now" and "I cannot speak now" |
| `tries` | How many tries the learner has. It is 1 when there are only two options, and 0 when the learner judges alone |

The other fields are different for each type. [src/exercises/types.ts](../src/exercises/types.ts) describes them.

An exercise can have more than the learner may see. For example, a word in `match` has its meaning, and `gap` has the full sentence in its clip. The screen shows only what the type needs.

## The audio

The module does not look for audio. A clip is `{ of, text }`: the id of a word, of a sentence or of a contrast, and the text that the voice says. The app looks in its pack for the record `<of>-<voice>`. A contrast has many examples, so its records have the name of the example too, as `<of>-<example>-<voice>`, and the app takes the one with the same text. When there is no such record, the app does not show an exercise that has `listen` in `needs`.

No tool makes clips for the examples of a contrast yet. So `pair` and `tone` have no audio now.

## The answers

| Function | Use |
| --- | --- |
| `checkText(course, exercise, text)` | A text that the learner wrote |
| `checkTiles(course, exercise, places)` | The tiles, as places in `tiles`, in the order of the learner |
| `checkChoice(exercise, place)` | The option that the learner picked |
| `checkMatch(exercise, places)` | The pairs. The result has the places on the left that are wrong |

`checkText` and `checkTiles` use [the answer check](answer-check.md), so the rules for tones, marks and typing errors are the same for each type.

## How the module picks

- Two meanings are never options together when one is a part of the other. "How much is it?" is not a wrong option for "For here, please. How much is it?"
- `gap` does not ask for a word when another word of the unit has the same meaning. When the sentence needs another form than the word list, the field `base` gives the form of the list. So the learner knows that the ending is the question.
- `tiles` takes a sentence with a question first, because the question also has the other orders that are right.
- `change` first takes a sentence with a question. Then the question gives the situation and all accepted answers. If there is none, it takes two sentences that differ in one place, and `swap` names the words that go out and the meanings that come in.
- `role` and `answer-aloud` give the learner the person whose sentences the questions ask for.
- `pair` and `tone` use the contrast of the unit first, and then the ones that are hard for the speakers of the source language.

When the script writes the tones, `tone` finds the tone of an example from its marks. For another script, the columns of the examples must be in the order of `items`.

## Limits

- The course does not say which sentence is the past, the negative or the question of another one. So `change` only makes another sentence of the same pattern.
- `gap`, and `change` with `swap`, accept the text of the course and nothing else. Another right word or another right order counts as wrong. The same is true for `tiles` when the sentence has no question.
- The course has no questions about its stories. So `story-ask` can only ask who says a line, what comes next, and what somebody says in the story. It trains no item, so it makes no event.
- The course has the ids of the people and not their names. So `who` and the options of a question about people are ids, as `lan`.
- No learner has used these exercises, and no native reader has read the units of the tests.
