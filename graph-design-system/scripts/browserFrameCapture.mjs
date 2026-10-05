/** Capture one presented frame without continuous software-WebGL work starving readback. */
export async function installFrameCapture(page) {
  await page.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window),
      queued = [];
    let paused = false;
    window.requestAnimationFrame = (callback) =>
      raf((time) => {
        if (paused) queued.push(callback);
        else callback(time);
      });
    window.__pauseCaptureFrame = (value) => {
      paused = value;
      if (!value) for (const callback of queued.splice(0)) raf(callback);
    };
  });
}
export async function captureFrame(page, options) {
  await page.evaluate(() => window.__pauseCaptureFrame(true));
  try {
    return await page.screenshot({ timeout: 120000, ...options });
  } finally {
    await page.evaluate(() => window.__pauseCaptureFrame(false));
  }
}
