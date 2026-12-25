"use client";
import { useState } from "react";
import { logCall } from "@/app/actions";
import { PaymentFields } from "./PaymentFields";
import { SubmitButton } from "./SubmitButton";
import { RESULTS, STAGES, LOST_REASONS } from "@/lib/fmt";

// "YYYY-MM-DDTHH:mm" in Pakistan time, for datetime-local inputs.
function pkLocal(d: Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
function pkAt(daysAhead: number, hour: number) {
  const today = pkLocal(new Date(Date.now() + daysAhead * 864e5)).slice(0, 10);
  return `${today}T${String(hour).padStart(2, "0")}:00`;
}
const QUICK: { label: string; at: () => string }[] = [
  { label: "In 1 hour", at: () => pkLocal(new Date(Date.now() + 36e5)) },
  { label: "In 3 hours", at: () => pkLocal(new Date(Date.now() + 3 * 36e5)) },
  { label: "Tomorrow 11 AM", at: () => pkAt(1, 11) },
  { label: "Tomorrow 5 PM", at: () => pkAt(1, 17) },
  { label: "In 3 days", at: () => pkAt(3, 11) },
  { label: "Next week", at: () => pkAt(7, 11) },
];
const CLOSED = ["won", "lost", "not_qualified", "trash"];

export function LogCall({ leadId, ret, compact, today, paid, plan }: { leadId: number; ret: string; compact?: boolean; today: string; paid?: boolean; plan?: string | null }) {
  const [result, setResult] = useState("");
  const [stage, setStage] = useState("");
  const [next, setNext] = useState("");
  const closed = CLOSED.includes(stage);
  return (
    <form action={logCall} className={compact ? "lm-log lm-log-c" : "lm-log"}>
      <input type="hidden" name="lead_id" value={leadId} />
      <input type="hidden" name="return" value={ret} />
      <div className="lm-label">What happened on the call?</div>
      <div className="lm-choices">
        {RESULTS.map((r) => (
          <label key={r.id} className={`lm-choice ${result === r.id ? "on" : ""} res-${r.stage}`}>
            <input type="radio" name="result" value={r.id} required checked={result === r.id}
              onChange={() => {
                setResult(r.id); setStage(r.stage);
                if (!next && !CLOSED.includes(r.stage)) setNext(r.id === "no_answer" ? QUICK[1].at() : QUICK[2].at());
              }} />
            {r.label}
          </label>
        ))}
      </div>
      {result && (
        <>
          <div className="lm-grid2">
            <label className="lm-field">
              <span>Stage</span>
              <select name="stage" value={stage} onChange={(e) => setStage(e.target.value)}>
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            {closed ? (
              stage !== "won" && (
                <label className="lm-field">
                  <span>Reason</span>
                  <select name="lost_reason" required defaultValue="">
                    <option value="" disabled>Pick one</option>
                    {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </label>
              )
            ) : (
              <label className="lm-field">
                <span>Next call (Pakistan time)</span>
                <input type="datetime-local" name="next_at" required value={next} onChange={(e) => setNext(e.target.value)} />
              </label>
            )}
          </div>
          {!closed && (
            <div className="chips lm-quick">
              {QUICK.map((q) => (
                <button type="button" key={q.label} className="chip" onClick={() => setNext(q.at())}>{q.label}</button>
              ))}
            </div>
          )}
          {stage === "won" && !paid && <PaymentFields today={today} withPlan plan={plan} />}
          <label className="lm-field">
            <span>Note {stage === "won" ? "(anything the team should know)" : "(optional)"}</span>
            <textarea name="note" rows={2} placeholder="What they said, what to do next" />
          </label>
          <SubmitButton className="btn btn-pri btn-wide">{stage === "won" ? "Save and make client" : ret === "/queue" ? "Save and next lead" : "Save call"}</SubmitButton>
        </>
      )}
    </form>
  );
}
