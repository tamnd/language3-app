# The row of letters

A learner often has no key for `ĉ`, `ā` or `ơ`. The class `LetterRow` makes the keys that an app shows above the keyboard. It is pure code: it draws nothing, and it needs no network.

```ts
import { LetterRow } from "language3-app/letters";

const row = new LetterRow(course);
row.keys;
// [{ kind: "letter", small: "ĉ", capital: "Ĉ", ways: ["cx", "ch"] }, ...]

const field = { text: input.value, start: input.selectionStart, end: input.selectionEnd };
row.press(field, row.keys[0]);
// { text: "ĉ", start: 1, end: 1 }
```

`press` gives the new text and the new place of the cursor. The third argument is `true` for a capital letter.

## Where the letters come from

`course` is the output of `lhb join`, or the field `course` of a pack. No source file names a language, so a new language needs no change of code.

| Field | Use |
| --- | --- |
| `rules.same.letters`, `rules.plain` | Letters of the language, and the other ways to type them |
| `rules.marks.tone` | Each tone gets its own key, so the row does not need a key for each letter with each tone |
| `units[].words[]`, `units[].sentences[]`, `units[].questions[]` | The letters that the course has |

The row is the same for each question of a course. So it does not show which letter the answer needs.

A joined course does not have the full alphabet of its language. A letter that is not in the rules and not in a unit has no key, and no answer needs it. A later version of the course can add a key.

## The keyboard of the learner

The engine cannot see the keyboard. It takes the letters a to z, and the option `has` gives another list:

```ts
new LetterRow(course, { has: "abcdefghijklmnopqrstuvwxyzéèàç" });
```

`needsKeyboard` is `true` when the keyboard has less than half of the letters in the course, as for Chinese or Japanese. A letter with a mark counts when the keyboard has it with no mark. The row is then empty, and the app must tell the learner to add a keyboard.

## The tones

A tone key puts its mark on a letter of the word before the cursor. It takes the place of an old tone, and the same key removes it.

A learner can press the key after the letter or after the full syllable. If the syllable is in the course, the engine puts the tone on the letter where the course has it: `cua` becomes `của`. If it is not, the tone goes on the nearest letter that can have a tone, so the learner must press the key directly after the letter.

## Other ways to type a letter

`ways` has the texts that a learner can type in the place of a letter. The answer check counts them as equal, so an app can show them as help. In Esperanto `cx` and `ch` are `ĉ`, and in Latin `a` is `ā`. The list is empty when the rules have no such text. Vietnamese has none, because a missing mark there is a difference.

## A reading

The option `reading` makes the row for an answer in a reading, as pinyin:

```ts
new LetterRow(course, { reading: "pinyin" });
```

The keys are then `ü` and the four tones, and `ways` of a tone has its number.
