(function () {
  "use strict";

  var section = document.querySelector(".research-section");
  var tabList = section && section.querySelector(".research-tabs");
  if (!tabList) {
    return;
  }

  var tabs = Array.prototype.slice.call(tabList.querySelectorAll('[role="tab"]'));
  var panels = tabs.map(function (tab) {
    return document.getElementById(tab.getAttribute("aria-controls"));
  });
  var textMeasure = document.createElement("canvas").getContext("2d");
  var labelFrame = null;
  var labelLayouts = [];
  var labelMeasurements = Object.create(null);
  var previousLayoutKey = null;

  function measureLabel(text, fontSize, fontFamily, bold) {
    var font = (bold === false ? "normal " : "bold ") +
      fontSize + "px " + fontFamily;
    var key = JSON.stringify([text, font]);
    if (labelMeasurements[key]) {
      return labelMeasurements[key];
    }
    textMeasure.font = font;
    var fullWidth = textMeasure.measureText(text).width;
    var best = { lines: [text], width: fullWidth };
    var words = text.split(/\s+/);

    for (var index = 1; index < words.length; index += 1) {
      var first = words.slice(0, index).join(" ");
      var second = words.slice(index).join(" ");
      var width = Math.max(
        textMeasure.measureText(first).width,
        textMeasure.measureText(second).width
      );
      if (width < best.width) {
        best = { lines: [first, second], width: width };
      }
    }

    var measured = { fullWidth: fullWidth, split: best };
    labelMeasurements[key] = measured;
    return measured;
  }

  function fitTabLabels() {
    if (!textMeasure || !tabList.clientWidth) {
      return;
    }

    var fontSize = 16;
    var availableWidth = tabList.clientWidth;
    var styles = tabs.map(function (tab) {
      var style = window.getComputedStyle(tab);
      return {
        family: style.fontFamily,
        padding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
        selected: tab.getAttribute("aria-selected")
      };
    });
    var layoutKey = JSON.stringify([availableWidth, styles]);
    if (layoutKey === previousLayoutKey) {
      return;
    }
    previousLayoutKey = layoutKey;
    var paddingTotal = 0;
    var textTotal = 0;
    var fullTotal = 0;
    var selectedExtra = 0;
    var measurements = tabs.map(function (tab, index) {
      var style = styles[index];
      var padding = style.padding;
      var text = tab.getAttribute("data-label");
      var measured = measureLabel(text, fontSize, style.family);
      var normalWidth = measureLabel(text, fontSize, style.family, false).fullWidth;
      paddingTotal += padding;
      textTotal += measured.split.width;
      fullTotal += normalWidth + padding + 1;
      selectedExtra = Math.max(selectedExtra, measured.fullWidth - normalWidth);
      return { text: text, family: style.family, padding: padding, measured: measured };
    });
    // Leave a little breathing room before wrapping, independently of panel layout.
    var singleLineReserve = 24;
    var singleLine = fullTotal + selectedExtra + singleLineReserve <= availableWidth;

    // Keep the normal size while two lines fit; only then reduce the shared size.
    if (textTotal + paddingTotal + tabs.length > availableWidth) {
      fontSize = Math.max(1, Math.floor(
        16 * (availableWidth - paddingTotal - tabs.length) / textTotal * 10
      ) / 10);
    }

    var widths = measurements.map(function (item, index) {
      item.measured = measureLabel(item.text, fontSize, item.family);
      var normalWidth = measureLabel(item.text, fontSize, item.family, false).fullWidth;
      var fullWidth = tabs[index].getAttribute("aria-selected") === "true" ?
        item.measured.fullWidth : normalWidth;
      return (singleLine ? fullWidth : item.measured.split.width) + item.padding + 1;
    });
    var requiredWidth = widths.reduce(function (sum, width) { return sum + width; }, 0);
    var extra = Math.max(0, (availableWidth - requiredWidth) / tabs.length);
    var columns = widths.map(function (width) {
      return (width + extra) + "px";
    }).join(" ");
    if (tabList.style.gridTemplateColumns !== columns) {
      tabList.style.gridTemplateColumns = columns;
    }

    tabs.forEach(function (tab, index) {
      var item = measurements[index];
      var lines = singleLine ? [item.text] : item.measured.split.lines;
      var layout = fontSize + ":" + lines.join("\n");
      if (labelLayouts[index] === layout) {
        return;
      }
      labelLayouts[index] = layout;
      var label = tab.querySelector(".research-tab-label");
      tab.style.fontSize = fontSize + "px";
      label.textContent = "";
      lines.forEach(function (line, lineIndex) {
        var span = document.createElement("span");
        span.className = "research-tab-line";
        span.textContent = line + (lineIndex < lines.length - 1 ? " " : "");
        label.appendChild(span);
      });
    });
  }

  function scheduleLabelLayout() {
    if (labelFrame !== null) {
      window.cancelAnimationFrame(labelFrame);
    }
    labelFrame = window.requestAnimationFrame(function () {
      labelFrame = null;
      fitTabLabels();
    });
  }

  function loadPanelImages(panel, priority) {
    Array.prototype.forEach.call(panel.querySelectorAll(".research-figure img"), function (image) {
      if (priority) {
        image.fetchPriority = priority;
      }
      var source = image.getAttribute("data-src");
      if (!source) {
        return;
      }
      image.decoding = "async";
      image.src = source;
      image.removeAttribute("data-src");
      // Decode hidden images too, so the next tab can paint immediately.
      if (typeof image.decode === "function") {
        image.decode().catch(function () {
          // Keep tab switching available if an image cannot be decoded.
        });
      }
    });
  }

  function warmRemainingImages() {
    panels.forEach(function (panel) {
      if (panel.querySelector("img[data-src]")) {
        loadPanelImages(panel, "low");
      }
    });
  }

  function scheduleImageWarmup() {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(warmRemainingImages, { timeout: 1200 });
    } else {
      window.setTimeout(warmRemainingImages, 200);
    }
  }

  function selectTab(index, moveFocus) {
    loadPanelImages(panels[index], "high");
    tabs.forEach(function (tab, tabIndex) {
      var selected = tabIndex === index;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[tabIndex].hidden = !selected;
      panels[tabIndex].inert = !selected;
    });

    fitTabLabels();

    if (moveFocus) {
      tabs[index].focus({ preventScroll: true });
    }

    // Refresh the existing orientation animation's cached layout after switching.
    if (moveFocus) {
      window.dispatchEvent(new Event("researchtabchange"));
    }
  }

  tabs.forEach(function (tab, index) {
    var label = document.createElement("span");
    label.className = "research-tab-label";
    label.textContent = tab.textContent;
    tab.setAttribute("data-label", label.textContent);
    tab.setAttribute("aria-label", tab.getAttribute("title") || label.textContent);
    tab.textContent = "";
    tab.appendChild(label);

    function warmTargetImage() {
      loadPanelImages(panels[index], "high");
    }
    tab.addEventListener("pointerenter", warmTargetImage);
    tab.addEventListener("focus", warmTargetImage);
    tab.addEventListener("pointerdown", warmTargetImage);

    tab.addEventListener("click", function () {
      selectTab(index, true);
    });

    tab.addEventListener("keydown", function (event) {
      var nextIndex;
      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % tabs.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (index + tabs.length - 1) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      } else {
        return;
      }
      event.preventDefault();
      selectTab(nextIndex, true);
    });
  });

  section.classList.add("research-tabs-enabled");
  tabList.hidden = false;
  // Finish synchronously; the head script blocks the first render, not parsing.
  selectTab(0, false);
  document.documentElement.classList.remove("research-tabs-loading");
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      // Font metrics can change even when CSS still names the same family.
      labelMeasurements = Object.create(null);
      previousLayoutKey = null;
      fitTabLabels();
      window.dispatchEvent(new Event("researchtabchange"));
    });
  }

  // Let the first screen finish before fetching the other four research images.
  if (document.readyState === "complete") {
    scheduleImageWarmup();
  } else {
    window.addEventListener("load", scheduleImageWarmup, { once: true });
  }

  // Printing shows every research area, including tabs the reader has not opened.
  window.addEventListener("beforeprint", function () {
    panels.forEach(function (panel) {
      loadPanelImages(panel, "high");
    });
  });

  if (window.ResizeObserver) {
    var observedWidth = tabList.getBoundingClientRect().width;
    var labelObserver = new ResizeObserver(function (entries) {
      var width = entries[0].contentRect.width;
      if (width !== observedWidth) {
        observedWidth = width;
        scheduleLabelLayout();
      }
    });
    labelObserver.observe(tabList);
  } else {
    window.addEventListener("resize", scheduleLabelLayout);
  }
}());
