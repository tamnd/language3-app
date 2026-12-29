# The answer check

The function `check` compares the answer of a learner with the answers of a course. It says if the answer is right, and it names each difference. It runs on the device and it needs no network.

```ts
import { check, exercise } from "language3-app";

const question = exercise(course, "vi-a1-u03-q01");
check(question, "Cho em một cà phê sửa đá");
// { verdict: "wrong", answer: "Cho em một cà phê sữa đá",
//   difference: [{ kind: "tone", at: 5, got: "sửa", want: "sữa" }] }
```

## The input

`course` is the output of `lhb join`, the command of [language3-agent](https://github.com/tamnd/language3-agent). It has the answers as full lists. So only `lhb` reads the answer grammars, and the engine cannot read them in another way.

The engine reads these fields:

| Field | Use |
| --- | --- |
| `rules` | The rules of the language, see below |
| `units[].unit` | Some rules end after a unit |
| `units[].words[]`: `text`, `forms`, `readings` | The words that exist in the course, and how they are read |
| `units[].sentences[]`: `words`, `readings` | The words of a sentence, and how each is read in it |
| `units[].questions[]`: `id`, `lines` | The accepted answers and the known mistakes |

## The rules

`rules` has fields of `languages/<code>/language.yaml` with no change. A field that is not in the file is not in `rules`.

| Field | Needed | Meaning |
| --- | --- | --- |
| `spaces` | yes | What stands between two spaces: `words`, `syllables` or `none` |
| `fold` | yes | The Unicode form in which two texts are compared: `NFC` or `NFKC` |
| `case` | yes | `ignore` when a capital letter does not change the answer |
| `typo_from` | yes | The number of letters from which one wrong letter is a typing error. With 0 there are no typing errors |
| `same` | no | `letters` and `words` that count as equal |
| `joined_by` | no | Marks inside a word that stay, as the apostrophe |
| `marks` | no | Marks that carry meaning, in two lists: `tone` and `mark` |
| `plain` | no | Letters that lose a mark in another way, as `đ` to `d` |
| `marks_missing` | no | The verdict for an answer with no marks at all, and the last unit of this rule |
| `endings` | no | Endings that learners forget |
| `readings` | no | For each reading: `marks`, `digits`, `same` and `accept_until` |

No source file names a language. The test `test/any-language.test.ts` looks for names and codes of languages, and for letters outside ASCII.

## The verdict

| Verdict | When |
| --- | --- |
| `right` | The answer is in the list |
| `right-with-note` | The answer is in a line with `~`. The learner sees the note |
| `almost` | There is one typing error and no other difference, or all marks are missing and `marks_missing` allows it, or the answer is in a reading after its last unit |
| `wrong` | All others. A known mistake, a line with `!`, also has its note |

`answer` is the accepted answer that is nearest to the attempt.

## The kinds of difference

| Kind | Meaning |
| --- | --- |
| `tone` | Only the tone is different |
| `mark` | Another mark is different, or the mark and the tone |
| `ending` | The word has another ending from the list `endings` |
| `typo` | One letter is added, left out or changed, or two letters that stand together changed places |
| `word` | It is another word |
| `missing` | The attempt does not have this part |
| `extra` | The answer does not have this part |
| `order` | The parts are the same, and the order is different |
| `script` | The answer is right and it is in a reading, and the learner must write the characters now |

`at` is the number of the part in the accepted answer, from 0. A part is a word, a syllable when `spaces` is `syllables`, or a character when `spaces` is `none`. `got` and `want` are in the normal form: small letters, no punctuation, and equal spellings changed to one spelling.

A typing error never gives another word of the course. If the learner writes `cable` and the answer is `table`, the kind is `word`.

## Readings

A learner of Chinese can write pinyin, and a learner of Japanese can write kana, until the unit in `accept_until`. If the field is not there, the reading has no last unit. The engine accepts each word of an answer as text or as one of its readings, so an answer can have both.

A tone can be a mark or a number: `chá` and `cha2` are equal. The neutral tone needs no number. An answer with no tones is `wrong`, and each word gets the kind `tone`.

[The exercises about the script](exercises.md#the-script) use the same rules with one change. When the exercise asks for a reading, only this reading is an answer, in all units. When it asks for the script, no reading is an answer, and a right reading gets the kind `script`.

## Limits

- The engine does not find the reading of a word that the course does not have.
- It does not give a link to the handbook yet, because a question does not name its pattern.
- `dont` in the place of `don't` is not a typing error for the engine. Such a spelling needs a line in `same.words`.

## The test vectors

A person writes `test/cases/<code>.yaml`: a small course, and what the engine must say for each attempt. The script `scripts/vectors.py` adds the rules of the language, the lists of answers and the normal form of many texts, and writes `test/vectors/<code>.json`. It uses the Python code of `lhb`, so the tests show that both programs normalize a text in the same way.

Run it after a change of a case or of a file `language.yaml`, in an environment that has `lhb`:

```sh
python scripts/vectors.py ../language3-courses
```

`python scripts/vectors.py ../language3-courses --check` changes nothing. It fails when a file is old. CI does not run it, because CI has no copy of the courses.
