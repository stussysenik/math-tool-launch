/**
 * KaTeX stylesheet + font preloads (design D7). Fonts must be available
 * before first paint or the swap shifts glyph metrics (CLS ≠ 0) — preload
 * the four families every real chain touches: body text, italic variables,
 * and the two display-size fonts (integral/sum glyphs).
 */
const FONTS = [
  "KaTeX_Main-Regular.woff2",
  "KaTeX_Math-Italic.woff2",
  "KaTeX_Size1-Regular.woff2",
  "KaTeX_Size2-Regular.woff2",
];

export function KatexAssets() {
  return (
    <>
      <link rel="stylesheet" href="/katex/katex.min.css" precedence="default" />
      {FONTS.map((f) => (
        <link
          key={f}
          rel="preload"
          href={`/katex/fonts/${f}`}
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      ))}
    </>
  );
}
