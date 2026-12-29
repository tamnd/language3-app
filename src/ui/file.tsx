import type { ComponentChild } from "preact";
import { useState } from "preact/hooks";
import { type FileFault, type Journal, LogFileError, readLog, writeLog } from "../progress/index.ts";
import { type Name, t } from "./words.ts";

const FAULTS: Record<FileFault, Name> = { format: "fileWrong", event: "fileWrong", cut: "fileCut", newer: "fileNewer" };

/** The local date of today, as 2026-12-29. */
function date(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** Save the log as a file, and load the file of another device. */
export function ProgressFile({ journal, keep }: { journal: Journal; keep: (saved: Promise<unknown>) => void }) {
  const [news, setNews] = useState<ComponentChild>();

  const save = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([writeLog(journal.events)], { type: "text/plain" }));
    link.download = `language3-progress-${date()}.txt`;
    link.click();
    // The browser reads the text after the click, so it stays for some time.
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };

  const load = async (input: HTMLInputElement) => {
    const [file] = input.files ?? [];
    if (!file) return;
    setNews(undefined);
    try {
      const events = readLog(await file.text());
      const merged = journal.merge(events);
      keep(merged);
      const count = await merged;
      setNews(count ? t("fileLoaded", { count }) : t("fileSame"));
    } catch (error) {
      // When the device cannot keep the events, the app says it in its own place.
      if (error instanceof LogFileError) setNews(t(FAULTS[error.code]));
    }
    // The same file can be chosen again.
    input.value = "";
  };

  return (
    <section aria-labelledby="progress">
      <h2 id="progress">{t("progress")}</h2>
      <p>{t("fileAbout")}</p>
      <button type="button" onClick={save}>
        {t("fileSave")}
      </button>
      <label>
        {t("fileLoad")}
        <input type="file" onChange={(e) => load(e.currentTarget)} />
      </label>
      <p role="status">{news}</p>
      <p class="note">{t("filePrivate")}</p>
    </section>
  );
}
