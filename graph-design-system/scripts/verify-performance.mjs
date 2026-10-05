import crypto from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const reports = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:4178/performance/index.html");
  await page.waitForFunction(() => !document.querySelector("#run").disabled);
  for (const fixture of [
    { count: 50, glass: false, modal: false },
    { count: 50, glass: true, modal: false },
    { count: 150, glass: true, modal: true },
  ]) {
    await page.selectOption("#count", String(fixture.count));
    await page.locator("#glass").setChecked(fixture.glass);
    await page.locator("#modal").setChecked(fixture.modal);
    await page.locator("#run").click();
    await page.waitForFunction(
      () => !document.querySelector("#run").disabled,
      {},
      { timeout: 90000 },
    );
    const output = await page.locator("#report").textContent();
    assert.ok(!output.startsWith("Benchmark failed:"), output);
    const report = JSON.parse(output);
    assert.equal(report.fixture.objects, fixture.count);
    assert.equal(report.fixture.glass, fixture.glass);
    assert.equal(report.fixture.modal, fixture.modal);
    assert.ok(report.metrics["physics.step"].count > 0);
    assert.ok(report.metrics["canvas.dom"].count > 0);
    if (fixture.glass) {
      assert.ok(report.metrics["glass.frame.cpu"].count > 0);
      assert.ok(
        report.metrics["glass.atlasTransfer.cpu"].count > 0,
        "Glass must render rather than time a fallback",
      );
      assert.ok(
        !report.metrics["glass.sourcePending"],
        "Warmup must finish all required label captures",
      );
    }
    if (fixture.modal)
      assert.ok(report.metrics["glass.progressiveKernel.cpu"].count > 0);
    reports.push(report);
    console.log(
      "PASS Performance harness " +
        JSON.stringify({
          fixture: report.fixture,
          fps: report.estimatedFPS,
          frameP95: report.metrics["frame.cpu"]?.p95,
        }),
    );
  }
  assert.deepEqual(errors, []);
  await fs.mkdir(new URL("../preview/qa/performance/", import.meta.url), {
    recursive: true,
  });
  await fs.writeFile(
    new URL(
      "../preview/qa/performance/software-chromium.json",
      import.meta.url,
    ),
    JSON.stringify(
      {
        build: crypto
          .createHash("sha256")
          .update(
            await fs.readFile(
              new URL("../preview/index.html", import.meta.url),
            ),
          )
          .digest("hex"),
        environment:
          "Headless Chromium, software SwiftShader; harness smoke test, not hardware baseline",
        reports,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
