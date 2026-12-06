/* First-screen images first; one bounded warmup queue for both sections. */
(function () {
  "use strict";

  var records = Array.prototype.map.call(
    document.querySelectorAll(".research-figure img[data-src], .publication-figure img[src]"),
    function (image) {
      return { image: image, figure: image.closest(".research-figure, .publication-figure"),
        source: image.getAttribute("data-src") || image.getAttribute("src"),
        native: image.hasAttribute("src"), state: "pending",
        attempts: 0, near: false, urgent: false };
    }
  );
  var publications = records.filter(function (record) {
    return !!record.image.closest(".publication-figure");
  });
  var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  var ready = false;
  var scheduled = false;
  var active = 0;
  var slowTransfer = false;
  var scrollFrame = null;

  function backgroundLimit() {
    if (connection && (connection.saveData ||
      (connection.effectiveType && connection.effectiveType !== "4g"))) {
      return 0;
    }
    if (slowTransfer) { return 0; }
    // Unknown networks get one speculative request at a time.
    return connection && connection.downlink >= 2 ? 2 : 1;
  }

  function visible(record) {
    var rect = record.figure.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth;
  }

  function schedule() {
    if (!ready || scheduled || document.hidden) { return; }
    scheduled = true;
    function run() {
      scheduled = false;
      pump();
    }
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(run, { timeout: 1500 });
    } else {
      window.setTimeout(run, 150);
    }
  }

  function pump() {
    if (document.hidden || records.some(function (record) {
      return record.state === "loading" && record.urgent;
    })) { return; }
    // Nearby papers first, then hidden tabs, then distant papers (DOM order).
    var limit = backgroundLimit();
    var pending = records.filter(function (record) {
      return record.state === "pending" && (record.near || limit > 0);
    });
    pending.sort(function (a, b) { return Number(b.near) - Number(a.near); });
    // On slow networks only anticipate the nearby content, one request at a time.
    limit = Math.max(limit, pending.some(function (record) { return record.near; }) ? 1 : 0);
    while (active < limit && pending.length) {
      start(pending.shift(), false);
    }
  }

  function start(record, urgent) {
    var image = record.image;
    // Promote warm requests even though data-src has already been removed.
    if (urgent) {
      record.urgent = true;
      image.fetchPriority = "high";
    }
    // A native image may already have painted from cache before this script ran.
    // Never hide it, reset its URL, or wait for a load event that already fired.
    if (record.native && image.complete && image.naturalWidth > 0) {
      if (record.state !== "loading") { record.state = "loaded"; }
      return;
    }
    if (record.state === "loading" || record.state === "loaded" || record.attempts >= 2) {
      return;
    }
    record.state = "loading";
    record.attempts += 1;
    active += 1;
    var started = Date.now();
    var figure = record.figure;
    image.classList.remove("is-error");
    figure.classList.remove("image-error");
    image.classList.add("is-loading");
    image.removeAttribute("data-src");
    image.fetchPriority = record.urgent ? "high" : (record.near ? "auto" : "low");
    image.decoding = "async";

    function finish(success) {
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", failed);
      record.state = success ? "loaded" : "error";
      active -= 1;
      image.classList.remove("is-loading");
      image.classList.add(success ? "is-loaded" : "is-error");
      figure.classList.toggle("image-error", !success);
      if (!record.urgent && Date.now() - started > 2500) {
        // Actual slow transfers stop speculation even without a connection API.
        slowTransfer = true;
      }
      if (!success && record.urgent && record.attempts < 2) {
        window.setTimeout(function () { start(record, true); }, 1000);
      }
      schedule();
    }
    function loaded() {
      image.removeEventListener("error", failed);
      if (record.native) {
        finish(true);
        return;
      }
      // Decode before revealing, including hidden tabs warmed in the background.
      if (typeof image.decode === "function") {
        image.decode().catch(function () {}).then(function () { finish(true); });
      } else {
        finish(true);
      }
    }
    function failed() { finish(false); }
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", failed, { once: true });
    if (record.native) {
      // Promote native lazy loading without assigning src again. Listeners are
      // attached first so immediate cache hits also release their queue slot.
      image.loading = "eager";
      if (record.attempts > 1 || image.complete && !image.naturalWidth) {
        image.src = record.source;
      }
    } else {
      image.src = record.source;
    }
  }

  window.siteImages = {
    load: function (image) {
      var record = records.find(function (item) { return item.image === image; });
      if (record) { start(record, true); }
    }
  };

  // The first viewport never waits for idle time or window.load.
  publications.forEach(function (record) {
    if (visible(record)) { start(record, true); }
  });
  if (typeof window.IntersectionObserver === "function") {
    var nearObserver = new window.IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var record = publications.find(function (item) { return item.image === entry.target; });
        record.near = entry.isIntersecting;
        if (entry.isIntersecting && visible(record)) {
          start(record, true);
        }
      });
      schedule();
    }, { rootMargin: backgroundLimit() ? "800px 0px" : "200px 0px" });
    publications.forEach(function (record) { nearObserver.observe(record.image); });
  }
  // Also promote images crossing the real viewport while already inside the
  // observer's preload margin, including scrolling before window.load.
  function checkViewport() {
    if (scrollFrame !== null) { return; }
    scrollFrame = window.requestAnimationFrame(function () {
      scrollFrame = null;
      publications.forEach(function (record) {
        if (visible(record)) { start(record, true); }
      });
    });
  }
  window.addEventListener("scroll", checkViewport, { passive: true });
  window.addEventListener("resize", checkViewport);

  function afterFirstScreen() {
    // Give the completed first screen a paint before starting speculation.
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        ready = true;
        publications.forEach(function (record) {
          if (visible(record)) { start(record, true); }
        });
        schedule();
      });
    });
  }
  if (document.readyState === "complete") {
    afterFirstScreen();
  } else {
    window.addEventListener("load", afterFirstScreen, { once: true });
  }
  document.addEventListener("visibilitychange", schedule);
  if (connection && connection.addEventListener) {
    connection.addEventListener("change", function () {
      slowTransfer = false;
      schedule();
    });
  }
  window.addEventListener("beforeprint", function () {
    records.forEach(function (record) { start(record, true); });
  });
})();
