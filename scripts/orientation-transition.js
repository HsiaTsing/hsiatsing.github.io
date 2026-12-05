(function () {
  "use strict";

  var root = document.documentElement;
  var compactLayout = window.matchMedia("screen and (max-width: 720px)");
  var stackedLayout = window.matchMedia(
    "screen and (max-width: 560px) and (orientation: portrait)"
  );
  // Research panels and publication rows stack at this shared breakpoint.
  var contentLayout = window.matchMedia("screen and (max-width: 560px)");
  var narrowLayout = window.matchMedia("screen and (max-width: 480px)");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var activeAnimations = [];
  var wrapper = document.querySelector(".wrapper");
  var groupElements = null;
  var resizeFrame = null;
  var savedGroups = null;
  var savedWrapperRect = null;
  var pendingLayout = false;

  function setLayout() {
    root.classList.toggle("compact-layout", compactLayout.matches);
    root.classList.toggle("profile-stacked", stackedLayout.matches);
    root.classList.toggle("narrow-layout", narrowLayout.matches);
  }

  function layoutIsCurrent() {
    return root.classList.contains("compact-layout") === compactLayout.matches &&
      root.classList.contains("profile-stacked") === stackedLayout.matches &&
      root.classList.contains("narrow-layout") === narrowLayout.matches;
  }

  // CSS handles the first responsive paint; initialize animation bookkeeping after parsing.
  setLayout();

  function localRect(element, containerRect) {
    var rect = element.getBoundingClientRect();
    return {
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width
    };
  }

  function captureGroup(container, elements) {
    var containerRect = container.getBoundingClientRect();
    return {
      container: container,
      elements: elements,
      rects: elements.map(function (element) {
        return localRect(element, containerRect);
      })
    };
  }

  // The page's structure is static; only panel visibility and rectangles change.
  function cacheGroupElements() {
    var groups = [];
    var profile = document.querySelector(".profile-section");
    var research = document.querySelector(".research-section");

    function addGroup(container, elements, researchPanel) {
      if (container) {
        groups.push({ container: container, elements: elements.filter(Boolean), researchPanel: researchPanel });
      }
    }

    if (wrapper) {
      addGroup(wrapper, Array.prototype.slice.call(wrapper.children));
    }

    if (profile) {
      addGroup(profile, [
        profile.querySelector(".profile-portrait"),
        profile.querySelector(".profile-links"),
        profile.querySelector(".subwrapper"),
        profile.querySelector(".profile-recruiting")
      ]);
    }

    if (research) {
      addGroup(research, Array.prototype.slice.call(research.children));
    }

    Array.prototype.forEach.call(
      document.querySelectorAll(".research-item"),
      function (item) {
        addGroup(item, [
          item.querySelector(".research-figure"),
          item.querySelector(".research-copy")
        ], true);
      }
    );

    var publicationList = document.querySelector(".publication-list");
    if (publicationList) {
      var publications = Array.prototype.slice.call(
        publicationList.querySelectorAll(".publication-item")
      );
      // Animate row offsets as the preceding papers change height, then move
      // each figure and copy relative to its own row without double-counting.
      addGroup(publicationList, publications);
      publications.forEach(function (item) {
        addGroup(item, [
          item.querySelector(".publication-figure"),
          item.querySelector(".publication-copy")
        ]);
      });
    }

    return groups;
  }

  function collectGroups() {
    if (!groupElements) {
      groupElements = cacheGroupElements();
    }
    return groupElements.filter(function (group) {
      return !group.researchPanel || !group.container.hidden;
    }).map(function (group) {
      return captureGroup(group.container, group.elements);
    });
  }

  function saveLayoutSnapshot() {
    if (reduceMotion.matches || !wrapper || !wrapper.animate) {
      savedGroups = null;
      savedWrapperRect = null;
      return;
    }
    if (activeAnimations.length) {
      return;
    }
    savedWrapperRect = wrapper.getBoundingClientRect();
    savedGroups = collectGroups();
  }

  function animateGroup(group, duration) {
    var newContainerRect = group.container.getBoundingClientRect();

    group.elements.forEach(function (element, index) {
      var first = group.rects[index];
      var last = localRect(element, newContainerRect);
      var offsetX = first.left - last.left;
      var offsetY = first.top - last.top;
      var scale = 1;

      // The links remain text-aligned to the center while their parent changes
      // width, so track their visual center rather than their left edge.
      if (element.classList.contains("profile-links")) {
        offsetX = (first.left + first.width / 2) -
          (last.left + last.width / 2);
      }

      if (
        (element.classList.contains("research-figure") ||
          element.classList.contains("publication-figure")) && last.width > 0
      ) {
        scale = first.width / last.width;
      }

      if (
        Math.abs(offsetX) < 0.5 &&
        Math.abs(offsetY) < 0.5 &&
        Math.abs(scale - 1) < 0.005
      ) {
        return;
      }

      activeAnimations.push(
        element.animate(
          [
            {
              opacity: 0.9,
              transform: "translate(" + offsetX + "px, " + offsetY + "px) scale(" + scale + ")",
              transformOrigin: "top left"
            },
            {
              opacity: 1,
              transform: "translate(0, 0) scale(1)",
              transformOrigin: "top left"
            }
          ],
          {
            duration: duration,
            easing: "cubic-bezier(.22, .68, .3, 1)"
          }
        )
      );
    });
  }

  function animateWrapper(wrapper, firstRect, lastRect, duration) {
    var offsetX = firstRect.left - lastRect.left;
    var offsetY = firstRect.top - lastRect.top;

    if (Math.abs(offsetX) < 0.5 && Math.abs(offsetY) < 0.5) {
      return;
    }

    activeAnimations.push(
      wrapper.animate(
        [
          { transform: "translate(" + offsetX + "px, " + offsetY + "px)" },
          { transform: "translate(0, 0)" }
        ],
        {
          duration: duration,
          easing: "cubic-bezier(.22, .68, .3, 1)"
        }
      )
    );
  }

  function handleLayoutChange() {
    if (activeAnimations.length) {
      pendingLayout = true;
      return;
    }

    if (reduceMotion.matches || !wrapper || !wrapper.animate) {
      setLayout();
      savedGroups = null;
      savedWrapperRect = null;
      return;
    }

    var wrapperRect = savedWrapperRect || wrapper.getBoundingClientRect();
    var groups = savedGroups || collectGroups();
    var duration = 420;

    if (!layoutIsCurrent()) {
      setLayout();
    }
    var newWrapperRect = wrapper.getBoundingClientRect();
    groups.forEach(function (group) {
      animateGroup(group, duration);
    });
    animateWrapper(wrapper, wrapperRect, newWrapperRect, duration);

    if (!activeAnimations.length) {
      saveLayoutSnapshot();
      return;
    }

    Promise.all(activeAnimations.map(function (animation) {
      return animation.finished.catch(function () {});
    })).then(function () {
      activeAnimations = [];
      saveLayoutSnapshot();

      if (pendingLayout || !layoutIsCurrent()) {
        pendingLayout = false;
        window.requestAnimationFrame(handleLayoutChange);
      }
    });
  }

  function scheduleLayoutChange() {
    if (resizeFrame !== null) {
      window.cancelAnimationFrame(resizeFrame);
    }
    resizeFrame = window.requestAnimationFrame(function () {
      resizeFrame = null;
      handleLayoutChange();
    });
  }

  [compactLayout, stackedLayout, contentLayout, narrowLayout].forEach(function (mediaQuery) {
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener("change", scheduleLayoutChange);
    } else {
      mediaQuery.addListener(scheduleLayoutChange);
    }
  });

  window.addEventListener("resize", scheduleLayoutChange);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", saveLayoutSnapshot);
  } else {
    saveLayoutSnapshot();
  }

  window.addEventListener("load", saveLayoutSnapshot);
  window.addEventListener("researchtabchange", saveLayoutSnapshot);
  window.addEventListener("newstoggle", saveLayoutSnapshot);
})();
