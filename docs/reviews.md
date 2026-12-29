# The plan of the reviews

The function `plan` says which reviews a learner needs today. It reads the state that comes from the [log of progress](progress.md) and the time, and nothing else. So two devices with the same log make the same plan.

```ts
import { fold } from "language3-app/progress";
import { grade, plan } from "language3-app/review";

const today = plan(fold(journal.events), { now: Date.now(), zone: 420 });
// { minutes: 15, reviews: [{ item: "vi-ca-phe", skill: "hear", recall: 0.71 }, ...], seconds: 312, lesson: true, back: false }

await journal.record({ kind: "answer", item: "vi-ca-phe", skill: "hear", grade: grade(["wrong", "right"]), part: "review", seconds: 9, model: "fsrs-7" });
```

| Field | Meaning |
| --- | --- |
| `minutes` | The time that the learner gave for the day |
| `reviews` | The reviews that this day still needs, the most fragile first. `recall` is the chance that the learner knows the item now |
| `seconds` | The time that these reviews need |
| `lesson` | False on a day that is better without a new lesson |
| `back` | True on the first day after a pause of a week or more |

The plan does not say how many reviews wait for a later day. An app must not show this number to the learner.

## The model of memory

The model is FSRS-7, from the package [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 6.0.1. The package has the models FSRS-3 to FSRS-7, and the engine loads only FSRS-7. It uses the default weights of the package, and it does not fit them to a learner.

`Scheduler` is a small interface with one function, so another model can take its place. The engine makes each memory again from the answers in the log. So a new model needs no change of old data.

FSRS-7 works with parts of a day, so a second review on the same day counts. An item that the learner did not know is due again after some seconds. A first `good` gives a gap of about 8 days with a target of 0.88, and a first `easy` gives a gap of about 81 days.

The model uses `Math.pow` and `Math.exp`. Two JavaScript engines can give a last digit that is not the same. Then the time of a review can differ by a very small part, and a review near midnight can fall on another day. The levels of the items do not use the model, so they are always equal.

## The four skills

An item has its own memory for each skill: `hear`, `read`, `say` and `write`. The skills open one after the other:

| Skill | Opens |
| --- | --- |
| `hear` and `read` | With the first answer of the item |
| `say` | After the second right answer of the item |
| `write` | After the third right answer, and only if the setting `write` is true |

A skill that opens has its first review on the next day or later.

A learner only writes a pattern or an answer to a question. For an item where all answers are in `write`, this skill is open from the first answer, also without the setting, and the other skills do not open.

The option `can` removes reviews that are not possible now. Use it when the learner cannot speak, or when the course does not have an item. The function can need much time, so `plan` asks it only for the reviews that fit in the day. In the two weeks after a pause it asks for all of them, because the plan spreads them. [today.md](today.md) describes the function that the app uses.

## The grade of an answer

`grade` makes the grade from the verdicts of the [answer check](answer-check.md) for all attempts of one question.

| Attempts | Grade |
| --- | --- |
| Wrong two times, or wrong at the end | `again` |
| Wrong one time and then right, `almost`, or right after a hint | `hard` |
| Right | `good` |
| Right, and the learner says that it was too easy | `easy` |

The time of an answer does not change the grade, because some people type slowly. An exercise that the learner skips has no grade and makes no event.

An exercise where the learner chooses an answer shows that the learner hears or reads an item. It must not make an event for `say` or `write`.

## The rules of a day

- A review is due today when the recall falls to the target before midnight of the learner. The target is 0.88. The setting `recall` changes it, from 0.80 to 0.93.
- The day has 15 minutes. The setting `minutes` changes it.
- The review takes at most 60 per cent of the day. This is true for a short day too. The reviews that the learner did today count.
- The item with the lowest recall comes first. A review that does not fit waits for the next day.
- The time of a review is the median of the last 50 answers in the skill. With fewer than 10 answers it is 8 seconds.
- There is no new lesson when the learner knew less than 75 per cent of the reviews of the last seven days. This rule needs 20 answers or more.

The time of a review is an estimate. A learner who is slower today needs more time than the plan says. So an app must call `plan` again during the review, for example after each 30 answers.

## After a pause

A pause is a week or more without an answer. On the first day after it there are at most 10 reviews and no new lesson. The engine takes the items with a recall near 0.5. An item with a very low recall is nearly lost, and an item with a high recall is safe, so both can wait.

The other reviews are spread over the next 14 days. The rule of 60 per cent is still true on these days.

## What is measured

The tests give these numbers. They ran on a Mac and on a small Linux server.

| Test | Result |
| --- | --- |
| A year with 25,550 answers from two devices: union, state and plan | 0.17 to 0.48 seconds of processor time |
| 180 days with 15 minutes and a recall of 0.8 | At most 9.0 minutes of review in a plan |

The time on the clock was between 0.7 and 3.9 seconds, because both computers did much other work at the same time. The test checks the processor time.

In the test of 180 days, the learner needs up to 9.3 minutes in fact, because some answers take longer than the median. No phone was measured. The learner in this test is a program that knows each item with the same chance, so the test says nothing about how well people learn.

## What is not here

The plan does not know that two words look alike, that two words are of the same family, or that a word is easy for a learner because it is nearly the same in another language. A word that the learner met in a story does not change a date. A wrong tone makes only the item due, and not the sound. One review is one item, so an exercise that renews many items at once has to write one event for each item.
