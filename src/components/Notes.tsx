"use client";
import { useRef, useState, useTransition } from "react";
import { addNoteTo, getNotes } from "@/app/actions";
import { Icon } from "./Icon";

export type Note = { id: number; who: string; admin: boolean; at: string; note: string };

export function NoteList({ notes }: { notes: Note[] }) {
  if (!notes.length) return <p className="muted">No notes yet.</p>;
  return (
    <ul className="lm-notes">
      {notes.map((n) => <li key={n.id}><p>{n.note}</p><div className="muted">{n.who}{n.admin ? " (admin)" : ""} · {n.at}</div></li>)}
    </ul>
  );
}

// The strip on every lead card: the newest note, and a click opens all of them with a box to add one.
export function Notes({ leadId, title, count, last }: { leadId: number; title: string; count: number; last: string | null }) {
  const box = useRef<HTMLDialogElement>(null);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [now, setNow] = useState({ count, last });
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const show = (r: Note[] | { err: string }) => {
    if ("err" in r) return setErr(r.err);
    setErr(""); setNotes(r);
    if (r.length) setNow({ count: r.length, last: r[0].note });
  };
  return (
    <>
      <button type="button" className={`lm-notebtn ${now.count ? "has" : ""}`} onClick={() => { box.current?.showModal(); start(async () => show(await getNotes(leadId))); }}>
        <Icon name="chat" size={13} />{now.count ? <><span className="lm-ell">{now.last}</span><b>{now.count}</b></> : "Add note"}
      </button>
      <dialog ref={box} className="lm-dialog" onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
        <div className="lm-dialog-b">
          <div className="card-h"><b>Notes: {title}</b><button type="button" className="btn btn-sec" onClick={() => box.current?.close()}>Close</button></div>
          <form action={(f) => start(async () => { show(await addNoteTo(leadId, String(f.get("note") ?? ""))); })}>
            <label className="lm-field"><span>New note. You and the admin or rep both see it.</span><textarea name="note" rows={3} required maxLength={3000} /></label>
            <div className="set-actions lm-mt"><button className="btn btn-pri" disabled={busy}>{busy && notes ? "Saving…" : "Add note"}</button></div>
          </form>
          {err && <p className="lm-err">{err}</p>}
          {notes ? <NoteList notes={notes} /> : <p className="muted">Loading…</p>}
        </div>
      </dialog>
    </>
  );
}
