// Text fitting for SVG labels. Measures with a canvas so ellipses land where the glyphs actually end, not at a guessed
// character count; falls back to an average width where no canvas exists (tests, server rendering).

let ctx: CanvasRenderingContext2D | null | undefined;

export function textWidth(text: string, font: string, letterSpacing = 0): number {
  if (ctx === undefined) ctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  const tracking = letterSpacing * text.length;
  if (!ctx) return text.length * 6.4 + tracking;
  ctx.font = font;
  return ctx.measureText(text).width + tracking;
}

/** The longest prefix of `text` (with an ellipsis when cut) that fits in `maxWidth` pixels. */
export function fitText(text: string, maxWidth: number, font: string): string {
  if (maxWidth <= 0) return "";
  if (textWidth(text, font) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(`${text.slice(0, mid).trimEnd()}…`, font) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? "…" : `${text.slice(0, lo).trimEnd()}…`;
}

/** Greedy word wrap into at most `maxLines` lines; the last line, or an over-long word, ends in an ellipsis if cut. */
export function wrapText(text: string, maxWidth: number, font: string, maxLines = 2): string[] {
  if (maxLines <= 1 || textWidth(text, font) <= maxWidth) return [fitText(text, maxWidth, font)];
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let i = 0;
  while (i < words.length && lines.length < maxLines - 1) {
    let line = words[i];
    i += 1;
    while (i < words.length && textWidth(`${line} ${words[i]}`, font) <= maxWidth) {
      line += ` ${words[i]}`;
      i += 1;
    }
    lines.push(fitText(line, maxWidth, font));
  }
  if (i < words.length) lines.push(fitText(words.slice(i).join(" "), maxWidth, font));
  return lines;
}
