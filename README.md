# QR Mondriaan

A web app that generates QR codes styled as Piet Mondrian paintings -- thick black grid lines, rectangular color fields in red, blue, yellow, and white. Output as downloadable SVG. Codes remain scannable.

## Usage

Open `index.html` in a browser. No build step or server required.

1. Enter text or a URL
2. Click **Generate**
3. Scan the result with any QR reader to verify
4. Click **Download SVG** to save

### Controls

- **Error Correction** -- L (7%), M (15%), Q (25%), H (30%). Higher levels tolerate more damage but produce denser codes.
- **Grid Weight** -- Thickness of the black lines between cells (2--12% of cell size).
- **Color Density** -- How many rectangles get a Mondrian color vs. staying white (10--80%).
- **Randomize** -- Re-rolls the color layout with a new random seed. The QR data stays the same.

## How it works

1. A QR matrix is generated using `qrcode-generator`.
2. Structural regions (finder patterns, timing patterns, alignment patterns, format info) are identified and protected from merging or coloring.
3. Remaining light (white) cells are merged into rectangles using a greedy sweep that randomly alternates between wide-first and tall-first expansion.
4. Merged rectangles are assigned Mondrian colors. Larger rectangles have a higher chance of receiving color. A seeded PRNG ensures the same input always produces the same output.
5. The SVG is rendered in layers: white background, colored rectangles, dark modules (run-length encoded), grid lines between cells, and a bold outer border. A 4-module white quiet zone sits inside the border to ensure scannability.

## File structure

```
index.html            Single-page app
css/style.css         Responsive styling
js/app.js             UI wiring and download logic
js/mondrian-qr.js     Core algorithm (matrix, merging, coloring, SVG)
lib/qrcode.min.js     Vendored qrcode-generator v1.4.4
```

## Third-party

- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT License)

## License

MIT -- see [LICENSE](LICENSE).
