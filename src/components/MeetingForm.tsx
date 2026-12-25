import { bookMeeting } from "@/app/actions";
import { SubmitButton } from "./SubmitButton";
import { MEET_KINDS, pkInput } from "@/lib/fmt";

export type Meeting = { id: number; lead_id: number; starts_at: string; minutes: number; kind: string; place: string | null; note: string | null; status: string };

// Books a meeting, or moves the one given.
export function MeetingForm({ leadId, m, ret }: { leadId: number; m?: Meeting; ret: string }) {
  return (
    <form action={bookMeeting} className="lm-form lm-mt">
      <input type="hidden" name="lead_id" value={leadId} />
      <input type="hidden" name="return" value={ret} />
      {m && <input type="hidden" name="meeting_id" value={m.id} />}
      <div className="lm-grid2">
        <label className="lm-field"><span>Date and time (Pakistan)</span><input type="datetime-local" name="at" required defaultValue={m ? pkInput(m.starts_at) : undefined} /></label>
        <label className="lm-field"><span>Length</span>
          <select name="minutes" defaultValue={m?.minutes ?? 30}>{[15, 30, 45, 60, 90, 120].map((x) => <option key={x} value={x}>{x} minutes</option>)}</select></label>
        <label className="lm-field"><span>How</span>
          <select name="kind" defaultValue={m?.kind ?? "online"}>{Object.entries(MEET_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="lm-field"><span>Link or address (optional)</span><input name="place" maxLength={300} defaultValue={m?.place ?? ""} /></label>
      </div>
      <label className="lm-field"><span>Note (optional)</span><input name="note" maxLength={500} defaultValue={m?.note ?? ""} /></label>
      <div className="set-actions"><SubmitButton>{m ? "Move meeting" : "Book meeting"}</SubmitButton></div>
    </form>
  );
}
