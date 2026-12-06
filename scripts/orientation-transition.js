/* CSS owns responsive layout; this script animates changes between snapshots. */
(function () {
  "use strict";

  var wrapper = document.querySelector(".wrapper");
  if (!wrapper || !wrapper.animate) { return; }
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var activeAnimations = [];
  var groupElements = null;
  var savedLayout = null;
  var resizeFrame = null;
  var pendingLayout = false;

  function localRect(element, containerRect) {
    var rect = element.getBoundingClientRect();
    return { left: rect.left - containerRect.left, top: rect.top - containerRect.top, width: rect.width };
  }

  function cacheGroups() {
    var groups = [];
    function add(container, elements, panel) {
      if (container) { groups.push({ container: container, elements: elements.filter(Boolean), panel: panel }); }
    }
    add(wrapper, Array.from(wrapper.children));
    var profile = document.querySelector(".profile-section");
    if (profile) {
      add(profile, Array.from(profile.querySelectorAll(".profile-portrait, .profile-links, .subwrapper")));
    }
    var research = document.querySelector(".research-section");
    if (research) { add(research, Array.from(research.children)); }
    document.querySelectorAll(".research-item").forEach(function (panel) {
      add(panel, Array.from(panel.querySelectorAll(".research-figure, .research-copy")), true);
    });
    var papers = document.querySelector(".publication-list");
    if (papers) {
      var items = Array.from(papers.querySelectorAll(".publication-item"));
      // Track rows and their contents separately to avoid applying offsets twice.
      add(papers, items);
      items.forEach(function (item) {
        add(item, Array.from(item.querySelectorAll(".publication-figure, .publication-copy")));
      });
    }
    return groups;
  }

  function saveLayout() {
    if (reduceMotion.matches) { savedLayout = null; return; }
    if (activeAnimations.length) { return; }
    if (!groupElements) { groupElements = cacheGroups(); }
    savedLayout = {
      wrapper: wrapper.getBoundingClientRect(),
      groups: groupElements.filter(function (group) {
        return !group.panel || !group.container.hidden;
      }).map(function (group) {
        var rect = group.container.getBoundingClientRect();
        return { container: group.container, elements: group.elements,
          rects: group.elements.map(function (element) { return localRect(element, rect); }) };
      })
    };
  }

  function animate(element, frames) {
    activeAnimations.push(element.animate(frames, { duration: 420, easing: "cubic-bezier(.22, .68, .3, 1)" }));
  }

  function animateGroup(group) {
    var containerRect = group.container.getBoundingClientRect();
    group.elements.forEach(function (element, index) {
      var first = group.rects[index];
      var last = localRect(element, containerRect);
      var x = first.left - last.left, y = first.top - last.top, scale = 1;
      // The icon row stays centered as its parent changes width.
      if (element.classList.contains("profile-links")) { x += (first.width - last.width) / 2; }
      if (element.matches(".research-figure, .publication-figure") && last.width > 0) {
        scale = first.width / last.width;
      }
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && Math.abs(scale - 1) < 0.005) { return; }
      animate(element, [
        { opacity: 0.9, transform: "translate(" + x + "px, " + y + "px) scale(" + scale + ")", transformOrigin: "top left" },
        { opacity: 1, transform: "translate(0, 0) scale(1)", transformOrigin: "top left" }
      ]);
    });
  }

  function handleResize() {
    if (activeAnimations.length) { pendingLayout = true; return; }
    if (reduceMotion.matches) { savedLayout = null; return; }
    if (!savedLayout) { saveLayout(); return; }
    var last = wrapper.getBoundingClientRect();
    var x = savedLayout.wrapper.left - last.left, y = savedLayout.wrapper.top - last.top;
    savedLayout.groups.forEach(animateGroup);
    if (Math.abs(x) >= 0.5 || Math.abs(y) >= 0.5) {
      animate(wrapper, [
        { transform: "translate(" + x + "px, " + y + "px)" },
        { transform: "translate(0, 0)" }
      ]);
    }
    if (!activeAnimations.length) { saveLayout(); return; }
    Promise.all(activeAnimations.map(function (animation) {
      return animation.finished.catch(function () {});
    })).then(function () {
      activeAnimations = [];
      saveLayout();
      if (pendingLayout) { pendingLayout = false; scheduleResize(); }
    });
  }

  function scheduleResize() {
    if (resizeFrame !== null) { window.cancelAnimationFrame(resizeFrame); }
    resizeFrame = window.requestAnimationFrame(function () {
      resizeFrame = null;
      handleResize();
    });
  }

  saveLayout(); // Loaded with defer, after the page has been parsed.
  window.addEventListener("resize", scheduleResize);
  ["load", "researchtabchange", "newstoggle"].forEach(function (event) {
    window.addEventListener(event, saveLayout);
  });
})();
