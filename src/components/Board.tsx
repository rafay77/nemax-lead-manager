"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { setStage } from "@/app/actions";
import { Notes } from "./Notes";
import { Acquire } from "./Acquire";
import { STAGES } from "@/lib/fmt";

type Card = { id: number; name: string; business_name: string | null; city: string | null; stage: string; next: string; late: boolean; ai: { label: string; tone: string } | null; notes: number; note: string | null; handler: { text: string; tone: string } | null; free: boolean; canMove: boolean };

export function Board({ cards: initial }: { cards: Card[] }) {
  const [cards, setCards] = useState(initial);
  useEffect(() => setCards(initial), [initial]); // someone else moved or acquired a lead
  const [over, setOver] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [, start] = useTransition();
  const move = (id: number, stage: string) => {
    const c = cards.find((x) => x.id === id);
    if (!c || c.stage === stage) return;
    if (!c.canMove && stage !== "trash" && c.stage !== "trash") return setErr("Press Acquire first. A free lead can only go to Trash.");
    setErr("");
    const prev = cards;
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage } : c)));
    start(async () => {
      const r = await setStage(id, stage);
      if ("error" in r && r.error) { setErr(r.error); setCards(prev); }
    });
  };
  return (
    <>
      {err && <p className="lm-err lm-pad">{err}</p>}
      <div className="lm-board">
        {STAGES.map((s) => {
          const col = cards.filter((c) => c.stage === s.id);
          return (
            <div key={s.id} className={`lm-colb ${over === s.id ? "over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = Number(e.dataTransfer.getData("text/plain")); if (id) move(id, s.id); }}>
              <div className="lm-colb-h"><span className={`lm-dot st-${s.id}`} />{s.label}<span className="muted ml">{col.length}</span></div>
              <div className="lm-colb-b">
                {col.map((c) => (
                  <div key={c.id} className="lm-card" draggable={c.canMove || c.free} onDragStart={(e) => e.dataTransfer.setData("text/plain", String(c.id))}>
                    <Link href={`/leads/${c.id}`} className="lm-card-n">{c.business_name || c.name}</Link>
                    <div className="muted lm-ell">{[c.business_name ? c.name : null, c.city].filter(Boolean).join(" · ")}</div>
                    <div className="lm-card-f">
                      {c.next && <span className={`tag ${c.late ? "tag-warn" : ""}`}>{c.next}</span>}
                      {c.ai && <span className={`tag ${c.ai.tone}`}>AI: {c.ai.label}</span>}
                      {c.handler && <span className={`tag ${c.handler.tone}`}>{c.handler.text}</span>}
                      {(c.canMove || c.free) && <select aria-label="Move to" value={c.stage} onChange={(e) => move(c.id, e.target.value)} className="lm-card-move">
                        {STAGES.filter((x) => c.canMove || c.stage === "trash" || x.id === "trash" || x.id === c.stage).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>}
                    </div>
                    {c.free && c.stage !== "trash" && <Acquire leadId={c.id} ret="/board" />}
                    <Notes leadId={c.id} title={c.business_name || c.name} count={c.notes} last={c.note} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
