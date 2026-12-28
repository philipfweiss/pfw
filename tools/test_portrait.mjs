// Run against a static preview with the same Playwright install as make_og.mjs.
// Example: node tools/test_portrait.mjs http://localhost:4322/
import assert from "node:assert/strict";
const { chromium, webkit } = await import(
  process.env.PLAYWRIGHT_DIR ?? new URL("../../autoportrait/node_modules/playwright/index.mjs", import.meta.url).href
);
const root = new URL("/?tod=day", process.argv[2] ?? "http://localhost:4322/").href;

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(root);
    const canvas = page.locator("#painting");
    await page.evaluate(() => document.fonts.ready);
    assert.ok((await canvas.boundingBox()).y >= 844);
    await page.waitForTimeout(1200);
    const snapshot = () => canvas.evaluate((el) => el.toDataURL());
    const blank = await snapshot();
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForFunction((before) => document.querySelector("#painting").toDataURL() !== before, blank);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    const paused = await snapshot();
    await page.waitForTimeout(500);
    assert.ok((await snapshot()) === paused, "offscreen painting should pause");
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForFunction((before) => document.querySelector("#painting").toDataURL() !== before, paused);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await page.locator("#repaint:enabled").waitFor();
    assert.ok(await canvas.evaluate(async (el) => {
      const ref = document.createElement("canvas");
      ref.width = el.width;
      ref.height = el.height;
      const photo = new Image();
      photo.src = "/portrait.jpg";
      await photo.decode();
      ref.getContext("2d").drawImage(photo, 0, 0, ref.width, ref.height);
      return ref.toDataURL() === el.toDataURL();
    }), "the final daylight frame should match the original painting");
    await page.locator("#repaint").click();
    assert.ok(await page.locator("#repaint").isDisabled());
    assert.ok(await page.locator(".playground-link").isVisible());

    for (const missing of ["portrait-mask.png", "portrait.jpg"]) {
      await page.route("**/" + missing, (route) => route.abort(), { times: 1 });
      await page.goto(root);
      const still = page.locator(".stage > img");
      await still.waitFor();
      await still.evaluate((el) => el.decode());
      assert.ok(await page.locator(".playground-link").isVisible());
      assert.equal(await page.locator("#repaint").count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), "homepage playback, replay, final frame and fallback passed");
  } finally {
    await browser.close();
  }
}
