# The packs with strokes for the tests

These two files are not under the MIT licence of this repository. Each file has the text of its own licence in the field `notice`, and the credit in the field `about`.

| File | Characters | Source | Licence |
| --- | --- | --- | --- |
| `ja-strokes.*.json` | 231 | [KanjiVG](https://kanjivg.tagaini.net), copyright Ulrich Apel | CC BY-SA 3.0 |
| `zh-strokes.*.json` | 183 | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi), made from fonts with the copyright of Arphic Technology Co., Ltd., 1999 | Arphic Public License |

The strokes come from commit 7d8376e of [language3-data](https://github.com/tamnd/language3-data), with no change of a stroke. That repository says what Language 3.0 changed. To make the files again, remove them and run:

```sh
python3 -I scripts/strokes.py ja ../language3-data/strokes/kanjivg test/strokes
python3 -I scripts/strokes.py zh ../language3-data/strokes/makemeahanzi test/strokes
```

[docs/writing.md](../../docs/writing.md) describes the form of a pack.
