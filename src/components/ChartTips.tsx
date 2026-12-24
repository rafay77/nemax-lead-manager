"use client";

import { useEffect } from "react";

/**
 * One tooltip for every chart on the page. Marks carry data-tip='{"t":title,"r":[[color,value,label],...]}'.
 * Shows on hover, tap and keyboard focus. Text goes in with textContent only.
 */
export function ChartTips() {
  useEffect(() => {
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    document.body.appendChild(tip);
    let current: Element | null = null;

    const fill = (el: Element) => {
      if (el === current) return true;
      let d: { t?: string; r?: [string, string, string][] };
      try { d = JSON.parse(el.getAttribute("data-tip") ?? ""); } catch { return false; }
      tip.replaceChildren();
      if (d.t) {
        const t = document.createElement("div");
        t.className = "tip-t";
        t.textContent = d.t;
        tip.appendChild(t);
      }
      for (const [color, value, label] of d.r ?? []) {
        const row = document.createElement("div");
        row.className = "tip-r";
        const key = document.createElement("i");
        key.style.background = color;
        const v = document.createElement("b");
        v.textContent = value;
        const l = document.createElement("span");
        l.textContent = label;
        row.append(key, v, l);
        tip.appendChild(row);
      }
      current = el;
      return true;
    };
    const place = (x: number, y: number) => {
      tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      const left = Math.min(Math.max(8, x + 14), window.innerWidth - w - 8);
      const top = y - h - 12 < 8 ? y + 18 : y - h - 12;
      tip.style.transform = `translate(${left}px, ${top}px)`;
    };
    const hide = () => { tip.hidden = true; current = null; };
    const target = (e: Event) => (e.target instanceof Element ? e.target.closest("[data-tip]") : null);

    const onMove = (e: PointerEvent) => {
      const el = target(e);
      if (!el) return hide();
      if (fill(el)) place(e.clientX, e.clientY);
    };
    const onFocus = (e: FocusEvent) => {
      const el = target(e);
      if (!el || !fill(el)) return;
      const r = el.getBoundingClientRect();
      place(r.left + r.width / 2 - 14, r.top);
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerdown", onMove);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onMove);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("scroll", hide, true);
      tip.remove();
    };
  }, []);
  return null;
}
