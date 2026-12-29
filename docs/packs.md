# Packs

A pack is one file that the app downloads and keeps, so that a learner can use a unit with no network. The command `lhb pack` of [language3-agent](https://github.com/tamnd/language3-agent) makes the packs.

## The files

| File | Content |
| --- | --- |
| `<pair>.index.json` | The list of the packs of a pair. Its name is always the same |
| `<pair>.<hash>.json` | The whole course of the pair, and the text about its licence |
| `<language>-<unit>.<hash>.zip` | The audio of one unit: the clips and the file `clips.json`. All pairs with the same target language use the same file |
| `<language>-strokes.<hash>.json` | The strokes of the characters, for a language that needs them. [writing.md](writing.md) describes the file |

The hash in a name is the first 16 characters of the SHA-256 of the file. So a file with one name never changes.

The index has one entry for each pack: `name`, `kind`, `unit` for audio, `licence`, `size` and `sha256`. One pack has one licence. The value `null` means that nobody has chosen a licence, so all rights are reserved. When `preview` is `true`, the course has texts that no reader has read, and the app must say this.

## How to use the module

```ts
import { readCourse, readIndex, verify } from "language3-app/packs";

const index = readIndex(indexBytes);
const { course } = await readCourse(index, courseBytes);
for (const file of index.files) if (file.kind === "audio") await verify(file, await download(file.name));
```

`readCourse` calls `verify` first, so it never reads a wrong file. Each error is a `PackError`, and its field `fault` tells the app what to do:

| Fault | Meaning |
| --- | --- |
| `size`, `hash` | The file is damaged or not complete. Download it again |
| `newer` | The app is too old for this file. Load the new version of the app |
| `format`, `different` | The pack was made in a wrong way. Do not use it |

## Limits

- The hash finds a damaged file. It does not stop a person who can change both the index and the pack on the server, because the index has no signature.
- The module `packs` does not download or store files. [offline.md](offline.md) says how the app does it.

## The test files

`test/packs` has packs that `lhb pack` made from the small test course of language3-agent and one short clip with no sound. So the tests show that the two programs use the same form.
