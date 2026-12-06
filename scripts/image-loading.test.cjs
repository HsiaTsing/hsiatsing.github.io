/* Run with: node scripts/image-loading.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const source = fs.readFileSync(path.join(__dirname, "publication-images.js"), "utf8");
function events(target = {}) {
  const listeners = new Map();
  target.addEventListener = (name, callback, options) => {
    if (!listeners.has(name)) listeners.set(name, new Map());
    listeners.get(name).set(callback, options);
  };
  target.removeEventListener = (name, callback) => listeners.get(name)?.delete(callback);
  target.emit = name => {
    for (const [callback, options] of [...(listeners.get(name) || [])]) {
      if (options?.once) target.removeEventListener(name, callback);
      callback({ type: name });
    }
  };
  return target;
}
function classList(initial = "") {
  const values = new Set(initial.split(" "));
  return { add: value => values.add(value), remove: value => values.delete(value),
    contains: value => values.has(value),
    toggle: (value, on) => on ? values.add(value) : values.delete(value) };
}
function environment({ cachedPapers = false, cachedResearch = false, cachedProfile = true,
  visibleContent = false, connection, idle = true } = {}) {
  const frames = [], idles = [], idleOptions = [], timers = [], requests = [], stored = [];
  const fixtures = [...html.matchAll(/<(div|figure) class="(research-figure|publication-figure)">([\s\S]*?)<\/\1>/g)]
    .map(([, tag, name, content]) => [tag, name, content.match(/<img\b[^>]*>/)[0]]);
  let researchIndex = 0;
  const images = fixtures.map(([tag, className, imageTag]) => {
    const attrs = Object.fromEntries([...imageTag.matchAll(/([\w-]+)="([^"]*)"/g)]
      .map(([, name, value]) => [name, value]));
    if (className === "publication-figure") {
      assert.equal(attrs.loading, "lazy");
      assert.equal(attrs.decoding, "sync");
      assert.equal(attrs.fetchpriority, "low");
    } else if (className === "research-figure" && attrs.src) {
      // The lead research figure loads eagerly with high priority so it never
      // waits for the warmup queue; the rest stay lazy and are warmed later.
      assert.equal(attrs.loading, researchIndex === 0 ? "eager" : "lazy");
      assert.equal(attrs.fetchpriority, researchIndex === 0 ? "high" : undefined);
    }
    const url = attrs.src;
    assert.ok(fs.statSync(path.join(root, url.split("?")[0])).size > 0);
    const cached = (cachedPapers && className === "publication-figure") ||
      (cachedResearch && className === "research-figure" && !!attrs.src);
    const panel = className === "research-figure" ? { hidden: researchIndex++ > 0 } : null;
    const container = { tag, className, classList: classList(),
      rect: { top: visibleContent && attrs.src ? 100 : 2000,
        bottom: 2124, left: 0, right: 228 },
      getBoundingClientRect() { return this.rect; } };
    let started = false, loading = attrs.loading || "eager";
    const image = events({ container, panel, cached, classList: classList(attrs.class),
      complete: cached, naturalWidth: cached ? 436 : 0, srcAssignments: 0,
      decoding: attrs.decoding || "auto", fetchPriority: attrs.fetchpriority || "auto",
      getAttribute: name => attrs[name] ?? null,
      closest: selector => selector === ".research-item" ? panel :
        selector.split(",").some(part => part.trim() === "." + className) ? container : null });
    Object.defineProperty(image, "src", { get() { return attrs.src; }, set(value) {
      image.srcAssignments++;
      attrs.src = value; image.complete = false; image.naturalWidth = 0;
      started = true; requests.push(image);
    } });
    Object.defineProperty(image, "loading", { get() { return loading; }, set(value) {
      loading = value;
      if (attrs.src && value === "eager" && !started && !image.complete) {
        started = true; requests.push(image);
      }
    } });
    return image;
  });
  const window = events({ innerHeight: 800, innerWidth: 1200,
    sessionStorage: { setItem: (key, value) => stored.push({ key, value: JSON.parse(value) }) },
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    setTimeout: callback => timers.push(callback) });
  if (idle) window.requestIdleCallback = (callback, options) => { idles.push(callback); idleOptions.push(options); };
  const profile = Array.from({ length: 10 }, () => events({ complete: cachedProfile }));
  const document = events({ hidden: false,
    querySelectorAll: selector => selector.includes("profile-portrait") ? profile : images });
  vm.runInNewContext(source, { window, document, navigator: { connection } });
  const firstScreen = [...profile, ...images.filter(image => image.loading !== "lazy")];
  const expected = images.filter(image => !image.cached && !firstScreen.includes(image));
  return { images, profile, firstScreen, window, document, requests, timers, idleOptions, expected, stored,
    paint() { while (frames.length) frames.shift()(); },
    idle() { while (idles.length) idles.shift()(); },
    async startBackground() {
      for (const image of firstScreen) await this.complete(image);
      this.paint(); this.idle();
    },
    async complete(image, success = true) {
      image.complete = true; image.naturalWidth = success ? 436 : 0;
      image.emit(success ? "load" : "error");
      for (let index = 0; index < 6; index++) await Promise.resolve();
    }
  };
}
async function run() {
  const restore = html.match(/<script id="restore-images">([\s\S]*?)<\/script>/)[1];
  const saved = ["./images/publications/cuformer.webp?v=e826491932dc"];
  for (const type of ["navigate", "reload", "back_forward"]) {
    const links = [];
    vm.runInNewContext(restore, {
      performance: { getEntriesByType: () => [{ type }] },
      window: { sessionStorage: { getItem: () => JSON.stringify(saved) } },
      document: { createElement: () => ({}), head: { appendChild: link => links.push(link) } }
    });
    assert.deepEqual(links.map(link => link.href), type === "navigate" ? [] : saved);
    assert.ok(links.every(link => link.rel === "preload" && link.as === "image" && link.fetchPriority === "high"));
  }
  // Missing/blocked storage never prevents the page from rendering.
  vm.runInNewContext(restore, {
    performance: { getEntriesByType: () => [{ type: "reload" }] },
    window: { sessionStorage: { getItem() { throw new Error("Blocked"); } } }
  });
  for (const options of [{}, { connection: { effectiveType: "4g" } }, { cachedPapers: true }]) {
    const e = environment(options);
    assert.equal(e.images.length, 14); // 5 research + 9 papers.
    assert.equal(e.requests.length, 0);
    await e.startBackground();
    // Idle warmup has a short cap so a busy main thread cannot stall the tail.
    assert.equal(e.idleOptions[0].timeout, 300);
    // Research tabs are promoted ahead of papers, three at a time.
    assert.equal(e.requests.length, Math.min(3, e.expected.length));
    assert.equal(e.images[0].fetchPriority, "high"); // Native lead keeps its priority.
    for (let index = 0; index < e.expected.length; index++) {
      assert.equal(e.requests[index], e.expected[index]);
      await e.complete(e.expected[index]);
      e.idle();
    }
    const groupOrder = e.requests.map(image => image.container.className);
    assert.deepEqual(groupOrder.slice(0, 4), Array(4).fill("research-figure"));
    if (!options.cachedPapers) {
      assert.deepEqual(groupOrder.slice(4), Array(9).fill("publication-figure"));
    }
    e.images.forEach(image => e.window.siteImages.load(image));
    assert.equal(e.requests.length, e.expected.length); // No restart after warmup.
    assert.ok(e.images.filter(image => image.cached).every(image => image.srcAssignments === 0));
  }
  const promoted = environment();
  await promoted.startBackground();
  assert.equal(promoted.requests.length, 3);
  const tab = promoted.images.filter(image => image.panel).at(-1);
  promoted.window.siteImages.load(tab);
  assert.equal(tab.fetchPriority, "high");
  assert.equal(promoted.requests.length, 4); // Explicit interaction bypasses the queue.
  await promoted.complete(promoted.requests[0]); promoted.idle();
  await promoted.complete(promoted.requests[1]); promoted.idle();
  await promoted.complete(promoted.requests[2]); promoted.idle();
  await promoted.complete(tab); promoted.idle();
  assert.ok(promoted.requests.length > 4); // Background resumes after foreground completes.
  const firstPaper = promoted.images.find(image => image.container.className === "publication-figure");
  firstPaper.container.rect.top = 100;
  promoted.window.emit("scroll"); promoted.paint();
  assert.equal(firstPaper.fetchPriority, "high");
  // Already-warmed images are promoted but never requested twice.
  assert.equal(promoted.requests.filter(image => image === firstPaper).length, 1);
  // Hidden panels are preloaded by the queue, but scrolls must not re-request them.
  assert.equal(new Set(promoted.requests).size, promoted.requests.length);

  const failure = environment();
  const failed = failure.images.find(image => image.container.className === "publication-figure");
  failure.window.siteImages.load(failed);
  await failure.complete(failed, false);
  assert.ok(failed.container.classList.contains("image-error"));
  failure.timers.shift()();
  assert.equal(failed.srcAssignments, 1); // Retry reuses the URL after native failure.
  await failure.complete(failed);
  assert.ok(!failed.container.classList.contains("image-error"));

  const save = environment({ connection: { saveData: true } });
  await save.startBackground(); assert.equal(save.requests.length, 0);
  save.window.siteImages.load(save.images.find(image => image.panel?.hidden));
  assert.equal(save.requests.length, 1);
  for (const effectiveType of ["slow-2g", "2g", "3g"]) {
    const connection = events({ effectiveType });
    const slow = environment({ connection });
    await slow.startBackground();
    assert.equal(slow.requests.length, 0);
    slow.window.siteImages.load(slow.images[1]);
    assert.equal(slow.requests.length, 1); // Interactions still bypass the pause.
    connection.effectiveType = "4g";
    connection.emit("change"); slow.idle();
    assert.equal(slow.requests.length, 3); // Resume within the concurrency limit.
  }

  // Frames and window.load cannot bypass a slow profile image. A failed image
  // releases the gate, and a tab click works while the gate is still closed.
  const gated = environment({ cachedProfile: false });
  gated.window.emit("load"); gated.paint(); gated.idle();
  assert.equal(gated.requests.length, 0);
  for (const image of gated.firstScreen.slice(1)) await gated.complete(image);
  gated.idle(); assert.equal(gated.requests.length, 0);
  gated.window.siteImages.load(gated.images[1]);
  assert.equal(gated.requests.length, 1);
  await gated.complete(gated.images[1]); gated.idle();
  assert.equal(gated.requests.length, 1);
  await gated.complete(gated.profile[0], false); gated.idle();
  assert.equal(gated.requests.length, 4);

  const viewport = environment({ visibleContent: true });
  for (const image of viewport.firstScreen.slice(0, -1)) await viewport.complete(image);
  viewport.paint(); viewport.idle();
  assert.ok(viewport.requests.every(image => !image.panel?.hidden));
  await viewport.complete(viewport.firstScreen.at(-1)); viewport.idle();
  assert.ok(viewport.requests.some(image => image.panel?.hidden));
  const fallback = environment({ idle: false });
  await fallback.startBackground(); fallback.timers.shift()();
  assert.equal(fallback.requests.length, 3);
  const hidden = environment(); hidden.document.hidden = true; await hidden.startBackground();
  assert.equal(hidden.requests.length, 0);
  hidden.document.hidden = false; hidden.document.emit("visibilitychange"); hidden.idle();
  assert.equal(hidden.requests.length, 3);
  const print = environment(); print.window.emit("beforeprint");
  assert.equal(print.requests.length, 14);

  // Cached images in the initial viewport must not await the warmup queue or
  // be hidden and revealed again. They keep their URLs and network priority.
  const refresh = environment({ visibleContent: true, cachedPapers: true, cachedResearch: true });
  const visible = refresh.images.filter(image => image.cached);
  assert.equal(visible.length, 14); // 5 research panels + 9 publication figures.
  assert.equal(refresh.requests.length, 0);
  assert.ok(visible.every(image => image.fetchPriority ===
    (image.getAttribute("fetchpriority") || "auto") && image.srcAssignments === 0 &&
    !image.classList.contains("is-loading")));
  assert.ok(visible.filter(image => !image.panel || !image.panel.hidden)
    .every(image => image.decoding === "sync" && image.loading === "eager"));
  await refresh.startBackground();
  assert.equal(refresh.requests.length, 0); // Everything cached; no re-download.

  // On an uncached visit only visible native images get early rendering;
  // hidden tab images still wait for their original place in the queue.
  const firstPaint = environment({ visibleContent: true });
  assert.equal(firstPaint.requests.length, 10);
  assert.ok(firstPaint.requests.every(image => image.srcAssignments === 0 &&
    image.decoding === "sync" && !image.classList.contains("is-loading")));
  assert.ok(firstPaint.images.filter(image => image.panel?.hidden)
    .every(image => !firstPaint.requests.includes(image)));

  // Browsers may restore the previous scroll position after initialization.
  // Cached targets at that position must also use immediate rendering.
  const restored = environment({ cachedPapers: true });
  const restoredPaper = restored.images.find(image => image.container.className === "publication-figure");
  restoredPaper.container.rect.top = 100;
  restored.window.emit("pageshow");
  assert.equal(restoredPaper.decoding, "sync");
  assert.equal(restoredPaper.fetchPriority, "high");
  assert.equal(restoredPaper.srcAssignments, 0);
  // The lead figure loads eagerly from HTML, so the queue issues no requests
  // here — everything else is cached.
  assert.equal(restored.requests.length, 0);
  restored.window.emit("pagehide");
  assert.deepEqual(restored.stored.at(-1).value, [restoredPaper.getAttribute("src")]);
  restoredPaper.container.rect.top = 2000;
  restored.window.emit("pagehide");
  assert.deepEqual(restored.stored.at(-1).value, []); // Clear the snapshot at the top.

  const css = fs.readFileSync(path.join(root, "styles/main.css"), "utf8");
  assert.ok(!css.includes("publication-fade"));
  assert.ok(!css.includes(".publication-figure img.is-loading"));
  assert.ok(!css.includes(".research-figure img.is-loading"));
  return "Passed: first-screen completion gate; errors and cached images; slow-network pause " +
    "and recovery; preserved lead priority; ordered concurrency; interactions; retry; printing.";
}
module.exports = run;
if (require.main === module) {
  run().then(console.log).catch(error => { console.error(error); process.exitCode = 1; });
}
