/* Load publication figures on demand, warming the rest on fast connections. */
(function () {
  "use strict";

  var images = Array.prototype.slice.call(
    document.querySelectorAll(".publication-figure img[data-src]")
  );

  if (!images.length) {
    return;
  }

  function loadImage(image, priority) {
    var source = image.getAttribute("data-src");
    if (!source) {
      return;
    }
    image.removeAttribute("data-src");
    // Keep the figure hidden until it can paint, avoiding a broken icon flash.
    image.classList.add("is-loading");
    function reveal() {
      image.classList.remove("is-loading");
      image.classList.add("is-loaded");
    }
    image.addEventListener("load", reveal, { once: true });
    image.addEventListener("error", reveal, { once: true });
    if (priority) {
      image.fetchPriority = priority;
    }
    image.decoding = "async";
    image.src = source;
    if (typeof image.decode === "function") {
      image.decode().catch(function () {
        // The image still paints without an explicit decode.
      });
    }
  }

  function loadAllImages() {
    images.forEach(function (image) {
      loadImage(image);
    });
  }

  function schedule(callback) {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(callback, { timeout: 2000 });
    } else {
      window.setTimeout(callback, 300);
    }
  }

  // Load whatever the visitor is about to see, a little before it scrolls in.
  if (typeof window.IntersectionObserver === "function") {
    var observer = new window.IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) {
            return;
          }
          loadImage(entry.target, "high");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "400px 0px" }
    );

    images.forEach(function (image) {
      observer.observe(image);
    });
  } else {
    loadAllImages();
  }

  // On a fast connection, warm the remaining figures in small batches once the
  // first screen has finished, so scrolling shows no loading. On a slow one,
  // leave them to load on demand rather than competing with what is on screen.
  function isFastConnection() {
    var connection =
      navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (connection) {
      if (connection.saveData) {
        return false;
      }
      if (connection.effectiveType && connection.effectiveType !== "4g") {
        return false;
      }
    }
    // Measured throughput is the reliable signal: the connection API's downlink
    // estimate is conservative and often reads low even on a fast link.
    var measured = measureThroughput();
    if (measured !== null) {
      return measured >= 2;
    }
    if (connection && typeof connection.downlink === "number" && connection.downlink > 0) {
      return connection.downlink >= 2;
    }
    return true;
  }

  // Megabits per second actually achieved while the first screen was loading.
  function measureThroughput() {
    if (typeof performance === "undefined" || !performance.getEntriesByType) {
      return null;
    }
    var entries = performance.getEntriesByType("resource");
    var bytes = 0;
    var start = Infinity;
    var end = 0;
    entries.forEach(function (entry) {
      if (!entry.transferSize || entry.responseEnd > performance.now()) {
        return;
      }
      bytes += entry.transferSize;
      if (entry.startTime < start) {
        start = entry.startTime;
      }
      if (entry.responseEnd > end) {
        end = entry.responseEnd;
      }
    });
    if (!bytes || end <= start) {
      return null;
    }
    return (bytes * 8) / (end - start) / 1000;
  }

  function warmRemainingImages() {
    var pending = images.filter(function (image) {
      return image.hasAttribute("data-src");
    });
    var index = 0;

    function warmBatch() {
      var batch = pending.slice(index, index + 3);
      if (!batch.length) {
        return;
      }
      index += batch.length;
      batch.forEach(function (image) {
        loadImage(image, "low");
      });
      schedule(warmBatch);
    }

    schedule(warmBatch);
  }

  // Measured only once the first screen has finished, so the throughput
  // reflects the resources that actually competed for the connection.
  function maybeWarmImages() {
    if (isFastConnection()) {
      warmRemainingImages();
    }
  }

  if (document.readyState === "complete") {
    maybeWarmImages();
  } else {
    window.addEventListener("load", maybeWarmImages);
  }

  window.addEventListener("beforeprint", loadAllImages);
})();
