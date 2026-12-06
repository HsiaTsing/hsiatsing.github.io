/* Run with: node scripts/profile-icons.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const head = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const theme = fs.readFileSync(path.join(__dirname, "theme.js"), "utf8");
const row = html.match(/<p class="profile-links">([\s\S]*?)<\/p>/)[1];

function events(target = {}) {
  const listeners = new Map();
  target.addEventListener = (name, callback, options) => {
    if (!listeners.has(name)) listeners.set(name, new Map());
    listeners.get(name).set(callback, options);
  };
  target.emit = (name, event) => {
    for (const [callback, options] of [...(listeners.get(name) || [])]) {
      if (options?.once) listeners.get(name).delete(callback);
      callback(event);
    }
  };
  return target;
}

function environment({ systemDark = false, saved = null, idle = true } = {}) {
  const requests = [], idles = [], timers = [];
  const attrs = {};
  let parsed = false;
  const images = [...row.replace(/<noscript>[\s\S]*?<\/noscript>/g, "").matchAll(/<img\b[^>]*>/g)]
    .map(([tag]) => {
      const values = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)]
        .map(([, name, value]) => [name, value]));
      const image = { getAttribute: name => values[name] ?? null,
        classList: { contains: name => values.class.split(" ").includes(name) },
        fetchPriority: values.fetchpriority || "auto" };
      Object.defineProperty(image, "src", { set(value) {
        values.src = value;
        requests.push({ image, url: value, priority: image.fetchPriority });
      } });
      return image;
    });
  const rootElement = { getAttribute: name => attrs[name] ?? null,
    setAttribute: (name, value) => { attrs[name] = value; },
    classList: { add() {}, remove() {} } };
  const document = events({ documentElement: rootElement, readyState: "loading",
    querySelectorAll: () => parsed ? images.filter(image => image.getAttribute("data-icon-src")) : [],
    querySelector: () => ({ setAttribute() {} }),
    getElementById: id => id === "dark-theme-styles" ? { sheet: {}, media: "" } : null });
  const window = events({
    localStorage: { getItem: () => saved },
    matchMedia: query => events({ matches: query.includes("color-scheme") && systemDark }),
    setTimeout: (callback, delay) => timers.push({ callback, delay }) });
  if (idle) window.requestIdleCallback = callback => idles.push(callback);
  const context = { window, document, navigator: { platform: "Win32" } };
  vm.runInNewContext(head, context);
  vm.runInNewContext(theme, context);
  assert.equal(requests.length, 0);
  parsed = true;
  images.filter(image => image.getAttribute("src")).forEach(image => {
    requests.push({ image, url: image.getAttribute("src"), priority: image.fetchPriority });
  });
  vm.runInNewContext("window.loadProfileIcons();", context);
  return { window, images, requests, idles, timers,
    selected: () => attrs["data-theme"],
    switchTo: value => window.emit("storage", { key: "qing-xia-theme", newValue: value }),
    warm() {
      window.emit("load");
      assert.equal(requests.length, 6);
      if (idle) { while (idles.length) idles.shift()(); }
      else { timers.find(timer => timer.delay === 250).callback(); }
    }
  };
}

function run() {
  assert.match(html, /class="profile-portrait"[^>]*fetchpriority="high"/);
  const portrait = html.match(/class="profile-portrait"[^>]*src="([^"]+)"/)[1];
  assert.ok(html.includes('rel="preload" as="image" href="' + portrait + '" fetchpriority="high"'));
  assert.ok(row.includes("<noscript>"));
  const fallback = [...row.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)]
    .flatMap(([, content]) => [...content.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)]);
  assert.equal(fallback.length, 6);
  fallback.forEach(([, url]) => assert.ok(fs.existsSync(path.join(root, url.split("?")[0]))));
  for (const options of [
    {}, { systemDark: true }, { saved: "dark" }, { saved: "light", systemDark: true },
    { idle: false }, { saved: "invalid", systemDark: true }
  ]) {
    const e = environment(options);
    const dark = e.selected() === "dark";
    assert.equal(e.images.length, 9);
    assert.equal(e.requests.length, 6);
    assert.ok(e.requests.every(request => request.priority === "high"));
    assert.equal(e.images.filter(image => image.getAttribute("src")).length, 6);
    const themed = e.requests.filter(request => request.image.getAttribute("data-icon-src"));
    assert.equal(themed.length, 3);
    assert.ok(themed.every(request => request.image.classList.contains("profile-link-icon-dark") === dark));
    e.window.loadProfileIcons();
    assert.equal(e.requests.length, 6);
    e.warm();
    assert.equal(e.requests.length, 9);
    assert.ok(e.requests.slice(6).every(request => request.priority === "low"));
    e.switchTo(dark ? "light" : "dark");
    assert.equal(e.requests.length, 9);
    assert.ok(e.images.filter(image => image.getAttribute("data-icon-src") &&
      image.classList.contains("profile-link-icon-dark") !== dark)
      .every(image => image.fetchPriority === "high"));
  }
  // Switching before the idle warmup must load the newly visible three now.
  const early = environment();
  early.switchTo("dark");
  assert.equal(early.requests.length, 9);
  // With the unified loader present, theme.js must not independently warm the
  // spare images. A theme switch delegates its three visible targets instead.
  const controlled = environment();
  const delegated = [];
  controlled.window.siteImages = { load(image, urgent) {
    delegated.push({ image, urgent });
    return true;
  } };
  controlled.warm();
  assert.equal(controlled.requests.length, 6);
  assert.equal(delegated.length, 0);
  controlled.switchTo("dark");
  assert.equal(delegated.length, 3);
  assert.ok(delegated.every(call => call.urgent === true));
  assert.equal(controlled.requests.length, 6);
  assert.ok(early.requests.slice(6).every(request => request.priority === "high"));
  early.window.emit("load");
  while (early.idles.length) early.idles.shift()();
  assert.equal(early.requests.length, 9);
  return "Passed: six visible high-priority icons; three deferred low-priority icons; " +
    "saved/system themes; early switches; no duplicate src assignments; idle fallback and noscript.";
}

module.exports = run;
if (require.main === module) {
  try { console.log(run()); } catch (error) { console.error(error); process.exitCode = 1; }
}
