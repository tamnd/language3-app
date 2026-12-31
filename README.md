# language3-app

The app of Language 3.0 and its engine: one TypeScript library that checks answers, makes exercises and plans reviews, on the device and with no server.

Language 3.0 is a free and open way to learn a language. It has a path of small units, a handbook that explains the grammar, stories with the same people in each unit, and data that other projects can use. The first languages are Vietnamese, English, Chinese, Japanese, Esperanto, Latin and Sindarin, for people who speak English, Vietnamese or Chinese.

## State

Work in progress. The first goal is one unit on a phone with no network.

The answer check works. It says if an answer is right, and it names each difference: a wrong tone, a missing mark, another ending, a typing error, a missing word, or another order. The tests use small examples in six languages, and no learner has used it yet. [docs/answer-check.md](docs/answer-check.md) describes it.

The engine makes the exercises of a unit from the data of a course, in 16 types. A learner of a new script, as Chinese or Japanese, reads the new words, picks them and types them. [docs/exercises.md](docs/exercises.md) describes the types.

The engine makes a row of keys for the letters that a keyboard does not have, as `ĉ`, `ā` or the tones of Vietnamese. The letters come from the course. [docs/letters.md](docs/letters.md) describes it.

The app can check a pack, which is one file with a course or with the audio of a unit. It refuses a file with a wrong size or a wrong hash. [docs/packs.md](docs/packs.md) describes the packs.

The engine saves the progress of a learner as a log of events on the device. The logs of two devices join with no conflict, and a learner can save the log as a text file. [docs/progress.md](docs/progress.md) describes it.

The engine plans the reviews of each day with FSRS-7. Each item has its own memory for hearing, reading, saying and writing, and the review takes at most 60 per cent of the day. [docs/reviews.md](docs/reviews.md) describes it.

The engine makes the plan of a day: how many minutes of review, how many minutes of a lesson, and which unit is next. It finds exercises for the reviews that use only words that the learner has met. The screen Today shows this plan, and the screen Path has all units. [docs/today.md](docs/today.md) describes it.

The screen Words shows each word that the learner met, with its state, a sentence and its sound. Its search finds a word by its text, its reading or its meaning, with marks and with no marks. [docs/words.md](docs/words.md) describes it.

The lesson player leads a learner through one unit from start to end, with a finger or with a keyboard. After a mistake it gives a hint first and the answer second. It shows a preview course that no reader has read, no learner has used it, and we did not test it with a real screen reader. [docs/player.md](docs/player.md) describes it, and [docs/screen-choice.md](docs/screen-choice.md) says why the screens use Preact. After the first visit, the app also works with no network. [docs/offline.md](docs/offline.md) describes this and the updates.

A field for writing by hand checks the order and the direction of the strokes of a character. Its code and its strokes load only for a course that has strokes. The lesson player offers it at the end of each part. [docs/writing.md](docs/writing.md) describes it.

The online lessons are web pages, one for each unit of the books. A unit has six short rounds: listen, words, build, speak, read and write. The exercises come from the text of the book. A page works with no account, and after the first visit it works with no network. [docs/lessons.md](docs/lessons.md) describes them.

## The repositories

| Repository | Content |
| --- | --- |
| [language3](https://github.com/tamnd/language3) | The website of Language 3.0, and the place where the work is planned |
| [language3-courses](https://github.com/tamnd/language3-courses) | The courses of Language 3.0 as data |
| [language3-handbook](https://github.com/tamnd/language3-handbook) | The books of Language 3.0 |
| [language3-data](https://github.com/tamnd/language3-data) | Open language data of other projects that is under share-alike terms, with its sources, its licences and the scripts that fetch it |
| [language3-agent](https://github.com/tamnd/language3-agent) | The tools of Language 3.0 |
| [language3-app](https://github.com/tamnd/language3-app) | The app of Language 3.0 and its engine |

The plan of the work is in the [milestone issues of tamnd/language3](https://github.com/tamnd/language3/issues?q=is%3Aissue+label%3Akind%2Ftracking).

## Run the checks

You need Node 24 or later, Python 3 and Google Chrome.

```sh
scripts/ci.sh
```

The script installs the packages, and then it runs the style check, the type check and the tests. Last, it builds the app and uses it in Chrome, with a network and with no network.

## Build the app

```sh
npm run build -- --packs FOLDER
```

The folder `build` then has the app as static files. `FOLDER` has the packs that `lhb pack` made. Without `--packs`, the app has the small test course.

## Build the online lessons

```sh
scripts/lessons-release.sh ../language3-handbook
```

The file `dist/lessons.tar.gz` then has the lessons as static files. `npm run lessons` makes the lessons of the tests in the folder `build-lessons`, with no pictures and no sound.

## Help

You can help without code. A person who grew up with a language can read one unit in one or two hours. Look at the issues with the label [no-code](https://github.com/tamnd/language3-app/labels/no-code), and read [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT ([LICENSE](LICENSE)).
