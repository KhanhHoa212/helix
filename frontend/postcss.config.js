// The app renders under `zoom: var(--app-zoom)` (see src/index.css). CSS zoom also
// shrinks viewport units, so a 100vh pane would only fill 85% of the screen.
// Divide every viewport length by the zoom so full-height layouts still fit exactly.
const VIEWPORT_LENGTH =
  /(-?\d*\.?\d+)(dvh|svh|lvh|vh|dvw|svw|lvw|vw|vmin|vmax)\b/g;

const compensateViewportZoom = () => ({
  postcssPlugin: "compensate-viewport-zoom",
  Declaration(decl) {
    if (decl.prop.startsWith("--") || decl.__zoomCompensated) return;
    if (!VIEWPORT_LENGTH.test(decl.value)) return;
    VIEWPORT_LENGTH.lastIndex = 0;
    decl.value = decl.value.replace(
      VIEWPORT_LENGTH,
      (_, amount, unit) => `calc(${amount}${unit} / var(--app-zoom, 1))`,
    );
    decl.__zoomCompensated = true;
  },
});
compensateViewportZoom.postcss = true;

export default {
  plugins: [
    (await import("tailwindcss")).default(),
    compensateViewportZoom(),
    (await import("autoprefixer")).default(),
  ],
};
