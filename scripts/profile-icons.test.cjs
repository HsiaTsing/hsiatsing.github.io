/* Run with: node scripts/profile-icons.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const themeInit = html.match(/<script id="theme-init">([\s\S]*?)<\/script>/)[1];
const theme = fs.readFileSync(path.join(__dirname, "theme.js"), "utf8");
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
function environment(systemDark = false, store = { value: null }, blocked = false,
  motion = { reduced: true, supported: false }) {
  let parsed = false, storageCalls = 0;
  let transitions = 0;
  const attrs = {};
  const system = events({ matches: systemDark });
  const rootElement = {
    setAttribute: (name, value) => { attrs[name] = value; },
    getAttribute: name => attrs[name] ?? null,
    classList: { add() {}, remove() {} }
  };
  const buttonAttrs = {};
  const button = events({ disabled: true, setAttribute: (key, value) => { buttonAttrs[key] = value; } });
  const sheet = { media: "", sheet: {} };
  const document = { documentElement: rootElement,
    querySelector: () => ({ setAttribute() {} }),
    getElementById: id => id === "dark-theme-styles" ? sheet : (parsed ? button : null)
  };
  const window = events({
    matchMedia: query => query.includes("color-scheme") ? system : { matches: motion.reduced },
    localStorage: {
      getItem() { storageCalls++; if (blocked) throw new Error("Storage unavailable"); return store.value; },
      setItem(key, value) { storageCalls++; if (blocked) throw new Error("Storage unavailable"); store.value = value; }
    }
  });
  if (motion.supported) {
    document.startViewTransition = update => {
      transitions++; update();
      return { ready: Promise.resolve() };
    };
  }
  vm.runInNewContext(themeInit, { document, window });
  const firstTheme = attrs["data-theme"];
  parsed = true;
  assert.equal(button.disabled, true);
  vm.runInNewContext(theme, { document, window });
  assert.equal(button.disabled, false);
  assert.equal(buttonAttrs["aria-checked"], String(firstTheme === "dark"));
  return { rootElement, button, sheet, firstTheme,
    transitions: () => transitions,
    selected: () => attrs["data-theme"], storageCalls: () => storageCalls,
    systemChange(dark) { system.matches = dark; system.emit("change"); },
    storageChange(value) {
      store.value = value;
      window.emit("storage", { key: "qing-xia-theme", newValue: value });
    }
  };
}
function run() {
  const buttonTag = html.match(/<button class="theme-toggle"[^>]*>/)[0];
  assert.ok(!/\bhidden\b/.test(buttonTag));
  assert.ok(/\bdisabled\b/.test(buttonTag));
  // The toggle sits in the page header, so it scrolls away with the card
  // instead of floating over the content while scrolling.
  const headerStart = html.indexOf('<header class="page-header">');
  assert.ok(headerStart > -1 && headerStart < html.indexOf(buttonTag));
  assert.ok(html.indexOf(buttonTag) < html.indexOf("</header>"));
  assert.ok(!/position:\s*fixed/.test(css.slice(css.indexOf(".theme-toggle {"))));
  // All icons are real, high-priority images so they download together.
  const icons = [...row.matchAll(/<img\b[^>]*class="profile-link-icon[^"]*"[^>]*>/g)].map(([tag]) => tag);
  assert.equal(icons.length, 8);
  for (const tag of icons) {
    assert.match(tag, /\bsrc="\.\/images\/icons\//);
    assert.match(tag, /\bfetchpriority="high"/);
    assert.ok(!tag.includes("data-light-src") && !tag.includes("data-dark-src"));
    assert.ok(!tag.includes("loading="), "icons must not be lazy-loaded");
  }
  const light = icons.filter(tag => tag.includes("theme-light-icon"));
  const dark = icons.filter(tag => tag.includes("theme-dark-icon"));
  assert.equal(light.length, 2);
  assert.equal(dark.length, 2);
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
  for (const motion of [
    { reduced: false, supported: true },
    { reduced: true, supported: true },
    { reduced: false, supported: false }
  ]) {
    const animated = environment(false, { value: null }, false, motion);
    assert.equal(animated.transitions(), 0); // Never animate the first render.
    animated.button.emit("click");
    assert.equal(animated.selected(), "dark");
    assert.equal(animated.transitions(), !motion.reduced && motion.supported ? 1 : 0);
  }
  assert.ok(css.includes("theme-fade 420ms") && css.includes("background-color 420ms"));
  return "Passed: eight real high-priority icons load together; theme variants use distinct files " +
    "with CSS visibility (the Beihang seal keeps one white-disc file for both themes); " +
    "initial/system/manual themes stay aligned; persisted manual choice " +
    "survives refresh; storage removal and blocked storage handled.";
}
module.exports = run;
if (require.main === module) {
  try { console.log(run()); } catch (error) { console.error(error); process.exitCode = 1; }
}
