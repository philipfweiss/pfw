// Run against a static preview with the same Playwright install as make_og.mjs.
// Example: node tools/test_portrait.mjs http://localhost:4322/
import assert from "node:assert/strict";
const { chromium, webkit } = await import(
  process.env.PLAYWRIGHT_DIR ?? new URL("../../autoportrait/node_modules/playwright/index.mjs", import.meta.url).href
);
const root = new URL("/?tod=day", process.argv[2] ?? "http://localhost:4322/").href;

async function checkDaylight(canvas) {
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
}

// Replay the same brush plan on a controlled clock. Compare pixels on the
// face so a repaint of unchanged masks doesn't count as motion.
async function sampleMotion(browser, fps) {
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    let seed = 42;
    Math.random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let id = 0;
    const callbacks = new Map();
    window.requestAnimationFrame = (callback) => {
      callbacks.set(++id, callback);
      return id;
    };
    window.cancelAnimationFrame = (key) => callbacks.delete(key);
    window.frameReady = () => callbacks.size > 0;
    window.nextFrame = (time) => {
      const frame = [...callbacks.values()];
      callbacks.clear();
      for (const callback of frame) callback(time);
    };
  });
  await page.goto(root);
  await page.waitForFunction(() => window.frameReady(), null, { polling: 20 });
  const canvas = page.locator("#painting");
  const samples = await canvas.evaluate((el, hz) => {
    const face = document.createElement("canvas");
    face.width = face.height = 160;
    const ctx = face.getContext("2d", { willReadFrequently: true });
    let now = 0;
    function sample(start, duration) {
      // The portrait limits how far one delayed frame can advance.
      while (now + 50 < start) {
        now += 50;
        window.nextFrame(now);
      }
      const frames = (duration * hz) / 1000;
      let moving = 0;
      let previous;
      for (let i = 0; i <= frames; i++) {
        now = start + (i * 1000) / hz;
        window.nextFrame(now);
        ctx.drawImage(el, 200, 75, 600, 600, 0, 0, face.width, face.height);
        const pixels = ctx.getImageData(0, 0, face.width, face.height).data;
        if (previous && pixels.some((v, j) => Math.abs(v - previous[j]) >= 2)) moving++;
        previous = pixels;
      }
      return { moving, frames, image: face.toDataURL() };
    }
    window.nextFrame(0);
    const result = { pencil: sample(350, 400), wash: sample(15300, 1100) };
    if (hz === 60) {
      const button = document.querySelector("#repaint");
      while (button.disabled && now < 60000) {
        now += 50;
        window.nextFrame(now);
      }
      if (button.disabled) throw new Error("The animation never finished");
    }
    return result;
  }, fps);
  if (fps === 60) await checkDaylight(canvas);
  await page.close();
  return samples;
}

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
    await checkDaylight(canvas);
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
    const fast = await sampleMotion(browser, 60);
    for (const [phase, { moving, frames }] of Object.entries(fast)) {
      console.log(engine.name(), phase, `${moving}/${frames} changing frames`);
      assert.ok(moving >= 0.85 * frames, `${engine.name()} ${phase} changed on only ${moving}/${frames} frames`);
    }
    const slow = await sampleMotion(browser, 30);
    for (const phase of Object.keys(fast)) {
      assert.ok(slow[phase].image === fast[phase].image, `${phase} should look identical at 30 and 60 Hz`);
    }
    console.log(engine.name(), "homepage motion, replay, final frame and fallback passed");
  } finally {
    await browser.close();
  }
}
