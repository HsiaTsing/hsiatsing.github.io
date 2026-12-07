/* Deferred: CSS already reserves the fold and the toggle until this runs. */
(function () {
  "use strict";
  var visibleNewsCount = 9;
  var newsList = document.querySelector(".news-list");
  var root = document.documentElement;
  var newsItems = newsList ? Array.from(newsList.children).filter(function (item) {
    return item.classList.contains("news-item");
  }) : [];
  var lastVisibleItem = newsItems[visibleNewsCount - 1];
  var toggle = lastVisibleItem && lastVisibleItem.querySelector(".news-toggle");

  if (!toggle || newsItems.length <= visibleNewsCount) {
    root.classList.remove("news-loading");
    return;
  }

  var olderCount = newsItems.length - visibleNewsCount;
  var content = document.createElement("div");
  content.id = "older-news";
  content.hidden = true;
  newsItems.slice(visibleNewsCount).forEach(function (item) {
    content.appendChild(item);
  });
  newsList.appendChild(content);
  lastVisibleItem.classList.add("news-item-toggle");
  toggle.setAttribute("aria-controls", "older-news");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Show " + olderCount + " older news items");
  toggle.title = "Show older news";
  root.classList.remove("news-loading");

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var foldTimer = 0;
  var foldEnd = null;

  function stopFold() {
    window.clearTimeout(foldTimer);
    if (foldEnd) {
      content.removeEventListener("transitionend", foldEnd);
      foldEnd = null;
    }
  }

  /* The fold is a display toggle, which cannot be transitioned, so it runs as
     a measured 0 -> height animation. The pixel height is dropped once it
     lands, letting the list keep reflowing with the viewport. */
  function fold(expand) {
    stopFold();
    content.hidden = false;
    var full = content.scrollHeight;
    var settle = function () {
      stopFold();
      content.removeAttribute("style");
      content.hidden = !expand;
    };

    if (reduceMotion.matches) {
      settle();
      return;
    }

    content.style.overflow = "hidden";
    content.style.transition = "height 320ms cubic-bezier(.4, 0, .2, 1)";
    content.style.height = (expand ? 0 : full) + "px";
    content.getBoundingClientRect(); // flush the start value before the change
    content.style.height = (expand ? full : 0) + "px";

    foldEnd = function (event) {
      if (event.target === content && event.propertyName === "height") { settle(); }
    };
    content.addEventListener("transitionend", foldEnd);
    // transitionend never fires when the two heights already match.
    foldTimer = window.setTimeout(settle, 400);
  }

  toggle.addEventListener("click", function () {
    var expand = content.hidden;
    if (!expand && content.contains(document.activeElement)) {
      toggle.focus({ preventScroll: true });
    }
    fold(expand);
    toggle.setAttribute("aria-expanded", String(expand));
    toggle.setAttribute("aria-label", expand ? "Hide older news items" :
      "Show " + olderCount + " older news items");
    toggle.title = expand ? "Hide older news" : "Show older news";
  });
}());
