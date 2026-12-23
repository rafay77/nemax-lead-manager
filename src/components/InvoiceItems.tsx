"use client";
import { useState } from "react";

type Item = { description: string; qty: number; rate: number };

export function InvoiceItems({ items: init, taxRate: tr, cur }: { items: Item[]; taxRate: number; cur: string }) {
  const [items, setItems] = useState<Item[]>(init.length ? init : [{ description: "", qty: 1, rate: 0 }]);
  const [taxRate, setTaxRate] = useState(tr);
  const set = (i: number, k: keyof Item, v: string) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: k === "description" ? v : Number(v) || 0 } : x)));
  const sub = items.reduce((a, i) => a + i.qty * i.rate, 0);
  const tax = Math.round(sub * taxRate) / 100;
  const f = (n: number) => `${cur === "PKR" ? "Rs" : cur} ${n.toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
  return (
    <div className="lm-items">
      <div className="lm-item lm-item-h"><span>Description</span><span>Qty</span><span>Rate</span><span>Amount</span><span /></div>
      {items.map((it, i) => (
        <div className="lm-item" key={i}>
          <input name="item_desc" value={it.description} onChange={(e) => set(i, "description", e.target.value)} placeholder="Description" />
          <input name="item_qty" inputMode="decimal" value={it.qty} onChange={(e) => set(i, "qty", e.target.value)} />
          <input name="item_rate" inputMode="decimal" value={it.rate} onChange={(e) => set(i, "rate", e.target.value)} />
          <span className="lm-amt">{f(it.qty * it.rate)}</span>
          <button type="button" className="link danger" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} aria-label="Remove line">✕</button>
        </div>
      ))}
      <button type="button" className="btn btn-sec set-add" onClick={() => setItems((xs) => [...xs, { description: "", qty: 1, rate: 0 }])}>Add line</button>
      <div className="lm-tot">
        <div><span>Subtotal</span><b>{f(sub)}</b></div>
        <div><span>Tax % <input name="tax_rate" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(Number(e.target.value) || 0)} className="lm-tax" /></span><b>{f(tax)}</b></div>
        <div className="lm-tot-g"><span>Total</span><b>{f(sub + tax)}</b></div>
      </div>
    </div>
  );
}
