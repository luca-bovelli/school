import { MotionConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import { NotebookApp } from "../ui/views/notebook/NotebookView";
import { NotebookController } from "./createNotebookController";
document.body.classList.add("notebook-page");
const controller = new NotebookController();
declare const __GRAPH_DEBUG__: boolean;
if (__GRAPH_DEBUG__) {
  Object.defineProperty(window, "notebookDebug", {
    value: controller,
    configurable: true,
  });
  if (new URLSearchParams(location.search).has("profile")) {
    controller.profiler.start();
    Object.defineProperty(window, "graphPerformance", {
      value: controller.profiler,
    });
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          controller.profiler.record("mainThread.longTask", entry.duration);
      }).observe({ type: "longtask", buffered: true });
    } catch {}
  }
}
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <NotebookApp controller={controller} />
  </MotionConfig>,
);
