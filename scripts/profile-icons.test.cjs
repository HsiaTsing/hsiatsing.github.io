/* Run with: node scripts/profile-icons.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const theme = fs.readFileSync(path.join(__dirname, "theme.js"), "utf8");
const row = html.match(/<p class="profile-links">([\s\S]*?)<\/p>/)[1];
const pictures = [...row.matchAll(/<picture><source media="([^"]+)" srcset="([^"]+)"><img\b[^>]*src="([^"]+)"[^>]*><\/picture>/g)];
function events(target = {}) {
  const handlers = new Map();
  target.addEventListener = (name, callback) => {
    if (!handlers.has(name)) handlers.set(name, []);
    handlers.get(name).push(callback);
  };
  target.emit = (name, event) => (handlers.get(name) || []).forEach(callback => callback(event));
  return target;
}
function environment(systemDark = false, store = { value: null }, blocked = false) {
  let parsed = false, storageCalls = 0;
  const writes = [];
  const attrs = {};
  const system = events({ matches: systemDark });
  const sources = pictures.map(([, initial, dark, light]) => {
    let media = initial;
    return { dark, light, get media() { return media; }, set media(value) {
      writes.push(value); media = value;
    } };
  });
  const rootElement = {
    setAttribute: (name, value) => { attrs[name] = value; },
    getAttribute: name => attrs[name] ?? null,
    classList: { add() {}, remove() {} }
  };
  const button = events({ hidden: true, setAttribute() {} });
  const sheet = { media: "", sheet: {} };
  const document = events({ documentElement: rootElement, readyState: "loading",
    querySelectorAll: () => parsed ? sources : [],
    querySelector: () => ({ setAttribute() {} }),
    getElementById: id => id === "dark-theme-styles" ? sheet : (parsed ? button : null)
  });
  const window = events({
    matchMedia: query => query.includes("color-scheme") ? system : { matches: true },
    localStorage: {
      getItem() { storageCalls++; if (blocked) throw new Error("Storage unavailable"); return store.value; },
      setItem(key, value) { storageCalls++; if (blocked) throw new Error("Storage unavailable"); store.value = value; }
    }
  });
  const context = { document, window };
  vm.runInNewContext(theme, context);
  const firstTheme = attrs["data-theme"];
  parsed = true;
  const inline = html.match(/<script>(if \(window\.syncProfileIcons\)[\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(inline, context);
  const initialWrites = writes.length;
  document.emit("DOMContentLoaded");
  assert.equal(writes.length, initialWrites); // DOM readiness must not change the source again.
  return { sources, writes, button, sheet, firstTheme,
    selected: () => attrs["data-theme"], storageCalls: () => storageCalls,
    urls: () => sources.map(source => source.media === "all" ||
      source.media === "(prefers-color-scheme: dark)" && system.matches ? source.dark : source.light),
    systemChange(dark) { system.matches = dark; system.emit("change"); },
    storageChange(value) {
      store.value = value;
      window.emit("storage", { key: "qing-xia-theme", newValue: value });
    }
  };
}
function run() {
  assert.equal(pictures.length, 3);
  assert.equal([...row.matchAll(/<img class="profile-link-icon"/g)].length, 6);
  assert.equal([...row.matchAll(/class="profile-icon-spare"/g)].length, 3);
  assert.ok(!html.includes("loadProfileIcons"));
  assert.ok(!row.includes("data-icon-src") && !row.includes("<noscript>"));
  for (const [, media, dark, light] of pictures) {
    assert.equal(media, "(prefers-color-scheme: dark)");
    for (const url of [light, dark]) {
      assert.ok(fs.statSync(path.join(root, url.split("?")[0])).size > 0);
    }
  }
  for (const [tag] of row.matchAll(/<img class="profile-link-icon"[^>]*>/g)) {
    assert.match(tag, /\bsrc="/);
    assert.match(tag, /\bfetchpriority="high"/);
  }
  const portrait = html.match(/class="profile-portrait"[^>]*src="([^"]+)"/)[1];
  assert.ok(html.includes('rel="preload" as="image" href="' + portrait + '" fetchpriority="high"'));

  for (const dark of [false, true]) {
    const store = { value: null };
    const e = environment(dark, store);
    assert.equal(e.selected(), dark ? "dark" : "light");
    assert.equal(e.storageCalls(), 1);
    assert.equal(e.writes.length, 0); // Initialization never replaces native picture selection.
    assert.ok(e.urls().every(url => url.includes("-dark.webp") === dark));
    assert.equal(e.button.hidden, false);
    e.systemChange(!dark);
    assert.equal(e.selected(), dark ? "light" : "dark");
    assert.ok(e.urls().every(url => url.includes("-dark.webp") !== dark));
    assert.equal(e.writes.length, 0);

    e.button.emit("click");
    assert.equal(e.selected(), dark ? "dark" : "light");
    assert.ok(e.sources.every(source => source.media === (dark ? "all" : "not all")));
    assert.ok(e.urls().every(url => url.includes("-dark.webp") === dark));
    e.systemChange(!dark);
    assert.equal(e.selected(), dark ? "dark" : "light"); // Explicit choice overrides system changes.
    assert.equal(store.value, dark ? "dark" : "light");
    const refresh = environment(!dark, store);
    assert.equal(refresh.firstTheme, store.value); // Saved choice applies in the head.
    assert.equal(refresh.selected(), store.value);
    assert.ok(refresh.urls().every(url => url.includes("-dark.webp") === dark));
    assert.equal(refresh.writes.length, 3); // Picture selection is corrected by the inline row script.
    refresh.storageChange(null);
    assert.equal(refresh.selected(), dark ? "light" : "dark");
    assert.ok(refresh.sources.every(source => source.media === "(prefers-color-scheme: dark)"));
  }
  assert.equal(environment(true, { value: "invalid" }).selected(), "dark");
  const unavailable = environment(false, { value: "dark" }, true);
  assert.equal(unavailable.selected(), "light");
  unavailable.button.emit("click");
  assert.equal(unavailable.selected(), "dark");
  const css = fs.readFileSync(path.join(root, "styles/main.css"), "utf8") +
    fs.readFileSync(path.join(root, "styles/dark.css"), "utf8");
  assert.ok(!css.includes("profile-link-icon-light") && !css.includes("profile-link-icon-dark"));
  return "Passed: native pictures select six high-priority visible icons without JS; " +
    "three spare images remain deferred; initial/system/manual themes stay aligned; " +
    "system default without a preference; persisted manual selection survives refresh; " +
    "saved picture selection applies before DOM readiness; storage removal and blocked storage handled.";
}
module.exports = run;
if (require.main === module) {
  try { console.log(run()); } catch (error) { console.error(error); process.exitCode = 1; }
}
