import { openSync, type Font } from "fontkit";
import path from "node:path";

// Convert bundled glyph outlines to paths. The server may have no system fonts.
// Only numeric glyph geometry enters the SVG, never the attendee's raw text.
const cache = new Map<boolean, Font>();
export function documentFont(bold: boolean) {
  const entry = cache.get(bold);
  if (entry) return entry;
  const root = path.join(process.cwd(), "node_modules", "@fontsource");
  const latin = openSync(
    path.join(
      root,
      "space-grotesk/files",
      bold ? "space-grotesk-latin-700-normal.woff" : "space-grotesk-latin-500-normal.woff",
    ),
  );
  if (!("layout" in latin)) throw Error("Invalid document font");
  cache.set(bold, latin);
  return latin;
}

export function shape(word: string, font: Font, size: number, max: number) {
  let advance = 0;
  let paths = "";
  const scale = size / font.unitsPerEm;
  const { glyphs, positions } = font.layout(word);
  for (const [i, glyph] of glyphs.entries()) {
    const pos = positions[i];
    const outline = glyph.path.toSVG();
    if (outline)
      paths += `<path transform="translate(${advance + pos.xOffset * scale} ${-pos.yOffset * scale}) scale(${scale} ${-scale})" d="${outline}"/>`;
    advance += pos.xAdvance * scale;
  }
  return { paths, width: Math.min(advance, max), fit: advance > max ? max / advance : 1 };
}
