/* Warm the four remaining research figures after the first screen loads. */
(function () {
  "use strict";
  function warmResearchImages() {
    document.querySelectorAll('.research-figure img[loading="lazy"]').forEach(function (image) {
      image.loading = "eager";
    });
  }
  if (document.readyState === "complete") { warmResearchImages(); }
  else { window.addEventListener("load", warmResearchImages, { once: true }); }
})();
