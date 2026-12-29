# The courses for the tests

Each file is the output of `lhb join` for one language, with no change. They come from commit 274e7ec of [language3-courses](https://github.com/tamnd/language3-courses), and there is one file for each of the six languages and each group of learners is in at least one of them.

The units are drafts. No native reader has read them. The tests need only the form of the data, so do not use these files to learn a language.

A new file in this folder gets all tests of `test/exercises.test.ts` with no change of code. To run the same tests on all courses, join them and give the folder:

```sh
lhb --root language3-courses join --out /tmp/courses
COURSES=/tmp/courses node --test test/exercises.test.ts
```

The licence of the data is in the repository of the courses.
