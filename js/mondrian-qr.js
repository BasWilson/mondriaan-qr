"use strict";

const MondrianQR = (() => {
  // Mondrian palette
  const COLORS = {
    white:  "#FAFAFA",
    red:    "#C82828",
    blue:   "#1A3D8F",
    yellow: "#F5C800",
    black:  "#1A1A1A",
  };

  // Seeded PRNG (mulberry32)
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
    }
    return h;
  }

  // --- QR matrix generation ---
  function generateMatrix(text, ecLevel) {
    const qr = qrcode(0, ecLevel || "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const matrix = [];
    for (let r = 0; r < count; r++) {
      const row = [];
      for (let c = 0; c < count; c++) {
        row.push(qr.isDark(r, c) ? 1 : 0);
      }
      matrix.push(row);
    }
    return { matrix, moduleCount: count };
  }

  // --- Structural region classification ---
  function classifyStructural(moduleCount) {
    const structural = Array.from({ length: moduleCount }, () =>
      new Uint8Array(moduleCount)
    );

    function markRect(r0, c0, r1, c1) {
      for (let r = r0; r <= r1 && r < moduleCount; r++) {
        for (let c = c0; c <= c1 && c < moduleCount; c++) {
          if (r >= 0 && c >= 0) structural[r][c] = 1;
        }
      }
    }

    // Finder patterns (7x7) + separators (1 cell border)
    markRect(0, 0, 8, 8);                                          // top-left
    markRect(0, moduleCount - 8, 8, moduleCount - 1);              // top-right
    markRect(moduleCount - 8, 0, moduleCount - 1, 8);              // bottom-left

    // Timing patterns
    for (let i = 8; i < moduleCount - 8; i++) {
      structural[6][i] = 1; // horizontal
      structural[i][6] = 1; // vertical
    }

    // Alignment patterns (for version >= 2)
    const version = (moduleCount - 17) / 4;
    if (version >= 2) {
      const positions = getAlignmentPositions(version);
      for (const r of positions) {
        for (const c of positions) {
          // Skip if overlapping finder patterns
          if (r <= 8 && c <= 8) continue;
          if (r <= 8 && c >= moduleCount - 8) continue;
          if (r >= moduleCount - 8 && c <= 8) continue;
          markRect(r - 2, c - 2, r + 2, c + 2);
        }
      }
    }

    // Format info (around finder patterns)
    for (let i = 0; i < 8; i++) {
      structural[8][i] = 1;
      structural[i][8] = 1;
      structural[8][moduleCount - 1 - i] = 1;
      structural[moduleCount - 1 - i][8] = 1;
    }
    structural[8][8] = 1;

    // Version info (for version >= 7)
    if (version >= 7) {
      for (let i = 0; i < 6; i++) {
        for (let j = moduleCount - 11; j < moduleCount - 8; j++) {
          structural[i][j] = 1;
          structural[j][i] = 1;
        }
      }
    }

    return structural;
  }

  function getAlignmentPositions(version) {
    if (version <= 1) return [];
    const table = [
      [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
      [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54],
      [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70],
      [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86],
      [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114], [6, 34, 62, 90, 118], [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170],
    ];
    return table[version - 1] || [];
  }

  // --- Rectangle merging (greedy) ---
  function mergeRectangles(matrix, structural, moduleCount, rand) {
    const claimed = Array.from({ length: moduleCount }, () =>
      new Uint8Array(moduleCount)
    );
    const rects = [];

    function canClaim(r, c) {
      return (
        r < moduleCount &&
        c < moduleCount &&
        matrix[r][c] === 0 &&
        !structural[r][c] &&
        !claimed[r][c]
      );
    }

    for (let r = 0; r < moduleCount; r++) {
      for (let c = 0; c < moduleCount; c++) {
        if (!canClaim(r, c)) continue;

        let bestW = 1, bestH = 1, bestArea = 1;
        const wideFirst = rand() < 0.5;

        if (wideFirst) {
          // Expand width first, then height
          let maxW = 0;
          while (canClaim(r, c + maxW)) maxW++;
          for (let w = maxW; w >= 1; w--) {
            let h = 0;
            outer: while (true) {
              for (let cc = c; cc < c + w; cc++) {
                if (!canClaim(r + h, cc)) break outer;
              }
              h++;
            }
            if (w * h > bestArea) {
              bestW = w; bestH = h; bestArea = w * h;
            }
          }
        } else {
          // Expand height first, then width
          let maxH = 0;
          while (canClaim(r + maxH, c)) maxH++;
          for (let h = maxH; h >= 1; h--) {
            let w = 0;
            outer2: while (true) {
              for (let rr = r; rr < r + h; rr++) {
                if (!canClaim(rr, c + w)) break outer2;
              }
              w++;
            }
            if (w * h > bestArea) {
              bestW = w; bestH = h; bestArea = w * h;
            }
          }
        }

        // Claim cells
        for (let dr = 0; dr < bestH; dr++) {
          for (let dc = 0; dc < bestW; dc++) {
            claimed[r + dr][c + dc] = 1;
          }
        }
        rects.push({ x: c, y: r, w: bestW, h: bestH });
      }
    }
    return rects;
  }

  // --- Color assignment ---
  function assignColors(rects, rand, colorDensity) {
    const density = colorDensity != null ? colorDensity : 0.4;
    return rects.map((rect) => {
      const area = rect.w * rect.h;
      // Larger rects get more color chance
      const colorChance = area >= 4 ? density * 1.5 : area >= 2 ? density : density * 0.4;
      if (rand() > colorChance) {
        return { ...rect, color: COLORS.white };
      }
      // Pick a color: ~38% red, ~38% blue, ~24% yellow
      const roll = rand();
      let color;
      if (roll < 0.38) color = COLORS.red;
      else if (roll < 0.76) color = COLORS.blue;
      else color = COLORS.yellow;

      // Blue only on larger rects for scanner safety
      if (color === COLORS.blue && area < 2) {
        color = rand() < 0.5 ? COLORS.red : COLORS.yellow;
      }
      return { ...rect, color };
    });
  }

  // --- SVG rendering ---
  function renderSVG(matrix, moduleCount, coloredRects, opts) {
    const {
      cellSize = 10,
      gridWeight = 0.08,
      quietZone = 4,
    } = opts;

    const lineW = Math.min(cellSize * gridWeight, cellSize * 0.12);
    const qzPx = quietZone * cellSize;
    const gridPx = moduleCount * cellSize;
    const borderW = lineW * 2.5;
    const totalSize = gridPx + qzPx * 2 + borderW * 2;

    const offsetX = qzPx + borderW;
    const offsetY = qzPx + borderW;

    const parts = [];

    // SVG header
    parts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="${totalSize}" height="${totalSize}">`
    );

    // Layer 1: white background
    parts.push(`<rect width="${totalSize}" height="${totalSize}" fill="#FAFAFA"/>`);

    // Layer 2: colored merged rectangles
    parts.push(`<g id="mondrian-rects">`);
    for (const r of coloredRects) {
      if (r.color === COLORS.white) continue; // skip white — already have bg
      const x = offsetX + r.x * cellSize;
      const y = offsetY + r.y * cellSize;
      const w = r.w * cellSize;
      const h = r.h * cellSize;
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${r.color}"/>`);
    }
    parts.push(`</g>`);

    // Layer 3: dark modules — run-length encoded horizontal bars
    parts.push(`<g id="dark-modules">`);
    for (let r = 0; r < moduleCount; r++) {
      let c = 0;
      while (c < moduleCount) {
        if (matrix[r][c] === 1) {
          const start = c;
          while (c < moduleCount && matrix[r][c] === 1) c++;
          const x = offsetX + start * cellSize;
          const y = offsetY + r * cellSize;
          const w = (c - start) * cellSize;
          parts.push(
            `<rect x="${x}" y="${y}" width="${w}" height="${cellSize}" fill="${COLORS.black}"/>`
          );
        } else {
          c++;
        }
      }
    }
    parts.push(`</g>`);

    // Layer 4: grid lines between cells
    parts.push(`<g id="grid-lines" stroke="${COLORS.black}" stroke-width="${lineW}">`);
    // Horizontal lines
    for (let r = 1; r < moduleCount; r++) {
      const y = offsetY + r * cellSize;
      parts.push(
        `<line x1="${offsetX}" y1="${y}" x2="${offsetX + gridPx}" y2="${y}"/>`
      );
    }
    // Vertical lines
    for (let c = 1; c < moduleCount; c++) {
      const x = offsetX + c * cellSize;
      parts.push(
        `<line x1="${x}" y1="${offsetY}" x2="${x}" y2="${offsetY + gridPx}"/>`
      );
    }
    parts.push(`</g>`);

    // Layer 5: bold outer border
    parts.push(
      `<rect x="${offsetX - borderW / 2}" y="${offsetY - borderW / 2}" ` +
      `width="${gridPx + borderW}" height="${gridPx + borderW}" ` +
      `fill="none" stroke="${COLORS.black}" stroke-width="${borderW}"/>`
    );

    parts.push(`</svg>`);
    return parts.join("\n");
  }

  // --- Public API ---
  function generate(text, options = {}) {
    const {
      ecLevel = "M",
      gridWeight = 0.08,
      colorDensity = 0.4,
      seed = null,
      cellSize = 10,
      quietZone = 4,
    } = options;

    const actualSeed = seed != null ? seed : hashString(text);
    const rand = mulberry32(actualSeed);

    const { matrix, moduleCount } = generateMatrix(text, ecLevel);
    const structural = classifyStructural(moduleCount);
    const rects = mergeRectangles(matrix, structural, moduleCount, rand);
    const coloredRects = assignColors(rects, rand, colorDensity);
    const svg = renderSVG(matrix, moduleCount, coloredRects, {
      cellSize,
      gridWeight,
      quietZone,
    });

    return { svg, moduleCount };
  }

  // Randomize just rerolls colors with a new seed
  function randomize(text, options = {}) {
    return generate(text, {
      ...options,
      seed: (Math.random() * 0xffffffff) | 0,
    });
  }

  return { generate, randomize, COLORS };
})();
