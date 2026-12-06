/* Load publication figures only when they approach the viewport. */
(function () {
  "use strict";

  var images = Array.prototype.slice.call(
    document.querySelectorAll(".publication-figure img[data-src]")
  );

  if (!images.length) {
    return;
  }

  function loadImage(image) {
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
    image.decoding = "async";
    image.src = source;
    if (typeof image.decode === "function") {
      image.decode().catch(function () {
        // The image still paints without an explicit decode.
      });
    }
  }

  function loadAllImages() {
    images.forEach(loadImage);
  }

  if (typeof window.IntersectionObserver === "function") {
    var observer = new window.IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) {
            return;
          }
          loadImage(entry.target);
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

  window.addEventListener("beforeprint", loadAllImages);
})();
