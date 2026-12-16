import type { CSSProperties } from "react";
import { DESIGN } from "@/app/design-system";

type RGB = [number, number, number];
const white: RGB = [255, 255, 255];
const black: RGB = [0, 0, 0];

// Navigation surfaces are opaque, including when a theme supplies an alpha channel.
function rgb(value: string, fallback: RGB): RGB {
  const color = value.trim();
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(color)?.[1];
  if (hex) {
    const full = hex.length < 5 ? hex.replace(/./g, "$&$&") : hex;
    return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as RGB;
  }
  const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(color);
  const channels = match?.slice(1).map(Number);
  return channels?.every(c => c <= 255) ? channels as RGB : fallback;
}

function luminance(color: RGB) {
  const [r, g, b] = color.map(channel => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: RGB, b: RGB) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const ink = (background: RGB) => contrast(background, white) >= 4.5 ? white : black;
const css = (color: RGB) => "rgb(" + color.join(", ") + ")";

export function companyNavigationStyle(primary: string, secondary: string) {
  const orange = rgb(DESIGN.defaultTheme.primary, black);
  let base = rgb(primary, orange);
  // Preserve white labels on the default orange without changing the rest of the theme.
  if (base.every((c, i) => c === orange[i])) {
    while (contrast(base, white) < 4.5) base = base.map(c => Math.floor(c * 0.98)) as RGB;
  }
  const normal = ink(base);
  const accent = rgb(secondary, white);
  const selected = contrast(base, accent) >= 3 ? accent : normal;
  return {
    "--company-nav-bg": css(base),
    "--company-nav-fg": css(normal),
    "--company-nav-selected-bg": css(selected),
    "--company-nav-selected-fg": css(contrast(base, selected) >= 4.5 ? base : ink(selected)),
  } satisfies CSSProperties & Record<string, string>;
}
