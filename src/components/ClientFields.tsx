import { PLANS } from "@/lib/fmt";

type C = Record<string, string | number | null>;
const v = (c: C | undefined, k: string) => (c?.[k] ?? "") as string;

export function ClientFields({ c, isNew }: { c?: C; isNew?: boolean }) {
  const waiting = isNew || c?.status === "awaiting_payment";
  return (
    <div className="lm-form">
      <div className="lm-grid2">
        <label className="lm-field"><span>Business name *</span><input name="business_name" required defaultValue={v(c, "business_name")} /></label>
        <label className="lm-field"><span>Industry</span><input name="industry" defaultValue={v(c, "industry")} /></label>
        <label className="lm-field"><span>Contact person</span><input name="contact_name" defaultValue={v(c, "contact_name")} /></label>
        <label className="lm-field"><span>Their title</span><input name="contact_title" defaultValue={v(c, "contact_title")} placeholder="Owner, manager..." /></label>
        <label className="lm-field"><span>Phone</span><input name="phone" type="tel" defaultValue={v(c, "phone")} /></label>
        <label className="lm-field"><span>Email</span><input name="email" type="email" defaultValue={v(c, "email")} /></label>
        <label className="lm-field"><span>Address</span><input name="address" defaultValue={v(c, "address")} /></label>
        <label className="lm-field"><span>City</span><input name="city" defaultValue={v(c, "city")} /></label>
        <label className="lm-field"><span>NTN / tax no.</span><input name="ntn" defaultValue={v(c, "ntn")} /></label>
        <label className="lm-field"><span>Plan</span>
          <input name="plan" list="plans" defaultValue={v(c, "plan")} />
          <datalist id="plans">{PLANS.map((p) => <option key={p.name} value={p.name} />)}</datalist>
        </label>
        <label className="lm-field"><span>Monthly fee</span><input name="monthly_fee" inputMode="decimal" defaultValue={v(c, "monthly_fee")} /></label>
        <label className="lm-field"><span>Setup fee</span><input name="setup_fee" inputMode="decimal" defaultValue={v(c, "setup_fee")} /></label>
        <label className="lm-field"><span>Currency</span>
          <select name="currency" defaultValue={v(c, "currency") || "PKR"}><option>PKR</option><option>USD</option><option>GBP</option><option>AED</option></select>
        </label>
        <label className="lm-field"><span>Start date</span><input name="start_date" type="date" defaultValue={v(c, "start_date")} /></label>
        {!waiting && <label className="lm-field"><span>Status</span>
          <select name="status" defaultValue={v(c, "status") || "onboarding"}>
            <option value="onboarding">Onboarding</option><option value="active">Active</option><option value="paused">Paused</option><option value="churned">Churned</option>
          </select>
        </label>}
      </div>
      <label className="lm-field"><span>Notes</span><textarea name="notes" rows={3} defaultValue={v(c, "notes")} /></label>
    </div>
  );
}
