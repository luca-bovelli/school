import { MotionConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import {
  loadRichTextNote,
  saveRichTextNote,
} from "../integrations/browser/richTextStorage";
import { RichTextController } from "../text/RichTextController";
import { SAMPLE_NOTE } from "../text/sample";
import { RichTextView } from "../ui/views/rich-text/RichTextView";

declare const __GRAPH_DEBUG__: boolean;
document.body.classList.add("rich-text-page");
async function start() {
  let controller: RichTextController;
  let message = "";
  try {
    controller = new RichTextController(
      (await loadRichTextNote()) || SAMPLE_NOTE,
    );
  } catch {
    controller = new RichTextController(SAMPLE_NOTE);
    message =
      "The saved note could not be opened. This is a separate sample; export it before replacing your saved note.";
  }
  if (__GRAPH_DEBUG__)
    Object.defineProperty(window, "richTextDebug", {
      value: controller,
      configurable: true,
    });
  createRoot(document.getElementById("root")!).render(
    <MotionConfig reducedMotion="user">
      <RichTextView
        controller={controller}
        save={message ? undefined : saveRichTextNote}
        initialMessage={message}
      />
    </MotionConfig>,
  );
}
void start();
