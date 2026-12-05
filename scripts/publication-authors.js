(function () {
  "use strict";

  var list = document.querySelector(".publication-list");
  if (!list) {
    return;
  }
  var entries = Array.prototype.map.call(list.querySelectorAll(".publication-authors[title]"), function (element) {
    return {
      element: element,
      authors: element.title.split(",").map(function (label) {
        label = label.trim();
        return { name: label.replace(/\*$/, ""), corresponding: /\*$/.test(label) };
      })
    };
  });

  function isRequired(author, index, count) {
    return index < 2 || index >= count - 2 || author.corresponding || author.name === "Qing Xia";
  }

  function render(entry, omitted, target) {
    var fragment = document.createDocumentFragment();
    var previousIndex = -1;
    entry.authors.forEach(function (author, index) {
      if (omitted[index]) {
        return;
      }
      if (previousIndex >= 0) {
        fragment.appendChild(document.createTextNode(index > previousIndex + 1 ? ", …, " : ", "));
      }
      var span = document.createElement("span");
      span.className = "publication-author";
      var name = document.createElement(author.name === "Qing Xia" ? "strong" : "span");
      name.textContent = author.name;
      span.appendChild(name);
      if (author.corresponding) {
        var marker = document.createElement("sup");
        marker.className = "corresponding-author";
        marker.title = "Corresponding author";
        marker.setAttribute("aria-label", "corresponding author");
        marker.textContent = "*";
        span.appendChild(marker);
      }
      fragment.appendChild(span);
      previousIndex = index;
    });
    target = target || entry.element;
    target.textContent = "";
    target.appendChild(fragment);
  }

  function fitAuthors() {
    // Remove one optional name at a time, starting at the middle of the byline.
    entries.forEach(function (entry) {
      var availableWidth = entry.element.clientWidth;
      var omitted = {};
      var center = (entry.authors.length - 1) / 2;
      var optional = entry.authors.map(function (author, index) {
        return index;
      }).filter(function (index) {
        return !isRequired(entry.authors[index], index, entry.authors.length);
      }).sort(function (a, b) {
        return Math.abs(a - center) - Math.abs(b - center) || a - b;
      });
      var probe = entry.element.cloneNode(false);
      probe.style.cssText = "position:absolute;left:-10000px;visibility:hidden;white-space:nowrap;width:max-content;max-width:none;";
      document.body.appendChild(probe);
      render(entry, omitted, probe);
      var removed = [];
      var next = 0;
      while (probe.getBoundingClientRect().width > availableWidth && next < optional.length) {
        var index = optional[next++];
        omitted[index] = true;
        removed.push(index);
        render(entry, omitted, probe);
      }
      // Use any remaining room for a shorter name, favoring names nearer the ends.
      removed.reverse().forEach(function (index) {
        delete omitted[index];
        render(entry, omitted, probe);
        if (probe.getBoundingClientRect().width > availableWidth) {
          omitted[index] = true;
        }
      });
      probe.remove();
      render(entry, omitted);
    });
    window.dispatchEvent(new Event("publicationauthorschange"));
  }

  fitAuthors();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fitAuthors);
  }
  var lastWidth = list.clientWidth;
  function onResize() {
    if (list.clientWidth !== lastWidth) {
      lastWidth = list.clientWidth;
      fitAuthors();
    }
  }
  if (window.ResizeObserver) {
    new ResizeObserver(onResize).observe(list);
  } else {
    window.addEventListener("resize", onResize);
  }
}());
