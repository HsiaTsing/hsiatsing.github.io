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

  toggle.addEventListener("click", function () {
    var expanded = content.hidden;
    if (!expanded && content.contains(document.activeElement)) {
      toggle.focus({ preventScroll: true });
    }
    content.hidden = !expanded;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", expanded ? "Hide older news items" :
      "Show " + olderCount + " older news items");
    toggle.title = expanded ? "Hide older news" : "Show older news";
  });
}());
