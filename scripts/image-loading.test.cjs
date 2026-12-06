/* Run with: node scripts/image-loading.test.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const source = fs.readFileSync(path.join(__dirname, "research-images.js"), "utf8");
function run() {
  const figures = [...html.matchAll(/<(div|figure) class="(research-figure|publication-figure)">([\s\S]*?)<\/\1>/g)];
  const research = [], papers = [];
  figures.forEach(([, , kind, content]) => {
    const tag = content.match(/<img\b[^>]*>/)[0];
    const attrs = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
    assert.ok(attrs.src && attrs.width && attrs.height);
    assert.ok(fs.statSync(path.join(root, attrs.src.split("?")[0])).size > 0);
    (kind === "research-figure" ? research : papers).push(attrs);
  });
  assert.equal(research.length, 5);
  assert.equal(papers.length, 9);
  assert.equal(research[0].loading, "eager");
  assert.ok(research.slice(1).every(image => image.loading === "lazy"));
  assert.ok(papers.every(image => image.loading === "lazy"));
  assert.ok(!html.includes("restore-images") && !html.includes("siteImages"));
  assert.ok(!html.includes("orientation-transition"));
  // Tabs are measured inline so the bar never paints its equal-width fallback.
  assert.ok(html.includes("measureLabel") && html.includes("research-tab-label"));
  let onLoad;
  const remaining = research.slice(1).map(() => ({ loading: "lazy" }));
  const document = { readyState: "interactive", querySelectorAll: () => remaining };
  vm.runInNewContext(source, { document, window: { addEventListener(name, callback, options) {
    assert.equal(name, "load"); assert.equal(options.once, true); onLoad = callback;
  } } });
  assert.ok(remaining.every(image => image.loading === "lazy"));
  onLoad();
  assert.ok(remaining.every(image => image.loading === "eager"));
  const cached = [{ loading: "lazy" }];
  vm.runInNewContext(source, { document: { readyState: "complete", querySelectorAll: () => cached } });
  assert.equal(cached[0].loading, "eager");
  return "Passed: native image URLs and dimensions; lead eager, papers lazy; four research images warm after load; tabs measured inline.";
}
module.exports = run;
if (require.main === module) { try { console.log(run()); } catch (error) { console.error(error); process.exitCode = 1; } }
