# The packs with strokes for the tests

These two files are not under the MIT licence of this repository. Each file has the text of its own licence in the field `notice`, and the credit in the field `about`.

| File | Characters | Source | Licence |
| --- | --- | --- | --- |
| `ja-strokes.*.json` | 231 | [KanjiVG](https://kanjivg.tagaini.net), copyright Ulrich Apel | CC BY-SA 3.0 |
| `zh-strokes.*.json` | 183 | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi), made from fonts with the copyright of Arphic Technology Co., Ltd., 1999 | Arphic Public License |

The strokes come from commit 7d8376e of [language3-data](https://github.com/tamnd/language3-data), with no change of a stroke. That repository says what Language 3.0 changed. The command `lhb pack` of [language3-agent](https://github.com/tamnd/language3-agent) makes the same files, with the same hash. To make them again, run it with the option `--strokes ../language3-data/strokes` for a pair of each language and copy the files with strokes to this folder.

[docs/writing.md](../../docs/writing.md) describes the form of a pack.
