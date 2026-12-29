# The lesson player

The player leads a learner through one unit from start to end. It decides what comes next, what the learner sees after a mistake, and what goes to the log. The file `src/player/player.ts` has these rules, and it knows no screen. The files in `src/ui/` draw it.

```ts
import { Player } from "language3-app/player";

const player = new Player({ course, unit: "a1-u03", journal, keeper });
player.view; // { kind: "step", phase: "ask", exercise: { type: "show", ... }, part: 1, number: 1, ... }
await player.next();
```

`course` is the field `course` of a pack. `journal` is [the log of progress](progress.md). `keeper` keeps the place of the learner, and it has two functions: `get` and `set`.

`unit` can also be a list of exercises. Then the player leads the learner through [a review](today.md). It has one part, and `player.unit` is not there.

## What the learner sees

| `view.kind` | The screen | How the learner goes on |
| --- | --- | --- |
| `step` | One exercise | `write`, `build`, `pick`, `join` or `speak`, and then `next` |
| `rest` | The end of a part | `next`, or the learner closes the page |
| `wait` | Some exercises wait, because the learner could not listen, speak or type | `resume` or `finish` |
| `end` | The report of the unit or of the review | `restart`, or the link to [Today](today.md) |

## The readings

A word in a script that is new for the learner has readings, as pinyin, or kana and Latin letters. Under each exercise there is one button for each reading that the learner of this unit can see. The learner can show or hide each reading alone, at any time. A course with no readings has no such buttons.

- The choice is an event of the kind `setting` in [the log](progress.md), with the name `reading/<language>/<reading>` and the value `true` or `false`. So the device keeps it, and it counts for all units of the language.
- An exercise about the script shows only the question before the answer: the word with no reading and no sound, or one reading. The buttons do not change this. After the answer, the learner sees the word with the readings that are on.
- `player.readings` gives the names, `player.shows(name)` says if a reading is on, and `player.showReading(name, on)` changes it.

## Writing by hand

When the course has strokes, the end of a part and the end of the unit have the button "Write the new characters by hand". It opens the field of [writing.md](writing.md) with the characters of the new words of the part, or of the whole unit. Each character comes one time, with a word that has it, its reading and its meaning.

This is extra. It makes no event in the log, it is not in the report, and the learner can stop at each character. A course with no strokes has no button, and its page loads nothing for it. `player.met` gives the new words.

## A mistake

1. The learner gives a wrong answer. The phase goes from `ask` to `again`. The screen says "Not yet. Try once more." and names the kind of the difference, for example another tone or a missing word. It does not say the right answer. When the course has a note about this mistake, the learner sees it, but not when the note has a word of the answer.
2. The learner tries again. The phase is now `done`. When the second answer is wrong too, the screen shows the right answer.

When the learner writes, joins or puts words in order, there is also the button "Show the answer". A question with only two options, as "Which word do you hear?", has one try, because a second try would show the answer.

An exercise that the learner did not know comes back after four others, two times at most. In the last part there can be less than four others.

## The order

`src/player/path.ts` makes the order. It has these rules:

- A part has at most three new words, and it is about as long as one lesson.
- An exercise comes only when the learner has met all new words that it uses.
- From the second part, a part starts with exercises that have old words, when there are some.
- Two exercises of the same type do not follow each other, when there is another choice.
- The scene and the questions about the story come last.

## When the learner cannot listen, speak or type

Each exercise that needs the ears, the voice or a keyboard for another script has a button: "I cannot listen now", "I cannot speak now" or, for example, "I cannot type Chinese now". Then all exercises with this need wait until the end of the unit. This is not a mistake, and it makes no event. At the end the learner can do them, or finish without them.

- When the device has no clip for an exercise, the exercise is not there. The end of the unit says how many are missing.
- Only the exercises that ask for the script itself need the other keyboard. The learner can write a reading and most other answers with a usual keyboard, until the unit in `accept_until`.
- When there is no microphone, the learner says the sentence aloud and compares it with no recording.
- No program judges the speaking. The learner says "I said it" or "Not yet". The report says this too.
- A recording stays in the memory of the page, and it is gone at the next exercise.

## The log

The player writes one event for each item of an exercise, with the skill and the type that [exercises.md](exercises.md) names. The grade is `good` for a right first answer, `hard` for a right second answer, and `again` for all else. In `match`, each word has its own grade. At the end, the player writes one event of the kind `unit`. Its id has the language in front, as `vi-a1-u03`, because all languages have a unit `a1-u03`.

## The place

After each answer, the app keeps the place in the browser, in `localStorage`, under the name `place/<pair>/<unit>`. It has the seed, the exercises that are still to do and the wrong tries of the open exercise. So a learner who closes the page comes back to the same exercise, with the same hint. The text in a field that the learner did not send is not kept.

The place is on one device only. It is not a part of the log, so it does not move to another device. When two pages show the same unit, the place of the last change counts.

## Finger, keyboard and screen reader

- Each button and each field is at least 44 pixels high and wide.
- To put words in order, the learner presses them. There is nothing to drag. The learner can also type the sentence.
- To join words, the learner presses one word on each side.
- Each action has a button that the Tab key reaches. The row of letters is one stop, and the arrow keys go from letter to letter.
- After an answer, the focus goes to the button "Next". After "Next", it goes to the field or to the heading of the new exercise.
- The result is in a part of the page with the role `status`, so a screen reader says it. A sign and a word say what a colour says.
- The key Enter that ends a word of an input method does not send the answer.

## The words of the screen

The texts are in `src/ui/texts/`, one file for each language of learners. The app loads the file for the source language of the course. A new language of learners is a new file with the same names, and no code changes. `test/texts.test.ts` compares the names and the places for values.

## How we test it

- `test/player.test.ts` goes through the unit of all six test courses. It checks the order, the hint before the answer, the log, the lists that wait, the switch of the readings and the place.
- `npm run screen` goes through three whole units in Chrome. The first run uses keys only, on the course of Vietnamese for Chinese speakers. The other two use taps only, on the courses of Chinese and of Japanese for English speakers. In these two, the script also hides all readings, opens the page again and shows the readings again. A shorter run looks at the Vietnamese texts.
- In these runs, some first answers are wrong. The script checks that the hint does not have the answer, that the focus is at the right place, and that the log has the right events. It also closes the page after a wrong answer and opens it again.
- In each new state, axe looks for faults in names, roles and contrast. In dark colours it looks only at the contrast. The script also looks for parts that are too wide or too small.

## Limits

- Nobody used a real screen reader. axe and the checks of the focus find many faults, but they do not say that a person can use the player well.
- We did not test on a real phone, in Safari or in Firefox. The taps are taps of Chrome, and a script puts the text into the field.
- We did not test a real input method. The script only sends the key event that an input method sends.
- No learner has used the player. No native reader has read the Vietnamese and Chinese texts of the screen.
- The clips in the tests are silent. The courses have no clips for the examples of a sound contrast yet, so a learner does not get `pair` and `tone` now.
- Some of the first parts have only new words, because each sentence of the unit has a word that comes later.
- The course has the ids of the people and not their names. The screen shows the id with a capital letter.
