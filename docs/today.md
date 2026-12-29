# The day of a learner

The app opens with the screen Today. It shows the plan of the day in minutes, and one button to start.

## The screens

| Address | Screen | What the learner does there |
| --- | --- | --- |
| `#today` | Today | Starts the review or the lesson of the day, sees the last seven days, and sets the minutes for each day |
| `#path` | Path | Sees all units of the course with their states, and opens one |
| `#words` | Words | Sees [the words](words.md) that the learner met, and searches in all words of the course |
| `#review` | A review | Does the exercises that the plan chose |
| `#lesson/a1-u03` | A unit | Goes through the unit with [the lesson player](player.md) |

- The address says which screen is open, so the button "back" of the browser works. An address that the course does not have opens Today.
- The learner can open each unit on Path at all times. No unit is locked.
- Today shows the minutes of the review and of the lesson. It never says how many reviews wait.
- The setting for the minutes is an event of the log, so it goes with the progress. The learner can choose from 5 to 60 minutes.
- Under the plan, the learner can save the progress as a file and load the file of another device. [progress.md](progress.md) describes the file.
- After a review the learner goes back to Today, and Today makes the plan again.
- The app keeps no place for a review. A learner who closes the page gets a new review from the log, and the answers so far count.
- When a new screen opens, the page goes to its top and the focus goes to its heading.

## The function `today`

The function `today` says what a learner does today, in minutes, and what comes next. It reads the course, the [log of progress](progress.md), the places in the units and the time. It knows no screen.

```ts
import { Player, today } from "language3-app/player";

const day = today(course, journal.events, { now: Date.now(), zone: 420, placeOf: (unit) => readPlace(keeperOf(unit).get()) });
// { minutes: 15, done: 0, review: 6, lesson: 9, next: { kind: "review" }, no: undefined, week: [...], units: Map, exercises: [...] }

const review = new Player({ course, unit: day.exercises, journal, keeper });
```

| Field | Meaning |
| --- | --- |
| `minutes` | The minutes that the learner wants to learn each day. It is 15, and the setting `minutes` changes it |
| `done` | The minutes that the learner learned today |
| `review` | The minutes of the reviews that this day still needs |
| `lesson` | The minutes for a lesson. It is 0 when today has no lesson, or when the learner has done enough |
| `next` | `review`, or `lesson` with its unit. It is not there when today has nothing more |
| `no` | Why there is no lesson: `back` after a pause, `hard` when the learner forgot much, or `end` after the last unit |
| `week` | The last seven days, and if the learner learned on each one |
| `units` | `new`, `begun` or `done` for each unit |
| `exercises` | The exercises of the next review |

## The rules of the plan

- The review comes first, and then the lesson. [reviews.md](reviews.md) says how the engine chooses the reviews.
- A learner who closed the page in a lesson today goes on with this lesson. The reviews come after it.
- The next unit is the one that the learner began. When there is none, it is the first open one after the unit that the learner finished last. So a learner who jumps over some units does not go back to them.
- To open a unit and to look at it is not a start. The unit begins with the first exercise that the learner does.
- The learner can open each unit at all times. The plan is only advice.
- A day without learning has no penalty. The week shows it, and there is no number that goes back to 0.

## The exercises of a review

One session has at most 30 reviews, because the plan can change when the learner needs more time. One exercise can renew many items, so a session has fewer exercises than reviews.

- An exercise is good for a review when it makes an event for this item and this skill.
- All words of the exercise are words that the learner has met.
- The device has all clips of the exercise.
- Two exercises of the same type do not follow each other, when there is another choice. The one that renews more items comes first.
- The type `role` is long, so it comes only when no other exercise trains the item.

A lesson has a few exercises of each type, and that is not enough for a review. With these limits, most reviews in the test courses had no exercise. So a review uses `make` with the option `all`, and then each word has an exercise to hear, to read and to say.

The player writes the events of a review with `part: "review"` and the name of the model of memory. A review has no event of the kind `unit`.

## What is measured

`test/today.test.ts` goes through the unit of each test course and through the reviews of the next 24 days. Each review that a day plans for a word has an exercise that renews it.

For a course with 100 units and a log with 16,300 events, one call of `today` needs 0.4 to 0.5 seconds of processor time on a small Linux server. That server did much other work at the same time, and we did not measure a phone.

`npm run screen` goes through the screens in Chrome. After a whole unit, it opens the review of the day and does it. It compares the log with the answers, and it looks at the state of the unit on Path. It also changes the minutes and loads the page again. One run opens the second unit of a course from Path before the first unit is done.

## Limits

- No native reader has read the Vietnamese and Chinese texts of these screens.
- The learner in the tests is a program that knows all answers. So the tests say nothing about how well people learn.
- The test courses have one unit. The tests with more units use copies of it with other ids.
- A word can come back only with the sentences of its own unit.
