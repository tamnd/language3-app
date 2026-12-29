# Writing of characters by hand

The learner writes one character in a square, stroke by stroke, with a finger, a pen or the mouse. The field checks each stroke when the pen goes up. The lesson player has a button for it at the end of each part and at the end of the unit. [player.md](player.md) describes the button.

```ts
import { openWriting } from "language3-app/writing";

const writing = await openWriting(index, get);
const remove = writing?.field(element, writing.characters[0], "en", (written) => next(written));
```

`index` is the index of the pair, and `get` gives the bytes of a file of the index. The third argument is the language that the learner knows. The function at the end gets the result of each attempt, and `remove` takes the field away.

## What loads, and when

`openWriting` looks for a file with the kind `strokes` in the index. With no such file, it gives `undefined`, and nothing more loads. With one, it loads the code of the field and the strokes at the same time. The index decides this, so no source file names a language.

| File | Size with gzip |
| --- | --- |
| The code of the field, with its library | 11 KB, or 6 KB in a page that has the library already |
| The strokes of 231 Japanese characters | 69 KB |
| The strokes of 183 Chinese characters | 169 KB |

The bundler must put the field into a file of its own. For esbuild, this is the option `splitting`, and `scripts/build.mjs` uses it. The service worker keeps this file with the other files of the app, about 6 KB with gzip. It does this for each course, so the field also opens with no network. The page itself loads the file only when the learner presses the button.

When the index has strokes, `keep` also puts them on the device. So they are there with no network.

## How the check works

The check compares the line of the learner with a line in the middle of the expected stroke. It puts 32 points on each line at equal steps. All limits are parts of the side of the square.

| Fault | When |
| --- | --- |
| `tap` | The line is shorter than 0.02. It does not count as a mistake |
| `shape` | The directions of the two lines do not agree. The mean cosine is less than 0.7 |
| `size` | The line is longer than 1.8 times the stroke and 0.1, or shorter than half of the stroke less 0.05 |
| `place` | The middle of the line is more than 0.2 from the middle of the stroke |
| `direction` | The line fits when we turn it round |
| `order` | The line fits a later stroke, and it is nearer to that one |

Two strokes can look the same, as the two lines of `二`. Then a line can fit the expected stroke and a later one. It gets the fault `order` only when the later stroke is three times nearer.

We chose the limits with the strokes of the two packs and with changes by chance. No limit comes from the writing of a real learner.

## What the numbers are

`test/writing.test.ts` uses all characters of the two packs: 914 strokes for Japanese and 1412 for Chinese. For the small, middle and large changes, each stroke is drawn 10 times.

| Lines | Japanese | Chinese | The check should |
| --- | --- | --- | --- |
| The exact strokes | 914 of 914 pass | 1412 of 1412 pass | pass them |
| Small changes | 9140 of 9140 pass | 14120 of 14120 pass | pass them |
| Middle changes | 9135 of 9140 pass | 14119 of 14120 pass | pass them |
| Large changes | 8930 of 9140 pass | 13916 of 14120 pass | pass them |
| The other direction, with small, middle or large changes | none passes | none passes | stop them |
| A later stroke in the place of an earlier one | 0 of 2453 pass | 0 of 5870 pass | stop them |
| The same, with small changes | 18 of 2453 pass | 8 of 5870 pass | stop them |
| A stroke of another character, by chance | 623 of 9140 pass | 884 of 14120 pass | stop most of them |
| The whole character at 0.8 of its size | 914 of 914 pass | 1412 of 1412 pass | pass them |
| The whole character at 1.2 of its size | 876 of 914 pass | 1412 of 1412 pass | pass them |

- **Small changes:** The points shake by 0.5 per cent of the side, and the stroke moves by up to 3 per cent. It changes its size by up to 8 per cent and turns by up to 5 degrees.
- **Middle changes:** The numbers are 1 per cent, 5 per cent, 15 per cent and 10 degrees.
- **Large changes:** The numbers are 1.5 per cent, 8 per cent, 20 per cent and 15 degrees.

The two small marks of `が` are the difficult case. They are short, parallel and very near. When a learner writes them in the wrong order and not exactly in their place, the check can miss it. When a learner writes the whole character too large, the check can say "comes later" for the first mark.

## What the learner sees

- After the first mistake at a stroke, a circle shows where the stroke starts, and a text says the place. After the next mistake, the stroke and an arrow show the way.
- When a stroke is right, the field draws the stroke of the pack in its place.
- "Show the next stroke" draws one stroke. "See the character" shows the full character under the field. "Clear" starts again, and "Skip" goes on.
- The result has the number of strokes, how many were right with no mistake and no help, how many the field drew, and if the learner looked at the character or skipped it.

With the keyboard, "Show the next stroke" goes through the character, and a text says the way of each stroke, as "Stroke 2 of 6: from centre to bottom left." A screen reader gets this text and the number of strokes. Drawing needs a finger, a pen or a mouse. When the learner asks for less motion, nothing moves.

The texts are in `src/writing/words.json`, in English, Vietnamese and Chinese. A new language needs only a new group in this file. With no group for the language of the learner, the texts are in English.

## The pack

The name is `<language>-strokes.<hash>.json`, and all pairs with the same target language use the same file. The entry in the index has `name`, `kind`, `licence`, `size` and `sha256`, and no `unit`. The kind is `strokes`.

| Field | Content |
| --- | --- |
| `schema` | The number 1 |
| `language` | The code of the target language |
| `licence` | The SPDX name of the licence. It is the same as in the index |
| `notice` | The full text of the licence |
| `about` | The first line of `strokes.jsonl` in [language3-data](https://github.com/tamnd/language3-data): the source, the version, the credit, the way to draw and the box |
| `characters` | The other lines of the file: a character and its strokes |

A pack has one source, because each source has its own order and its own licence. The Japanese order comes from KanjiVG and the Chinese order from Make Me a Hanzi. The field always shows the credit of its pack.

The command `lhb pack --strokes` of [language3-agent](https://github.com/tamnd/language3-agent) makes a pack from the folder `strokes` of language3-data. An app from before version 0.1.1 refuses an index with the kind `strokes`. So the new app must be on the server before the first index with strokes.

## Try it

```sh
node scripts/writing.mjs --out FOLDER
```

The folder then has a page as static files. Serve it, and open `?pair=ja-from-en&text=日本`. The pairs with strokes are `zh-from-en`, `zh-from-vi`, `ja-from-en` and `ja-from-zh`.

`npm run writing` uses this page in Chrome with a mouse, a finger, a pen and the keyboard. It looks for faults with axe in light and in dark, and it checks that each button has at least 44 pixels.

## What we do not know

- No learner has used the field. We do not know how often the check is wrong with real writing.
- We did not test on a real phone, with a real pen, with a screen reader, in Safari or in Firefox.
- No person who grew up with Vietnamese or Chinese has read the texts of the field.
- The Chinese order is the one of the source, for mainland China. The order in Taiwan is different for some characters, and the field does not have it.
- The field sees one stroke at a time. It does not say if the full character is well written.
