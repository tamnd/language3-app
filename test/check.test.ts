import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { type Course, check, type Difference, exercise, Language, type Verdict } from "../src/index.ts";

interface Vectors {
  course: Course;
  normal: [string, string][];
  cases: { q: string; attempt: string; verdict: Verdict; note?: string; difference?: string[] }[];
}

const folder = new URL("vectors/", import.meta.url);
const files = readdirSync(folder).filter((name) => name.endsWith(".json"));
const load = (file: string): Vectors => JSON.parse(readFileSync(new URL(file, folder), "utf8"));
const show = (d: Difference) => `${d.kind} ${d.at} ${d.got} > ${d.want}`;

test("vectors exist for six languages or more", () => {
  assert.ok(files.length >= 6);
});

for (const file of files) {
  const { course, normal, cases } = load(file);

  test(`${file}: the normal form is equal to the one of lhb`, () => {
    const language = new Language(course.rules);
    for (const [text, want] of normal) assert.equal(language.normal(text), want, JSON.stringify(text));
  });

  for (const { q, attempt, verdict, note, difference } of cases) {
    test(`${file}: ${q}: ${JSON.stringify(attempt)} is ${verdict}`, () => {
      const got = check(exercise(course, q), attempt);
      assert.equal(got.verdict, verdict, JSON.stringify(got));
      assert.equal(got.note?.id, note);
      assert.equal(got.note?.text, note && `About ${note}.`);
      if (difference || verdict !== "wrong") assert.deepEqual(got.difference.map(show), difference ?? []);
    });
  }

  test(`${file}: the engine accepts each answer of the course`, () => {
    for (const { questions } of course.units) {
      for (const { id, lines } of questions) {
        const question = exercise(course, id);
        for (const line of lines) {
          for (const answer of line.answers) {
            const { verdict } = check(question, answer);
            if (line.kind === "mistake") assert.equal(verdict, "wrong", answer);
            else assert.ok(verdict === "right" || verdict === "right-with-note", answer);
          }
        }
      }
    }
  });
}

test("a very long attempt is wrong and has no list of differences", () => {
  const { course, cases } = load(files[0] as string);
  const got = check(exercise(course, cases[0]?.q as string), "a ".repeat(100_000));
  assert.equal(got.verdict, "wrong");
  assert.deepEqual(got.difference, []);
});

test("a question that does not exist gives an error", () => {
  assert.throws(() => exercise(load(files[0] as string).course, "no-question"), /no question/);
});
