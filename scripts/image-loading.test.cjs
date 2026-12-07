/* Run with: node scripts/image-loading.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const code = html.match(/<script id="research-tabs">([\s\S]*?)<\/script>/)[1];
function environment(readyState = "loading") {
  let onLoad;
  const panels = Array.from({ length: 5 }, (_, index) => ({
    images: [{ loading: index === 0 ? "eager" : "lazy" }],
    querySelectorAll() { return this.images; }
  }));
  const tabs = panels.map((panel, index) => ({
    attrs: { "aria-controls": String(index) }, textContent: "Tab " + index, handlers: {},
    getAttribute(name) { return this.attrs[name]; },
    setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(name, callback) { this.handlers[name] = callback; },
    focus() { this.focused = true; }
  }));
  const tabList = { hidden: true, querySelectorAll: () => tabs };
  vm.runInNewContext(code, {
    document: { readyState, querySelector: () => ({
      classList: { add() {} }, querySelector: () => tabList
    }), getElementById: index => panels[Number(index)], documentElement: { classList: { remove() {} } } },
    window: { addEventListener(name, callback, options) {
      assert.equal(name, "load"); assert.equal(options.once, true); onLoad = callback;
    } }
  });
  return { panels, tabs, load: () => onLoad() };
}
function run() {
  const figures = [...html.matchAll(/<(div|figure) class="(research-figure|publication-figure)">([\s\S]*?)<\/\1>/g)];
  const research = [], papers = [];
  figures.forEach(([, , kind, content]) => {
    const attrs = Object.fromEntries([...content.match(/<img\b[^>]*>/)[0].matchAll(/([\w-]+)="([^"]*)"/g)]
      .map(([, name, value]) => [name, value]));
    assert.ok(attrs.src && attrs.width && attrs.height);
    assert.ok(fs.statSync(path.join(root, attrs.src.split("?")[0])).size > 0);
    (kind === "research-figure" ? research : papers).push(attrs);
  });
  assert.equal(research.length, 5); assert.equal(papers.length, 15);
  assert.equal(research[0].loading, "eager");
  assert.notEqual(research[0].fetchpriority, "high");
  assert.ok(research.slice(1).every(image => image.loading === "lazy"));
  assert.ok(papers.every(image => image.loading === "lazy"));
  for (const removed of ["measureLabel", "ResizeObserver", "research-images.js", "siteImages", "restore-images"]) {
    assert.ok(!html.includes(removed), removed);
  }
  const e = environment();
  assert.equal(e.panels.filter(panel => !panel.hidden).length, 1);
  assert.ok(e.panels.slice(1).every(panel => panel.images[0].loading === "lazy"));
  e.load();
  assert.ok(e.panels.every(panel => panel.images[0].loading === "eager"));
  assert.ok(environment("complete").panels.every(panel => panel.images[0].loading === "eager"));
  const early = environment();
  early.tabs[3].handlers.click();
  assert.equal(early.panels[3].hidden, false);
  assert.equal(early.panels[3].images[0].loading, "eager");
  assert.ok(early.tabs[3].focused);
  early.tabs[3].handlers.keydown({ key: "End", preventDefault() {} });
  assert.equal(early.panels[4].hidden, false);
  early.tabs[4].handlers.keydown({ key: "ArrowRight", preventDefault() {} });
  assert.equal(early.panels[0].hidden, false);
  return "Passed: native images and dimensions; lead at default priority; merged after-load research warmup; click/keyboard tabs; no measured layout.";
}
module.exports = run;
if (require.main === module) { try { console.log(run()); } catch (error) { console.error(error); process.exitCode = 1; } }
