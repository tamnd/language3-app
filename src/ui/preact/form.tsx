import type { Ref } from "preact";
import type { ShownCourse } from "../lesson.ts";
import { words } from "../words.ts";

interface Props {
  course: ShownCourse;
  hidden: boolean;
  input: Ref<HTMLInputElement>;
  /** Called with the text of the learner. */
  onCheck: (text: string) => void;
  /** Called when the learner wants the answer. */
  onShow: () => void;
}

export function AnswerForm({ course, hidden, input, onCheck, onShow }: Props) {
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    onCheck(new FormData(event.currentTarget as HTMLFormElement).get("answer") as string);
  };
  return (
    <form hidden={hidden} onSubmit={submit}>
      <label for="answer">{words.answer(course.name)}</label>
      <input
        id="answer"
        name="answer"
        ref={input}
        lang={course.target}
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        enterkeyhint="go"
        aria-describedby="situation"
      />
      <button type="submit" class="main">
        {words.check}
      </button>
      <button type="button" onClick={onShow}>
        {words.show}
      </button>
    </form>
  );
}
