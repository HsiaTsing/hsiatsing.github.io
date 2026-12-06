/* Research first, then papers; profile icons load natively on first paint. */
(function () {
  "use strict";

  // All figures carry a real src; the queue only promotes priority and warms
  // below-the-fold copies. Kept URL lets a failed load be retried.
  var records = Array.prototype.map.call(
    document.querySelectorAll(".research-figure img, .publication-figure img[src]"),
    function (image) {
      return { image: image, figure: image.closest(".research-figure, .publication-figure"),
        panel: image.closest(".research-item"), source: image.getAttribute("src"),
        state: "pending", attempts: 0, urgent: false };
    }
  );
  // The first research figure is the lead image; it always warms first and
  // keeps high priority even when it sits below the fold.
  var lead = records.find(function (record) { return record.panel; });
  if (lead) { lead.lead = true; }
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

  function runQueue() {
    if (document.hidden || connection && connection.saveData) { return; }
    // A few background requests in parallel; explicit interactions bypass the queue.
    var next;
    while (active < MAX_ACTIVE && (next = queue.find(function (record) {
      return record.state === "pending";
    }))) {
      start(next, false);
    }
  }

  function schedule() {
    if (!ready || scheduled || document.hidden) { return; }
    scheduled = true;
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(function () { scheduled = false; runQueue(); }, { timeout: 1500 });
    } else {
      window.setTimeout(function () { scheduled = false; runQueue(); }, 150);
    }
  }

  // Warm the lead research figure right after first paint. Native lazy
  // publication images begin as soon as the reader reaches them, so the
  // transparent (non-progressive) lead must start first to paint in time.
  function warmLead() {
    if (document.hidden || connection && connection.saveData) { return; }
    if (lead && lead.state === "pending") { start(lead, false); }
  }

  function start(record, urgent) {
    var image = record.image;
    if (urgent) {
      record.urgent = true;
      image.fetchPriority = "high";
    }
    image.decoding = visible(record) ? "sync" : "auto";
    // Cached images keep their URL and can paint without a reveal step.
    if (image.complete && image.naturalWidth > 0) {
      if (record.state !== "loading") { record.state = "loaded"; }
      return;
    }
    if (record.state === "loading" || record.state === "loaded" || record.attempts >= 2) { return; }
    record.state = "loading";
    record.attempts += 1;
    active += 1;
    image.classList.remove("is-error");
    record.figure.classList.remove("image-error");
    // The lead figure stays high even below the fold; other background copies
    // are demoted, visible images keep the browser's default priority.
    if (record.urgent || record.lead) { image.fetchPriority = "high"; }
    else if (!visible(record)) { image.fetchPriority = "low"; }

    function finish(success) {
      record.state = success ? "loaded" : "error";
      active -= 1;
      image.classList.toggle("is-error", !success);
      record.figure.classList.toggle("image-error", !success);
      if (!success && record.urgent && record.attempts < 2) {
        window.setTimeout(function () { start(record, true); }, 1000);
      }
      schedule();
    }
    function loaded() {
      image.removeEventListener("error", failed);
      finish(true);
    }
    function failed() {
      image.removeEventListener("load", loaded);
      finish(false);
    }
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", failed, { once: true });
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
  records.forEach(function (record) {
    if (visible(record)) {
      record.image.decoding = "sync";
      record.image.loading = "eager";
    }
  });

  function checkViewport() {
    if (scrollFrame !== null) { return; }
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = null;
      records.forEach(function (record) {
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
        warmLead();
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
