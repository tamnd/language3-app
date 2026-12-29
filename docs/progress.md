# The log of progress

The progress of a learner is a log of events. The app only adds events to the log, and it never changes or removes one. Everything else, as the level of a word or the plan of today, comes from the log and can be made again at any time.

```ts
import { fold, IndexedDbStore, Journal, level } from "language3-app/progress";

const journal = await Journal.open(new IndexedDbStore());
await journal.record({ kind: "answer", item: "vi-ca-phe", skill: "read", grade: "good", part: "lesson", seconds: 6 });
await journal.recordAll(severalEventsThatBelongTogether);
await journal.merge(eventsOfTheOtherDevice);
level(fold(journal.events).items.get("vi-ca-phe")); // "met"
```

## An event

An event is one JSON object. In a file, a log has one event on each line.

```json
{"at":1767225600000,"device":"7c0e","grade":"good","item":"vi-ca-phe","kind":"answer","n":12,"part":"review","seconds":6,"skill":"hear","zone":420}
```

Each event has these fields:

| Field | Meaning |
| --- | --- |
| `device` | The id of the device that wrote the event. It is a random UUID, and it says nothing about the learner or the device |
| `n` | The number of the event on this device, from 1 |
| `at` | The time in milliseconds since 1970, in UTC |
| `zone` | The minutes that the local time was ahead of UTC. It gives the day of the learner |
| `kind` | `answer`, `unit` or `setting` |

An `answer` is one answer of the learner:

| Field | Needed | Meaning |
| --- | --- | --- |
| `item` | yes | The id of the word, phrase, pattern, sound or character |
| `skill` | yes | `hear`, `read`, `say` or `write` |
| `grade` | yes | `again`, `hard`, `good` or `easy` |
| `part` | yes | The part of the day: `lesson`, `review` or `story` |
| `seconds` | yes | The time that the answer took |
| `exercise` | no | The type of the exercise |
| `model` | no | The model that chose the date of this review, as `fsrs-7` |

A `unit` says that the learner finished a unit. Its field is `unit`, the id of the unit with the language in front, as `vi-a1-u03`.

A `setting` says that the learner changed a setting. Its fields are `name` and `value`. The value is a text, a number or a boolean. The player writes `reading/<language>/<reading>`, as `reading/zh/pinyin`, with the value `false` when the learner hides this reading.

An event has no lists and no objects inside. The function `fault` says which field of a value is wrong. It accepts a kind that it does not know, because a newer version of the app can write one. The log keeps such an event, and the state does not use it.

An exercise that the learner skips makes no event.

## The union of two logs

`union` puts logs together. Two events are the same only when all their fields are equal, and the order of the fields does not count. The result has each event one time, in the order of `at`, then `device`, then `n`, then the text of the event.

So these rules are always true:

- The order of the logs does not matter.
- It does not matter which logs come together first.
- A log that comes two times changes nothing.
- No event is lost.

Two devices exchange their logs in any way: a file, a cable or a server. When both have all events, both have the same state. The tests compare the state for logs in a random order.

The union needs no clock that is correct. But a device with a wrong clock writes wrong times, and then its answers are in the wrong place of the history. The app does not repair this.

If a learner puts an old copy of the data back on a device, the device can use a number `n` again. The two events differ in their time, so the log keeps both.

## The file

A learner can save the log as a file and load it on another device. The file is text, and a person can read it with any editor.

```ts
import { readLog, writeLog } from "language3-app/progress";

const text = writeLog(phone.events);
const added = await laptop.merge(readLog(text));
```

The first line says what the file is and how many events it has. Each other line is one event.

```json
{"format":"language3-progress","schema":1,"events":1}
{"at":1767225600000,"device":"7c0e","grade":"good","item":"vi-ca-phe","kind":"answer","n":12,"part":"review","seconds":6,"skill":"hear","zone":420}
```

- The loaded events come to the log of the device, and nothing on the device goes away.
- Loading the same file two times changes nothing, because a union has each event one time.
- `readLog` takes all of a file or nothing. For a wrong file it throws a `LogFileError`, and its `code` gives the reason: `format`, `newer`, `cut` or `event`.
- The file has no name and no address. It has the ids of the devices and the time of each answer, so it shows when a person learns. The app says this next to the button.
- The screen Today has the button to save the file and the field to load one. The app says how many events are new, or why it does not take the file.
- The file has the progress of all courses. It does not have the open place in a unit, so a unit that is not done starts from its beginning on the other device.
- A year with 70 answers a day makes a file of about 4 MB.

## The state

`fold` reads a log and returns the state:

| Field | Content |
| --- | --- |
| `items` | For each item and each skill, the answers with their time, their local day and their grade |
| `units` | The finished units, with the time of the first finish |
| `settings` | The last value of each setting |
| `days` | For each local day: the seconds of all answers, the seconds of the review, the number of review answers and the number of right ones |
| `pace` | The seconds of the last 50 answers in each skill |

`level` gives the level of an item. A right answer is an answer with a grade other than `again`. A gap is the number of days between a right answer and the answer before it in the same skill.

| Level | Meaning |
| --- | --- |
| `new` | No answer yet |
| `met` | One answer or more |
| `practised` | Three right answers or more, on two days or more |
| `known` | A right answer after a gap of 7 days or more, in one of hear and read, and in one of say and write |
| `solid` | As `known`, and one of the gaps is 60 days or more |

A level never falls. A wrong answer does not take a level away, but it makes the next review come sooner.

## The store

A `Store` has two functions: `load` gives the id of the device and all events, and `append` adds events. There are two stores:

- `IndexedDbStore` keeps the log in the browser. The promise of `append` ends when the browser says that the data is on the disk.
- `MemoryStore` keeps the log as long as the program runs. The tests use it.

Two tabs of the app have the same id and can write at the same time. They can use the same number `n`, and the log keeps both events. A tab does not see the events of another tab until it opens the journal again.

A browser can delete the data of a site when the disk is full. The app must ask the browser to keep it, and this is not in the engine.
