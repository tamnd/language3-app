# The online lessons

An online lesson is a web page for one unit of a book. The book and the page have the same content: `python -m press.web` of [language3-handbook](https://github.com/tamnd/language3-handbook) writes a unit as a JSON file, and `scripts/lessons.mjs` makes the pages. No person writes exercises for the web. When the text of the book changes, the lesson changes with the next build.

No learner has used the lessons yet, and no person tested them with a real screen reader.

## The six rounds

| Round | What the learner does |
| --- | --- |
| Listen | Recalls sentences of earlier units, reads the scene, follows the dialogue as a chat, and answers questions about it |
| Words | Meets three new words, recalls them in another order, and meets the next three |
| Build | Sees the pattern in one line, repairs a mistake, and puts words in order |
| Speak | Follows the second dialogue, says pairs of sounds, and plays one person of the dialogue |
| Read | Reads a menu, a sign or a chat, and then the story |
| Write | Writes signs with their strokes, types answers, writes a short text, and says what the unit promised |

A round takes 2 to 4 minutes. `src/lessons/rounds.ts` counts the seconds of each card and leaves out the last questions when a round is too long. The round with the words can be longer, because all words of the unit come. At a high level, a round with a long story or with many words can take 7 minutes. The build lists these rounds.

The page can also show the whole unit as one text, with a tap for the reading and the meaning of a word. The address has `#view` then.

## The rules of learning

- One new thing stands on the screen.
- The learner answers first. The right answer comes after that, at once, with one short reason.
- A card with a wrong answer comes back in the same round, two times at most. At least two other cards stand between.
- After the first contact, the kinds of questions are mixed.
- A word has its sound at the first contact, when the book has a sound for it.
- A lesson starts with the block `recall` of the unit, or with up to four items that are due.
- An item comes back after 1, 3, 7, 16, 35 and 90 days. A wrong answer starts this again.
- A book can have no sound. Then a question for the ear shows its text and says so, or it does not come. No card has only a button to hear.
- Nothing is lost by a wrong answer. There are no points and no clock.

## One right answer

A program makes most of the questions, so a question can have two right answers by accident. These rules stop that:

- Two options of a question never have the same meaning, the same form or the same reading. `mixed` in `src/lessons/pool.ts` decides. It says "too near" when it is not sure, and then the two never meet.
- A question that the program makes has at least two wrong options. When the unit does not have them, there is no question.
- A question with a gap shows the meaning of the missing word and of the sentence, so only one word is right.
- The program asks for words in order only when the order of the language is fixed: in English, Vietnamese and Chinese. It also accepts the second right order of a sentence with a name, such as `Em tên là Lan` and `Tên em là Lan`.
- An answer with two parts, such as `accendit and everrit`, has no single right option. The learner compares it.
- The learner types only in a language with Latin letters, or the sound of a sign in Chinese and Japanese. For Korean and Hindi, the learner compares.
- A typed answer goes through the [answer check](answer-check.md) of the app.
- For a pair of sounds, the learner speaks and compares. The page does not judge a voice, and it never uses the microphone.

`src/lessons/faults.ts` looks for these faults in finished rounds. The build lists the faults of all units and then stops with an error, and the tests run it over all units in `test/lessons`. `LESSONS=FOLDER node --test test/lessons.test.ts` runs them over the units of all books. To read all cards of a unit as text, use `node scripts/exercises.mjs FOLDER [NAME]`.

## The files

`npm run lessons` makes the folder `build-lessons/lessons`. It is a part of the site:

| Path | Address | Content |
| --- | --- | --- |
| `index.json` | `/lessons/index.json` | One entry for each unit: `target`, `learner`, `level`, `unit`, `title`, `subtitle`, `minutes` |
| `learn/vi/a1/1/index.html` | `/learn/vi/a1/1/` | The page of a unit. `?from=vi` sets the language of the learner |
| `learn/sw.js` | `/learn/sw.js` | The service worker |
| `lessons/…` | `/lessons/…` | Code, style, fonts, units, pictures and sound. Each name has a hash |
| `lessons/licences.txt` | `/lessons/licences.txt` | The licence of each part |

The pages work with this policy: `default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. A page sends no request to another host.

`scripts/lessons-release.sh HANDBOOK` makes `dist/lessons.tar.gz` with the fonts, the pictures and the sound. The file `audio.toml` of the handbook says which books have a sound, and a script of the handbook gets and checks it. The script makes the books at the same time, and it makes all of them each time: this takes one to two minutes, so there is no cache of older builds. A sound or a picture that several books have is one file. The release of the app has this file, with the books of the newest release of the handbook, and the site takes it from there. The colours and the fonts are in `src/lessons/ui/tokens.css`, which is a copy of the file of the site. `src/lessons/ui/lessons.css` has the rest of the style.

## The storage

All progress stays in the browser, in `localStorage`:

| Key | Value |
| --- | --- |
| `lessons` | `{"vi/a1/1": 1}` for each unit that is done. The site reads it |
| `lessons.steps` | `{"vi/a1/1": {"listen": 1}}` for each round that is done |
| `lessons.items` | `{"vi-en": {"w:chào": [day, right, next day, step]}}` for each item. A day is a number of days from 1970 |
| `lessons.readings` | `on` or `off`: the readings above the signs |
| `theme` | `light` or `dark`. The site has the same key |

The first try of an item in a round counts. A second right answer on one day changes nothing.

## With no network

On the first visit, the page puts its own files and the files of its unit on the device. Then this unit opens with no network. The page says so when it is ready. The service worker takes a page from the network first, and from the device when there is no network. A file with a hash in its name never changes, so it comes from the device first.

## The tests

- `test/lessons.test.ts` and `test/lessons-session.test.ts` check the rounds of all units in `test/lessons`.
- `npm run lessons-screen` plays whole units in Chrome, on 390 and 1280 px, in the light and the dark theme. It gives wrong answers too, checks each screen with axe, and loads the page again with no network. It plays one unit with only the keyboard (`--keys`). With `-- --site https://example.org` it plays the units of a real site.

To refresh `test/lessons`, run `python -m press.web books --out FOLDER` in the handbook and copy the files.
