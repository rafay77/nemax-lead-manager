"use client";
import { useRef, useState } from "react";
import { PAY_METHODS, PLANS, money } from "@/lib/fmt";
import { Icon } from "./Icon";

// Phone photos are 3 to 8 MB. Shrink them on the device so the upload is quick and the free storage lasts.
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 500_000 && /jpeg|png|webp/.test(file.type)) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

type Inv = { id: number; number: string; total: number };

export function PaymentFields({ today, withPlan, plan: plan0, monthly, setup, invoices = [] }: {
  today: string; withPlan?: boolean; plan?: string | null; monthly?: number | null; setup?: number | null; invoices?: Inv[];
}) {
  const p0 = PLANS.find((p) => p.name === plan0);
  const [plan, setPlan] = useState(p0?.name ?? "");
  const [fee, setFee] = useState(String(monthly ?? (p0?.monthly || "")));
  const [once, setOnce] = useState(String(setup ?? (p0 ? p0.setup : "")));
  const [amount, setAmount] = useState(invoices[0] ? String(invoices[0].total) : "");
  const [file, setFile] = useState<{ name: string; url: string | null } | null>(null);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const pick = async () => {
    const el = input.current;
    const raw = el?.files?.[0];
    setErr("");
    if (!el || !raw) return setFile(null);
    const f = await shrink(raw);
    if (f.size > 4 * 1024 * 1024) { el.value = ""; setFile(null); return setErr("That file is over 4 MB. Take a screenshot of it instead."); }
    if (f !== raw) { const dt = new DataTransfer(); dt.items.add(f); el.files = dt.files; }
    setFile({ name: raw.name, url: f.type.startsWith("image/") ? URL.createObjectURL(f) : null });
  };

  return (
    <div className="lm-pay">
      <label className={`lm-drop ${file ? "has" : ""}`}>
        <input ref={input} type="file" name="proof" required accept="image/*,application/pdf" onChange={pick} />
        {file?.url ? <img src={file.url} alt="Payment proof" /> : <Icon name={file ? "doc" : "clip"} size={22} />}
        <span><b>{file ? file.name : "Payment screenshot or receipt *"}</b><em>{file ? "Tap to change it" : "Photo, screenshot or PDF"}</em></span>
      </label>
      {err && <p className="lm-err">{err}</p>}
      <div className="lm-grid2">
        {withPlan && (
          <>
            <label className="lm-field"><span>Plan *</span>
              <select name="plan" required value={plan} onChange={(e) => {
                const p = PLANS.find((x) => x.name === e.target.value);
                setPlan(e.target.value);
                if (p && p.name !== "Custom") { setFee(String(p.monthly)); setOnce(String(p.setup)); if (!amount) setAmount(String(p.monthly + p.setup)); }
              }}>
                <option value="" disabled>Pick one</option>
                {PLANS.map((p) => <option key={p.name} value={p.name}>{p.name}{p.monthly ? `, ${money(p.monthly)}/mo` : ""}</option>)}
              </select>
            </label>
            <div className="lm-pair">
              <label className="lm-field"><span>Monthly fee *</span><input name="monthly_fee" inputMode="numeric" required value={fee} onChange={(e) => setFee(e.target.value)} /></label>
              <label className="lm-field"><span>Setup fee</span><input name="setup_fee" inputMode="numeric" value={once} onChange={(e) => setOnce(e.target.value)} /></label>
            </div>
          </>
        )}
        {invoices.length > 0 && (
          <label className="lm-field"><span>For invoice</span>
            <select name="invoice_id" defaultValue={invoices[0].id} onChange={(e) => { const i = invoices.find((x) => String(x.id) === e.target.value); if (i) setAmount(String(i.total)); }}>
              {invoices.map((i) => <option key={i.id} value={i.id}>{i.number}, {money(i.total)}</option>)}
              <option value="">No invoice</option>
            </select>
          </label>
        )}
        <label className="lm-field"><span>Amount paid (Rs) *</span><input name="amount" inputMode="numeric" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="lm-field"><span>Paid by *</span><select name="method" defaultValue={PAY_METHODS[0]}>{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="lm-field"><span>Paid on *</span><input type="date" name="paid_on" required defaultValue={today} max={today} /></label>
        <label className="lm-field"><span>Transaction ID</span><input name="reference" placeholder="Optional" /></label>
      </div>
    </div>
  );
}
