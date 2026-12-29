import { useEffect, useRef, useState } from "preact/hooks";
import { play, silence } from "./sound.ts";
import { t } from "./words.ts";

/** Record the learner, and play it again. The recording stays in the memory of this page. No code compares it. */
export function Recorder() {
  const [state, setState] = useState<"ready" | "records" | "none">(
    navigator.mediaDevices && "MediaRecorder" in globalThis ? "ready" : "none",
  );
  const [sound, setSound] = useState<Blob>();
  const [failed, setFailed] = useState(false);
  const recorder = useRef<MediaRecorder>(undefined);
  const gone = useRef(false);
  const stop = () => {
    recorder.current?.stop();
    recorder.current = undefined;
  };
  useEffect(
    () => () => {
      gone.current = true;
      stop();
    },
    [],
  );

  const start = async () => {
    silence();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const off = () => {
        for (const track of stream.getTracks()) track.stop();
      };
      // The learner can go on before the browser gives the microphone.
      if (gone.current) return off();
      const now = new MediaRecorder(stream);
      const data: Blob[] = [];
      now.ondataavailable = (event) => data.push(event.data);
      now.onstop = () => {
        off();
        if (gone.current) return;
        setSound(new Blob(data, { type: now.mimeType }));
        setState("ready");
      };
      recorder.current = now;
      now.start();
      setState("records");
    } catch (error) {
      console.warn(error);
      setState("none");
    }
  };
  if (state === "none") return <p role="status">{t("noMicrophone")}</p>;
  return (
    <div class="recorder">
      <button type="button" onClick={state === "records" ? stop : start}>
        <span aria-hidden="true">{state === "records" ? "\u25a0 " : "\u25cf "}</span>
        {state === "records" ? t("stopRecord") : sound ? t("recordAgain") : t("record")}
      </button>
      {sound && state === "ready" && (
        <button type="button" onClick={() => play(sound).catch(() => setFailed(true))}>
          <span aria-hidden="true">{"\u25b6\ufe0e "}</span>
          {t("own")}
        </button>
      )}
      <p class="note">{t("records")}</p>
      {failed && <p role="alert">{t("noSound")}</p>}
    </div>
  );
}
