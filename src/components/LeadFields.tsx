import { PLANS } from "@/lib/fmt";

type L = Record<string, string | number | null>;
const v = (l: L | undefined, k: string) => (l?.[k] ?? "") as string;

export function LeadFields({ lead, full = true }: { lead?: L; full?: boolean }) {
  return (
    <div className="lm-form">
      <div className="lm-grid2">
        <label className="lm-field"><span>Contact name *</span><input name="name" required defaultValue={v(lead, "name")} /></label>
        <label className="lm-field"><span>Phone *</span><input name="phone" type="tel" required defaultValue={v(lead, "phone")} placeholder="0300 1234567" /></label>
        <label className="lm-field"><span>Business name</span><input name="business_name" defaultValue={v(lead, "business_name")} /></label>
        <label className="lm-field"><span>Industry</span><input name="industry" defaultValue={v(lead, "industry")} placeholder="Clinic, real estate, restaurant..." /></label>
        <label className="lm-field"><span>City</span><input name="city" defaultValue={v(lead, "city")} /></label>
        <label className="lm-field"><span>Email</span><input name="email" type="email" defaultValue={v(lead, "email")} /></label>
        {full && <label className="lm-field"><span>Address</span><input name="address" defaultValue={v(lead, "address")} /></label>}
        {full && <label className="lm-field"><span>Website / page</span><input name="website" defaultValue={v(lead, "website")} /></label>}
        <label className="lm-field"><span>Source</span>
          <input name="source" list="sources" defaultValue={v(lead, "source") || "manual"} />
          <datalist id="sources"><option value="manual" /><option value="referral" /><option value="meta ad" /><option value="pk-call form" /><option value="ai call" /><option value="walk-in" /><option value="whatsapp" /></datalist>
        </label>
        <label className="lm-field"><span>Plan interest</span>
          <select name="plan_interest" defaultValue={v(lead, "plan_interest")}>
            <option value="">Not sure yet</option>
            {PLANS.map((p) => <option key={p.name}>{p.name}</option>)}
          </select>
        </label>
      </div>
      {full && <label className="lm-field"><span>Campaign</span><input name="campaign" defaultValue={v(lead, "campaign")} /></label>}
      <label className="lm-field"><span>Form answer / what they need</span><textarea name="form_answer" rows={2} defaultValue={v(lead, "form_answer")} /></label>
      {full && <label className="lm-field"><span>AI summary</span><textarea name="ai_summary" rows={3} defaultValue={v(lead, "ai_summary")} /></label>}
      <label className="lm-field"><span>Notes</span><textarea name="notes" rows={2} defaultValue={v(lead, "notes")} /></label>
    </div>
  );
}
