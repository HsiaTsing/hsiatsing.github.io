/* Follow the system until the user saves a manual preference. */
(function () {
  "use strict";
  var root = document.documentElement;
  var darkStyles = document.getElementById("dark-theme-styles");
  var themeColor = document.querySelector('meta[name="theme-color"]');
  var systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var storageKey = "qing-xia-theme";
  var choice = validTheme(root.getAttribute("data-theme-choice"));
  var button = document.getElementById("theme-toggle");
  if (!button) { return; }

  function validTheme(value) { return value === "light" || value === "dark" ? value : null; }
  function selectedTheme() { return choice || (systemTheme.matches ? "dark" : "light"); }
  function applyTheme() {
    var dark = selectedTheme() === "dark";
    root.setAttribute("data-theme", dark ? "dark" : "light");
    darkStyles.media = dark ? "screen" : "not all";
    themeColor.setAttribute("content", dark ? "#12171d" : "#f0f0f0");
    var label = dark ? "Switch to light theme" : "Switch to dark theme";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    button.setAttribute("aria-pressed", String(dark));
  }
  applyTheme();
  function transitionTheme() {
    if (reduceMotion.matches || !document.startViewTransition) { applyTheme(); return; }
    // A single snapshot fade keeps text, icons and backgrounds in sync.
    var transition = document.startViewTransition(applyTheme);
    transition.ready.catch(function () {}); // Rapid clicks can skip an earlier transition.
  }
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
})();
