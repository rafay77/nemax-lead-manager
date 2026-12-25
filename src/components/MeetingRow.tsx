import Link from "next/link";
import { setMeeting } from "@/app/actions";
import { MEET_KINDS, MEET_STATUS, when } from "@/lib/fmt";
import { MeetingForm, type Meeting } from "./MeetingForm";

export function MeetingRow({ m, title, sub, ret }: { m: Meeting; title?: string; sub?: string; ret: string }) {
  const st = MEET_STATUS[m.status];
  const past = Date.parse(m.starts_at) + m.minutes * 60000 < Date.now();
  const mark = (status: string, label: string) => (
    <form action={setMeeting}><input type="hidden" name="meeting_id" value={m.id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="return" value={ret} /><button className="btn btn-sec lm-sm">{label}</button></form>
  );
  return (
    <div className="lm-meet" id={`m${m.id}`}>
      <div className="row"><b>{when(m.starts_at)}</b><span className={`tag ${past && m.status === "scheduled" ? "tag-warn" : st.tone}`}>{past && m.status === "scheduled" ? "How did it go?" : st.label}</span></div>
      {title && <Link href={`/leads/${m.lead_id}`} className="callcard-link">{title}</Link>}
      <div className="muted">{[sub, MEET_KINDS[m.kind], `${m.minutes} min`].filter(Boolean).join(" · ")}</div>
      {m.place && (/^https:\/\//.test(m.place) ? <a href={m.place} target="_blank" rel="noreferrer" className="callcard-link lm-ell">Join meeting</a> : <div>{m.place}</div>)}
      {m.note && <div className="muted">{m.note}</div>}
      {m.status === "scheduled" && (
        <div className="lm-meet-a">
          {mark("done", "Done")}{past && mark("no_show", "No show")}{!past && mark("cancelled", "Cancel")}
          <details><summary className="btn btn-sec lm-sm">Move</summary><MeetingForm leadId={m.lead_id} m={m} ret={ret} /></details>
        </div>
      )}
    </div>
  );
}
