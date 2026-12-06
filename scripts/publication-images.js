/* Profile first; spare icons, research and papers warm in document order. */
(function () {
  "use strict";

  var dark = document.documentElement.getAttribute("data-theme") === "dark";
  var records = Array.prototype.map.call(
    document.querySelectorAll(".profile-icon-spare, .research-figure img, .publication-figure img[src]"),
    function (image) {
      return { image: image, figure: image.closest(".profile-links, .research-figure, .publication-figure"),
        panel: image.closest(".research-item"), icon: image.classList.contains("profile-icon-spare"),
        source: image.getAttribute(dark ? "data-light-src" : "data-dark-src") ||
          image.getAttribute("data-src") || image.getAttribute("src"),
        native: image.hasAttribute("src"), state: "pending", attempts: 0, urgent: false };
    }
  );
  var content = records.filter(function (record) { return !record.icon; });
  // Research tabs are interactive; warm them before decorative spares and papers.
  var queue = records.filter(function (record) { return record.panel; })
    .concat(records.filter(function (record) { return !record.panel; }));
  var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  var MAX_ACTIVE = 3;
  var ready = false;
  var scheduled = false;
  var active = 0;
  var scrollFrame = null;

  function visible(record) {
    if (record.panel && record.panel.hidden) { return false; }
    var rect = record.figure.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth;
  }

  function schedule() {
    if (!ready || scheduled || document.hidden) { return; }
    scheduled = true;
    function run() {
      scheduled = false;
      if (document.hidden || connection && connection.saveData) { return; }
      // A few background requests in parallel; explicit interactions bypass the queue.
      var next;
      while (active < MAX_ACTIVE && (next = queue.find(function (record) {
        return record.state === "pending";
      }))) {
        start(next, false);
      }
    }
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 1500 });
    } else {
      window.setTimeout(run, 150);
    }
  }

  function start(record, urgent) {
    var image = record.image;
    if (urgent) {
      record.urgent = true;
      image.fetchPriority = "high";
    }
    if (record.native) { image.decoding = visible(record) ? "sync" : "auto"; }
    // Cached native images keep their URL and can paint without a reveal step.
    if (record.native && image.complete && image.naturalWidth > 0) {
      if (record.state !== "loading") { record.state = "loaded"; }
      return;
    }
    if (record.state === "loading" || record.state === "loaded" || record.attempts >= 2) { return; }
    record.state = "loading";
    record.attempts += 1;
    active += 1;
    image.classList.remove("is-error");
    record.figure.classList.remove("image-error");
    image.removeAttribute("data-src");
    // Keep visible native images at the browser's default priority; only
    // background copies are explicitly demoted.
    if (record.urgent) { image.fetchPriority = "high"; }
    else if (!record.native || !visible(record)) { image.fetchPriority = "low"; }
    if (!record.native) { image.decoding = "async"; }

    function finish(success) {
      record.state = success ? "loaded" : "error";
      active -= 1;
      image.classList.toggle("is-error", !success);
      if (!record.icon) { record.figure.classList.toggle("image-error", !success); }
      if (!success && record.urgent && record.attempts < 2) {
        window.setTimeout(function () { start(record, true); }, 1000);
      }
      schedule();
    }
    function loaded() {
      image.removeEventListener("error", failed);
      // Predecode for instant tab switches, but do not hold up the next request.
      if (!record.native && typeof image.decode === "function") {
        image.decode().catch(function () {});
      }
      finish(true);
    }
    function failed() {
      image.removeEventListener("load", loaded);
      finish(false);
    }
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", failed, { once: true });
    // Attach listeners before promoting lazy loading; reset native src only on failure.
    if (record.native) { image.loading = "eager"; }
    if (!record.native || record.attempts > 1 || image.complete && !image.naturalWidth) {
      image.src = record.source;
    }
  }

  window.siteImages = {
    load: function (image, urgent) {
      var record = records.find(function (item) { return item.image === image; });
      if (!record) { return false; }
      if (urgent !== false) { start(record, true); }
      else { schedule(); }
      return true;
    }
  };

  // Visible native images participate in first paint without raising network priority.
  content.forEach(function (record) {
    if (record.native && visible(record)) {
      record.image.decoding = "sync";
      record.image.loading = "eager";
    }
  });

  function checkViewport() {
    if (scrollFrame !== null) { return; }
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = null;
      content.forEach(function (record) {
        if (visible(record)) { start(record, true); }
      });
    });
  }
  window.addEventListener("scroll", checkViewport, { passive: true });
  window.addEventListener("resize", checkViewport);

  function afterFirstScreen() {
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        ready = true;
        schedule();
      });
    });
  }
  // Deferred scripts already run after parsing. Waiting for window.load here
  // would make the queue wait for every below-the-fold publication image.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", afterFirstScreen, { once: true });
  } else {
    afterFirstScreen();
  }

  document.addEventListener("visibilitychange", schedule);
  if (connection && connection.addEventListener) { connection.addEventListener("change", schedule); }
  window.addEventListener("beforeprint", function () {
    records.forEach(function (record) { start(record, true); });
  });
})();
