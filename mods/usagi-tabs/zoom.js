// Pure logic for the Usagi Pixel floating top-right Zoom HUD (zero Herdr / GPUI calls).

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3.0;
export const HUD_W = 232;
export const HUD_H = 78;
export const HUD_HOLD_MS = 1800;
export const HUD_LEAVE_MS = 700;
export const METER_SEGMENTS = 10;
export const METER_BASE_INDEX = 3; // 4th block (0-based 3) represents 100%

export function clampZoom(zoom) {
  const n = Number(zoom);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, n));
}

export function zoomPercent(zoom) {
  return Math.round(clampZoom(zoom) * 100);
}

export function zoomDirection(prevPct, nextPct) {
  if (prevPct == null || nextPct === prevPct) return "same";
  if (nextPct === 100) return "reset";
  return nextPct > prevPct ? "in" : "out";
}

export function zoomMeter(pct, segments = METER_SEGMENTS) {
  const p = Math.max(50, Math.min(300, Math.round(Number(pct) || 100)));
  const baseCount = Math.min(segments - 1, METER_BASE_INDEX + 1);
  let filled;
  if (p <= 100) {
    if (p === 100) filled = baseCount;
    else if (p <= 55) filled = 1;
    else filled = Math.max(1, Math.min(baseCount - 1, Math.round(1 + ((p - 50) / 50) * (baseCount - 1))));
  } else {
    const extra = segments - baseCount;
    const step = Math.max(1, Math.round(((p - 100) / 200) * extra));
    filled = Math.min(segments, baseCount + step);
  }
  return { filled, total: segments, baseIndex: METER_BASE_INDEX };
}

export function zoomTone(dir, pct) {
  if (dir === "reset" || pct === 100) return { accent: "#ffe066", glyph: "★", key: "reset" };
  if (dir === "in") return { accent: "#ffd35a", glyph: "▲", key: "in" };
  return { accent: "#8ec5ff", glyph: "▼", key: "out" };
}

export function zoomCopy(dir, lang = "en") {
  const zh = lang === "zh-CN";
  const badges = zh
    ? { in: "▲ 放大画面", out: "▼ 缩小画面", reset: "★ 默认比例", same: "✦ 当前缩放" }
    : { in: "▲ ZOOM IN", out: "▼ ZOOM OUT", reset: "★ ACTUAL SIZE", same: "✦ ZOOM" };
  return {
    badge: badges[dir] ?? badges.same,
    resetLabel: "100%",
    tipMinus: zh ? "缩小画面 (⌘-)" : "Zoom out",
    tipReset: zh ? "恢复 100% 默认比例 (⌘0)" : "Reset zoom to 100%",
    tipPlus: zh ? "放大画面 (⌘+)" : "Zoom in",
    tipDismiss: zh ? "点击关闭或移开自动隐藏" : "Click to dismiss · auto-hides",
  };
}

// Computes window-relative { x, y, width, height } for top-right placement.
// Viewport dimensions from gpui-kit are window logical pixels; overlay width/height scale with zoom
// (verified empirically against live Herdr shots), so we keep the card visually steady around zoom 1
// while clamping safely inside the visible window bounds.
export function hudPlacement({
  viewportW = 1440,
  viewportH = 900,
  zoom = 1,
  hasWindowButtons = false,
  hudW = HUD_W,
  hudH = HUD_H,
  scaleOverlayWithZoom = true,
} = {}) {
  const z = clampZoom(zoom);
  const vw = Math.max(320, Number(viewportW) || 1440);
  const vh = Math.max(240, Number(viewportH) || 900);
  // Keep overlay comfortably readable at extreme zoom without shrinking to dust or overflowing.
  const effScale = scaleOverlayWithZoom ? z : 1;
  const renderedW = hudW * effScale;
  const renderedH = hudH * effScale;
  const marginX = 16;
  const marginY = hasWindowButtons ? Math.round(64 * z) : 14;
  const x = Math.max(12, Math.round(vw - renderedW - marginX));
  const y = Math.max(12, Math.min(Math.round(vh - renderedH - 16), marginY));
  return { x, y, width: hudW, height: hudH };
}

/** Right-edge floating placement for the non-squeezing Usage Statistics Drawer; matches hudPlacement zoom scaling. */
export function drawerPlacement({ viewportW = 1440, viewportH = 900, zoom = 1 } = {}) {
  const z = clampZoom(zoom);
  const vw = Math.max(320, Number(viewportW) || 1440);
  const vh = Math.max(240, Number(viewportH) || 900);
  const maxRenderedW = Math.max(320, vw - 20);
  const desiredRenderedW = Math.max(Math.min(620, maxRenderedW), Math.min(860, Math.round(vw * 0.56)));
  const renderedW = Math.min(maxRenderedW, desiredRenderedW);
  const width = Math.max(320, Math.round(renderedW / z));
  const top = Math.round(62 * z);
  const renderedH = Math.max(320, vh - top - 12);
  const height = Math.max(320, Math.round(renderedH / z));
  const x = Math.max(8, Math.round(vw - width * z - 8));
  return { x, y: top, width, height };
}
