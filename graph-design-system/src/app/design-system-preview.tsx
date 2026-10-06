import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { DesignSystemView } from "../ui/views/gallery/DesignSystemView";
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <DesignSystemView />
  </MotionConfig>,
);
