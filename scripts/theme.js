/* Follow the system until the user saves a manual preference. */
(function () {
  "use strict";
  var root = document.documentElement;
  var darkStyles = document.getElementById("dark-theme-styles");
  var themeColor = document.querySelector('meta[name="theme-color"]');
  var button = document.getElementById("theme-toggle");
  if (!button) { return; }

  var systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var storageKey = "qing-xia-theme";

  function validTheme(value) { return value === "light" || value === "dark" ? value : null; }
  function selectedTheme() { return choice || (systemTheme.matches ? "dark" : "light"); }

  var choice = validTheme(root.getAttribute("data-theme-choice"));

  /* The switch is labelled "Dark theme"; aria-checked carries the state. */
  function applyTheme() {
    var dark = selectedTheme() === "dark";
    root.setAttribute("data-theme", dark ? "dark" : "light");
    darkStyles.media = dark ? "screen" : "not all";
    themeColor.setAttribute("content", dark ? "#12171d" : "#f0f0f0");
    button.setAttribute("aria-checked", String(dark));
  }

  /* A single snapshot fade keeps text, icons and backgrounds in sync. */
  function transitionTheme() {
    if (reduceMotion.matches || !document.startViewTransition) { applyTheme(); return; }
    // Rapid clicks can skip an earlier transition; the rejection is expected.
    document.startViewTransition(applyTheme).ready.catch(function () {});
  }

  applyTheme();
  button.disabled = false;

  button.addEventListener("click", function () {
    choice = selectedTheme() === "dark" ? "light" : "dark";
    try { window.localStorage.setItem(storageKey, choice); } catch (error) {}
    transitionTheme();
  });

  function followSystem() { if (!choice) { transitionTheme(); } }
  if (systemTheme.addEventListener) { systemTheme.addEventListener("change", followSystem); }
  else { systemTheme.addListener(followSystem); }

  window.addEventListener("storage", function (event) {
    if (event.key === storageKey || event.key === null) {
      choice = validTheme(event.newValue);
      transitionTheme();
    }
  });
}());
