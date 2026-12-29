# The words of a learner

The screen Words shows each word that the learner met, and it finds each word of the course. It works with no network, because the course is on the device.

## The screen

- The word of the last exercise comes first. The screen shows 50 words, and a button shows more.
- Each word has its readings, its meaning, its state, one sentence with its meaning, and buttons to hear the word and the sentence.
- The sentence is the first one of the course that uses the word.
- A button to hear a text is there only when the device has the clip.
- A reading that the learner turned off in a lesson is not there. A word keeps only the readings that the learner could see in its unit.
- A search also finds words that the learner did not meet yet. They have the state New.

| State | Meaning |
| --- | --- |
| New | The learner did not meet the word |
| Met | The learner answered an exercise with the word |
| Practised | The learner gave three right answers or more, on two days or more |
| Known | The learner remembered the word after seven days or more, to understand it and to use it |
| Solid | The same, and one time after 60 days or more |

[progress.md](progress.md) describes the log that the states come from.

## The search

The search looks in the text of a word and its forms, in its readings, and in its meanings.

```ts
import { WordList } from "language3-app/words";

const list = new WordList(course);
list.find("ca phe"); // [{ word: { text: "cà phê", ... }, unit: "a1-u03", sentence: { ... } }]
list.met(fold(journal.events)); // the words that the learner met
```

- A text that is equal to the query comes first. Then come the texts that start with it, the texts that have a word that starts with it, and the texts that have it at another place.
- A query with no marks also finds words with marks, so `ca phe` finds `cà phê`. A word with no marks comes before a word with marks when both are equally near.
- A query with marks finds only words with the same marks. When the course has none, the marks do not count.
- The rules of the language count, as in [the answer check](answer-check.md). So `sandvicxo` finds `sandviĉo`, and `kouhii` finds `コーヒー`.
- The learner can leave out spaces. In a reading with numbers for the tones, `ni3hao3` finds the same words as `nihao`, because the search does not compare the numbers.
- One letter finds only the words that start with it. One character of a script with no capitals can be at each place.

No file of the search names a language. The rules come from the course, and a short list has the letters that Unicode does not take apart, as `đ` and `ł`.

## What is tested

`test/words.test.ts` looks for each word of each test course by its text, its forms, its readings and its meanings, and also with no marks. `npm run screen` opens the screen in Chrome after a whole unit and compares it with the log. `npm run offline` searches with no network.

## Limits

- No native reader has read the Vietnamese and Chinese texts of this screen.
- The learner cannot change the readings on this screen.
- The search does not find a word with a typing error.
- The walk mode, which plays the words with the screen off, is not there yet.
