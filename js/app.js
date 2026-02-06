"use strict";

(function () {
  const $ = (sel) => document.querySelector(sel);
  let lastOptions = {};

  function getOptions() {
    return {
      ecLevel: $("#ec-level").value,
      gridWeight: parseFloat($("#grid-weight").value) / 100,
      colorDensity: parseFloat($("#color-density").value) / 100,
    };
  }

  function getText() {
    return $("#text-input").value.trim();
  }

  function updateSliderLabels() {
    $("#grid-weight-val").textContent = $("#grid-weight").value + "%";
    $("#color-density-val").textContent = $("#color-density").value + "%";
  }

  function renderQR(randomize) {
    const text = getText();
    if (!text) {
      $("#preview").innerHTML =
        '<p class="placeholder">Enter text or a URL to generate a QR code</p>';
      return;
    }

    const options = getOptions();
    lastOptions = options;

    let result;
    if (randomize) {
      result = MondrianQR.randomize(text, options);
    } else {
      result = MondrianQR.generate(text, options);
    }

    $("#preview").innerHTML = result.svg;

    // Scale SVG to fit container
    const svg = $("#preview svg");
    if (svg) {
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.style.width = "100%";
      svg.style.height = "auto";
    }

    $("#btn-download").disabled = false;
    $("#btn-randomize").disabled = false;
  }

  function downloadSVG() {
    const svg = $("#preview svg");
    if (!svg) return;

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "mondrian-qr.svg";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function init() {
    $("#btn-generate").addEventListener("click", () => renderQR(false));
    $("#btn-randomize").addEventListener("click", () => renderQR(true));
    $("#btn-download").addEventListener("click", downloadSVG);

    // Generate on Enter in text input
    $("#text-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        renderQR(false);
      }
    });

    // Live slider labels
    $("#grid-weight").addEventListener("input", updateSliderLabels);
    $("#color-density").addEventListener("input", updateSliderLabels);

    updateSliderLabels();

    // Disable action buttons until first generate
    $("#btn-download").disabled = true;
    $("#btn-randomize").disabled = true;
  }

  document.addEventListener("DOMContentLoaded", init);
})();
