/* Research first, then papers; profile icons load natively on first paint. */
(function () {
  "use strict";

  // DOM order already puts research before papers; keep src only for retries.
  var records = Array.from(
    document.querySelectorAll(".research-figure img, .publication-figure img"),
    function (image) {
      return { image: image, figure: image.closest(".research-figure, .publication-figure"),
        panel: image.closest(".research-item"), source: image.getAttribute("src"),
        state: "pending", attempts: 0, urgent: false };
    }
  );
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

  function runQueue() {
    if (document.hidden || connection && (connection.saveData ||
        /^(slow-2g|2g|3g)$/.test(connection.effectiveType))) { return; }
    var next;
    while (active < MAX_ACTIVE && (next = records.find(function (record) {
      return record.state === "pending";
    }))) {
      start(next, false);
    }
  }

  function schedule() {
    if (!ready || scheduled || document.hidden) { return; }
    scheduled = true;
    function run() { scheduled = false; runQueue(); }
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 300 });
    } else {
      window.setTimeout(run, 150);
    }
  }

  function start(record, urgent) {
    var image = record.image;
    var inView = visible(record);
    if (urgent) {
      record.urgent = true;
      image.fetchPriority = "high";
    }
    if (inView) { image.decoding = "sync"; }
    // Cached images keep their URL and can paint without a reveal step.
    if (image.complete && image.naturalWidth > 0) {
      if (record.state !== "loading") { record.state = "loaded"; }
      return;
    }
    if (record.state === "loading" || record.state === "loaded" || record.attempts >= 2) { return; }
    record.state = "loading";
    record.attempts += 1;
    active += 1;
    record.figure.classList.remove("image-error");
    // Preserve high priority from HTML and explicit interactions.
    if (image.fetchPriority !== "high" && !inView) { image.fetchPriority = "low"; }

    function finish(event) {
      image.removeEventListener("load", finish);
      image.removeEventListener("error", finish);
      var success = event.type === "load";
      record.state = success ? "loaded" : "error";
      active -= 1;
      record.figure.classList.toggle("image-error", !success);
      if (!success && record.urgent && record.attempts < 2) {
        window.setTimeout(function () { start(record, true); }, 1000);
      }
      schedule();
    }
    image.addEventListener("load", finish);
    image.addEventListener("error", finish);
    // Attach listeners before promoting lazy loading; reset native src only on retry.
    image.loading = "eager";
    if (record.attempts > 1 || image.complete && !image.naturalWidth) {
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
  var firstScreen = Array.from(document.querySelectorAll(".profile-portrait, .profile-link-icon"));
  records.forEach(function (record) {
    if (visible(record)) {
      record.image.decoding = "sync";
      record.image.loading = "eager";
    }
    if (record.image.loading !== "lazy") { firstScreen.push(record.image); }
  });

  function loadVisible() {
    records.forEach(function (record) {
      if (visible(record)) { start(record, true); }
    });
  }
  function checkViewport() {
    if (scrollFrame !== null) { return; }
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = null;
      loadVisible();
    });
  }
  window.addEventListener("scroll", checkViewport, { passive: true });
  window.addEventListener("resize", checkViewport);
  // Reload/back-forward scroll restoration can happen after initialization.
  window.addEventListener("pageshow", loadVisible);
  window.addEventListener("pagehide", function () {
    try {
      window.sessionStorage.setItem("qing-xia-visible-papers", JSON.stringify(
        records.filter(function (record) { return !record.panel && visible(record); })
          .map(function (record) { return record.source; })
      ));
    } catch (error) {}
  });

  function waitForImage(image) {
    return new Promise(function (resolve) {
      if (image.complete) { resolve(); return; }
      function finish() {
        image.removeEventListener("load", finish);
        image.removeEventListener("error", finish);
        resolve();
      }
      image.addEventListener("load", finish);
      image.addEventListener("error", finish);
    });
  }
  // Wait for profile images, the eager lead, and visible figures, not window.load
  // (which can include native lazy images). Errors also release the queue.
  Promise.all(firstScreen.map(waitForImage)).then(function () {
    ready = true;
    schedule();
  });

  document.addEventListener("visibilitychange", schedule);
  if (connection && connection.addEventListener) { connection.addEventListener("change", schedule); }
  window.addEventListener("beforeprint", function () {
    records.forEach(function (record) { start(record, true); });
  });
})();
