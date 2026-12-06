/* Run with: node scripts/profile-icons.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const theme = html.match(/<script>\n\/\* Inlined from scripts\/theme\.js[\s\S]*?\n<\/script>/)[0]
  .replace(/^<script>\n[\s\S]*?\*\/\n/, "").replace(/<\/script>$/, "");
const css = fs.readFileSync(path.join(root, "styles/main.css"), "utf8") +
  fs.readFileSync(path.join(root, "styles/dark.css"), "utf8");
const row = html.match(/<p class="profile-links">([\s\S]*?)<\/p>/)[1];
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
  const attrs = {};
  const system = events({ matches: systemDark });
  const rootElement = {
    setAttribute: (name, value) => { attrs[name] = value; },
    getAttribute: name => attrs[name] ?? null,
    classList: { add() {}, remove() {} }
  };
  const button = events({ hidden: true, setAttribute() {} });
  const sheet = { media: "", sheet: {} };
  const document = events({ documentElement: rootElement, readyState: "loading",
    querySelectorAll: () => parsed ? [] : [],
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
  vm.runInNewContext(theme, { document, window });
  const firstTheme = attrs["data-theme"];
  parsed = true;
  document.emit("DOMContentLoaded");
  return { rootElement, button, sheet, firstTheme,
    selected: () => attrs["data-theme"], storageCalls: () => storageCalls,
    systemChange(dark) { system.matches = dark; system.emit("change"); },
    storageChange(value) {
      store.value = value;
      window.emit("storage", { key: "qing-xia-theme", newValue: value });
    }
  };
}
function run() {
  // All nine icons are real, high-priority images so they download together.
  const icons = [...row.matchAll(/<img\b[^>]*class="profile-link-icon[^"]*"[^>]*>/g)].map(([tag]) => tag);
  assert.equal(icons.length, 9);
  for (const tag of icons) {
    assert.match(tag, /\bsrc="\.\/images\/icons\//);
    assert.match(tag, /\bfetchpriority="high"/);
    assert.ok(!tag.includes("data-light-src") && !tag.includes("data-dark-src"));
    assert.ok(!tag.includes("loading="), "icons must not be lazy-loaded");
  }
  const light = icons.filter(tag => tag.includes("theme-light-icon"));
  const dark = icons.filter(tag => tag.includes("theme-dark-icon"));
  assert.equal(light.length, 3);
  assert.equal(dark.length, 3);
  for (const tag of light) {
    const url = tag.match(/src="([^"]+)"/)[1];
    assert.ok(!url.includes("-dark.webp"), "light variant must use the light file");
  }
  for (const tag of dark) {
    const url = tag.match(/src="([^"]+)"/)[1];
    assert.ok(url.includes("-dark.webp"), "dark variant must use the dark file");
  }
  for (const tag of icons) {
    const url = tag.match(/src="([^"]+)"/)[1];
    assert.ok(fs.statSync(path.join(root, url.split("?")[0])).size > 0);
  }
  assert.ok(!row.includes("<picture>") && !row.includes("syncProfileIcons"));
  assert.ok(!html.includes("loadProfileIcons"));
  assert.ok(css.includes("html[data-theme=\"dark\"] .profile-link-icon.theme-light-icon"));
  assert.ok(css.includes("html[data-theme=\"dark\"] .profile-link-icon.theme-dark-icon"));
  assert.ok(css.includes(".profile-link-icon.theme-dark-icon"));
  assert.ok(!css.includes("profile-link-icon-light") && !css.includes("profile-link-icon-dark"));

  const portrait = html.match(/class="profile-portrait"[^>]*src="([^"]+)"/)[1];
  assert.ok(html.includes('rel="preload" as="image" href="' + portrait + '" fetchpriority="high"'));

  for (const darkMode of [false, true]) {
    const store = { value: null };
    const e = environment(darkMode, store);
    assert.equal(e.selected(), darkMode ? "dark" : "light");
    assert.equal(e.storageCalls(), 1);
    assert.equal(e.firstTheme, darkMode ? "dark" : "light"); // Applied in head, before paint.
    e.systemChange(!darkMode);
    assert.equal(e.selected(), darkMode ? "light" : "dark");
    e.button.emit("click");
    assert.equal(e.selected(), darkMode ? "dark" : "light");
    assert.equal(store.value, darkMode ? "dark" : "light");
    const refresh = environment(!darkMode, store);
    assert.equal(refresh.firstTheme, store.value); // Saved choice applies in the head.
    assert.equal(refresh.selected(), store.value);
    refresh.storageChange(null);
    assert.equal(refresh.selected(), darkMode ? "light" : "dark");
    assert.ok(refresh.sheet.media === (darkMode ? "not all" : "screen"));
  }
  assert.equal(environment(true, { value: "invalid" }).selected(), "dark");
  const unavailable = environment(false, { value: "dark" }, true);
  assert.equal(unavailable.selected(), "light");
  unavailable.button.emit("click");
  assert.equal(unavailable.selected(), "dark");
  return "Passed: nine real high-priority icons load together; theme variants use distinct files " +
    "with CSS visibility; initial/system/manual themes stay aligned; persisted manual choice " +
    "survives refresh; storage removal and blocked storage handled.";
}
module.exports = run;
if (require.main === module) {
  try { console.log(run()); } catch (error) { console.error(error); process.exitCode = 1; }
}
