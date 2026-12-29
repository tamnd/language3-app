# How we build the screens

The screens of the app use [Preact](https://preactjs.com/) 11, a small library with the MIT licence. We built one screen in two ways, with plain web components and with Preact, and we measured both. This file has the numbers and the reasons.

## The screen

The screen was the exercise `say-in`: the learner reads a situation and writes the sentence. After a wrong answer, the screen marks the place and gives one more try. Then it shows the right answer. The learner can also ask for the answer. Each finished question makes one event in the log.

Both ways used the same files for all that is not a screen: `lesson.ts` for the order of the steps, `pieces.ts` for the marks, `words.ts` for the text, `load.ts` for the pack, and one style sheet. So the numbers compare only the code that puts the state on the page.

A script went through a lesson of three questions in both ways, with the keyboard only. It stopped in six states of the screen. In each state the tree for a screen reader was equal, and the picture was equal too. So the two screens are the same screen.

This was the first screen of the app. [The lesson player](player.md) took its place, and `lesson.ts` is gone. The numbers below are for the first screen.

## The numbers

| | Web components | Preact |
| --- | --- | --- |
| All code, minified | 21,843 bytes | 34,766 bytes |
| All code, minified, with gzip | 8,713 bytes | 14,093 bytes |
| Library in it, minified | 0 | 13,543 bytes |
| Code of the screen in it, minified | 3,076 bytes | 2,393 bytes |
| Source of the screen, without comments | 144 lines, 5,156 characters | 153 lines, 3,942 characters |
| Statements that change the page after the first draw | 16 | 0 |
| Faults of axe, in light and in dark | 0 | 0 |
| Slow phone: from the address to the first question | 2.55 s (2.51 to 2.71) | 2.60 s (2.56 to 2.93) |
| Slow phone: the first draw of the screen | 9.8 ms (5.6 to 13.5) | 21.6 ms (15.7 to 62.8) |
| Slow phone: the work of a whole lesson, with six checks | 113 ms (100 to 142) | 131 ms (109 to 165) |

A time is the middle of 20 runs, with the shortest and the longest run.

## The choice

We take Preact.

- The price is 5.4 KB with gzip. The budget of the first load is 150 KB, so this is less than 4 per cent of it.
- The price in time is about 50 ms at the start, and about 2 ms for each tap, on the slow phone of this test. A learner does not see it.
- With web components, each new state needs code that changes the page by hand. This screen has 16 such statements, and the next person must find all of them for each change. With Preact, one function says how the page looks for a state, and there is no such statement.
- The code of the screen is 22 per cent smaller with Preact. At this rate the library pays for its size after about 20 screens. Version 1 has 8 screens and 14 types of exercise. This is an estimate from one screen.

The numbers alone do not decide. Web components are smaller and faster today, and the number of lines is nearly the same. The third point decides, and it is a judgement.

## The rules that follow

- A screen has no rules of teaching. They stay in files that know no page, so that `node --test` can test them, and so that we can change the library later.
- We use `preact` and `preact/hooks`, and no other package for screens. A new package needs its own reason and its size.
- `npm run screen` goes through whole units in Chrome, one time with the keyboard only and one time with taps only. It stops when axe finds a fault, when a part is wider than 320 pixels, when a button is smaller than 44 pixels, or when the first load is larger than 150 KB with gzip.

We look at this choice again if Preact has no release for a year, or if the first load goes above 100 KB.

## Where the numbers come from

- Date: 29 December 2026. Versions: Preact 11.3.0, esbuild 0.28.2, axe-core 4.14.1, Chrome 159 with no window, on an Apple M4.
- Course: the preview pack of Vietnamese for English speakers, made by `lhb pack --preview` 0.0.4 from version 0.0.1 of language3-courses.
- "Slow phone" is a setting and not a real phone. Chrome made the processor 10 times slower, and the network had 1.44 Mbit/s and a delay of 562.5 ms for each request.
- Other programs used all processors during the test (a load of about 70 to 90). The two ways took turns, so both had the same trouble. The times are good for a comparison, and they are not exact.
- With no slow setting, the start took from 49 ms to 975 ms in both ways because of the other programs. We do not use these times.
- The code of both ways and the script `scripts/compare.mjs` are in the first commit of the pull request for issue 3. There, `node scripts/compare.mjs PACKS` measures again.

## What we do not know

- We did not test on a real phone, in Safari or in Firefox, or with a real screen reader. An equal tree does not say that a person can use the screen well.
- We did not test an input method for Chinese or Japanese. The script puts the finished text into the input.
- Both ways need more than the 2 seconds that we want for the first exercise. Nearly all of this time is four requests, one after the other: the page, the code, the index and the course. The choice of the library does not change it. The app must ask for the index and the course sooner, or keep them on the device. Version 0.0.3 does both, and [offline.md](offline.md) has the new times.
