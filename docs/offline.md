# Use with no network

After the first visit, the app opens with no network. The learner can do each unit, hear the clips, and the log saves each answer. When all files are on the device, the screen says "This course is on this device."

## What the device keeps

The browser has a storage for web pages, and the app uses it for two things:

| Name in the storage | Content | Who writes it |
| --- | --- | --- |
| `app-<version>` | The code, the style and the texts of the app | The service worker, when the browser installs it |
| `packs` | The index and the course of a pair, its strokes if it has them, and the audio of its units | The page, after the first draw of the screen |

A service worker is a small program that the browser runs between the page and the network. Ours is `src/worker/worker.ts`. It answers from the device when it can, and it asks the network for all other files.

The progress of the learner is in another place, IndexedDB. [progress.md](progress.md) describes it. The place in the open unit is in `localStorage`. [player.md](player.md) describes it.

## The rules for packs

- The page shows the first exercise before it downloads the audio. So the audio does not make the start slower.
- The page checks the size and the hash of each file before it keeps the file.
- The index is written last. When the network stops in the middle of a download, the device still has the old index and all files of the old course.
- A file that is on the device and is right is not downloaded again.
- When a file on the device is damaged, the app reads it from the network.
- Old files are removed at the start of a visit, and only when no other page of the app is open.

## How an update works

- **A new course:** The app downloads it during a visit. The open lesson does not change. The next visit shows the new course.
- **A new version of the app:** The browser downloads it during a visit and keeps it apart. It starts when all pages of the app are closed and the learner opens the app again. To load the page again is not sufficient. Chrome needs a moment to see that the last page is closed. In our tests, a visit in the first seconds after this could still get the old version, and then it got all files of the old version.

So a lesson that is open always has the files that it started with. Each file of the app has a hash in the service worker, and the browser stops the installation when one file is different. Two versions never mix.

## How we test it

`npm run offline` does these steps in Chrome:

1. It opens the app and waits until the course is on the device.
2. It cuts the network, opens the app again, does a whole unit and plays a clip to its end.
3. It puts a new version of the app and of the course on the server while a lesson is open, and it checks that the lesson goes on.
4. It closes all pages, cuts the network, and checks that the new version opens and that the old files are gone.
5. It damages the files on the device and checks that the app gets them again.

The tests in `test/offline.test.ts` stop a download at each file and check that the old course still works.

## The time to start

| | Middle | Shortest | Longest |
| --- | --- | --- | --- |
| First visit | 1.49 s | 1.47 s | 1.56 s |
| Second visit | 0.34 s | 0.28 s | 0.47 s |

The time is from the address to the first question, for 10 runs each. The goal is 2 seconds. We measured with the first screen, which had only the questions of a unit. The player has more code, and we did not measure its time yet. The settings are those of [screen-choice.md](screen-choice.md): a processor that is 10 times slower, 1.44 Mbit/s, and a delay of 562.5 ms for each request. The course is the Vietnamese preview for English speakers. We measured on 29 December 2026 on an Apple M4 that also ran other programs.

The first visit took 2.60 s before. It is faster now because the page names the index and the course at its top, so the browser asks for them together with the code. This works for the usual pair only. Another pair in the address needs more time.

## What we do not know

- We did not test on a real phone, in Safari or in Firefox. The test cuts the network of the browser, and it is not the airplane mode of a phone.
- The only clip in the test has no sound. The test shows that a clip plays to its end, and no person has heard it.
- A browser can remove the files when the device has little space. The app does not ask the browser to keep them, because Firefox then asks the learner a question. The app downloads the files again at the next visit.
- The app has no file for the home screen of a phone yet, so the learner opens it in the browser.
