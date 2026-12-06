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
      callback();
    }
  };
  return target;
}

function classList() {
  const values = new Set();
  return { add: value => values.add(value), remove: value => values.delete(value),
    contains: value => values.has(value),
    toggle: (value, on) => on ? values.add(value) : values.delete(value) };
}

function environment({ cachedPapers = false, loadingPapers = false } = {}) {
  const frames = [], idles = [], timers = [], requests = [];
  // Use the actual wrapper tags/classes and image URLs in index.html. In
  // particular, a research DIV must never match closest("figure").
  const images = [...html.matchAll(/<(div|figure) class="(research-figure|publication-figure)">([\s\S]*?)<\/\1>/g)]
    .flatMap(([, tag, className, content]) => {
      const imageTag = content.match(/<img\b[^>]*>/)?.[0];
      const url = imageTag?.match(/\b(data-src|src)="([^"]+)"/);
      if (!url) return [];
      if (className === "research-figure" && url[1] !== "data-src") return [];
      if (className === "publication-figure") {
        assert.match(imageTag, /\bloading="lazy"/);
        assert.match(imageTag, /\bdecoding="async"/);
        assert.ok(!content.includes("<noscript>"));
      }
      assert.ok(fs.statSync(path.join(root, url[2].split("?")[0])).size > 0);
      const container = { tag, className, classList: classList(),
        getBoundingClientRect: () => ({ top: 2000, bottom: 2124, left: 0, right: 228 }) };
      const native = url[1] === "src";
      const attrs = { [url[1]]: url[2] };
      let started = native && loadingPapers;
      let loading = native ? "lazy" : "eager";
      const image = events({ container, classList: classList(), url: native ? url[2] : null,
        complete: native && cachedPapers, naturalWidth: native && cachedPapers ? 436 : 0,
        srcAssignments: 0,
        getAttribute: name => attrs[name], hasAttribute: name => name in attrs,
        removeAttribute: name => delete attrs[name],
        closest: selector => selector.split(",").some(part =>
          part.trim() === tag || part.trim() === "." + className) ? container : null,
        decode: () => Promise.resolve() });
      Object.defineProperty(image, "src", { set(value) {
        image.srcAssignments++;
        image.url = value;
        image.complete = false;
        image.naturalWidth = 0;
        started = true;
        requests.push(image);
      } });
      Object.defineProperty(image, "loading", { get() { return loading; }, set(value) {
        loading = value;
        if (native && value === "eager" && !started && !image.complete) {
          started = true;
          requests.push(image);
        }
      } });
      return [image];
    });
  const window = events({ innerHeight: 800, innerWidth: 1200,
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    requestIdleCallback: callback => idles.push(callback),
    setTimeout: callback => timers.push(callback),
    IntersectionObserver: function () { this.observe = () => {}; } });
  const document = events({ readyState: "interactive", hidden: false, querySelectorAll: () => images });
  vm.runInNewContext(source, { window, document, navigator: {}, Date });
  return { images, window, requests, timers,
    startBackground() {
      window.emit("load");
      while (frames.length) frames.shift()();
      this.idle();
    },
    idle() { while (idles.length) idles.shift()(); },
    async complete(image, success = true) {
      image.complete = true;
      image.naturalWidth = success ? 436 : 0;
      image.emit(success ? "load" : "error");
      for (let index = 0; index < 6; index++) await Promise.resolve();
    }
  };
}

async function run() {
  const e = environment();
  const research = e.images.filter(image => image.container.className === "research-figure");
  const papers = e.images.filter(image => image.container.className === "publication-figure");
  assert.equal(research.length, 4);
  assert.equal(papers.length, 9);
  assert.ok(papers.every(image => image.hasAttribute("src") && !image.hasAttribute("data-src")));
  assert.ok(papers.every(image => image.loading === "lazy"));

  // Direct tab navigation works before background warmup, with the real DIVs.
  for (const image of research) {
    assert.equal(image.closest("figure"), null);
    e.window.siteImages.load(image);
    assert.ok(image.url.includes("images/research/"));
    assert.equal(image.fetchPriority, "high");
    assert.ok(image.classList.contains("is-loading"));
    await e.complete(image);
    assert.ok(image.classList.contains("is-loaded"));
    assert.ok(!image.classList.contains("is-loading"));
  }
  // One failed image must release its slot rather than stall the shared queue.
  e.startBackground();
  assert.equal(e.requests.length, 5);
  await e.complete(papers[0], false);
  assert.ok(papers[0].container.classList.contains("image-error"));
  e.idle();
  assert.equal(e.requests.length, 6);
  await e.complete(papers[1]);

  // All hidden research images also warm successfully without user interaction.
  const warm = environment();
  warm.startBackground();
  for (let index = 0; index < warm.images.length; index++) {
    assert.equal(warm.requests.length, index + 1);
    assert.equal(warm.requests[index], warm.images[index]);
    await warm.complete(warm.images[index]);
    warm.idle();
  }
  assert.ok(warm.images.every(image => image.classList.contains("is-loaded")));
  assert.ok(warm.images.filter(image => image.hasAttribute("src"))
    .every(image => image.srcAssignments === 0));
  // Hover/focus/click after warmup must never request the same image twice.
  warm.images.forEach(image => warm.window.siteImages.load(image));
  assert.equal(warm.requests.length, warm.images.length);

  // Cached paper images stay visible and never receive a replacement src or
  // a loading class, even if load fired before the enhancement script ran.
  const cached = environment({ cachedPapers: true });
  const cachedPapers = cached.images.filter(image => image.hasAttribute("src"));
  cachedPapers.forEach(image => cached.window.siteImages.load(image));
  assert.equal(cached.requests.length, 0);
  assert.ok(cachedPapers.every(image => image.srcAssignments === 0 &&
    !image.classList.contains("is-loading") && image.loading === "lazy"));
  cached.startBackground();
  for (const image of cached.images.filter(image => !image.hasAttribute("src"))) {
    await cached.complete(image);
    cached.idle();
  }
  assert.equal(cached.requests.length, 4);

  // Native requests already in flight are observed, not restarted.
  const inFlight = environment({ loadingPapers: true });
  const paper = inFlight.images.find(image => image.hasAttribute("src"));
  inFlight.window.siteImages.load(paper);
  assert.equal(inFlight.requests.length, 0);
  assert.equal(paper.srcAssignments, 0);
  await inFlight.complete(paper, false);
  assert.ok(paper.classList.contains("is-error"));
  inFlight.timers.shift()();
  assert.equal(paper.srcAssignments, 1);
  await inFlight.complete(paper);
  assert.ok(!paper.classList.contains("is-error"));

  // An error that occurred before the script attached its listeners is retried.
  const missedError = environment();
  const failedPaper = missedError.images.find(image => image.hasAttribute("src"));
  failedPaper.complete = true;
  missedError.window.siteImages.load(failedPaper);
  assert.equal(failedPaper.srcAssignments, 1);
  await missedError.complete(failedPaper);
  assert.ok(failedPaper.classList.contains("is-loaded"));

  const css = fs.readFileSync(path.join(root, "styles/main.css"), "utf8");
  assert.ok(!css.includes("publication-fade"));
  assert.ok(!css.includes(".publication-figure img.is-loading"));
  return "Passed: all four research tabs load on demand and during bounded warmup; " +
    "all nine native paper figures load; cached/in-flight images are not restarted; " +
    "errors release queue slots and retry; no loading fade or duplicate requests.";
}

module.exports = run;
if (require.main === module) {
  run().then(console.log).catch(error => { console.error(error); process.exitCode = 1; });
}
