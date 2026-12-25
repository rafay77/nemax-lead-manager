"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { setStage } from "@/app/actions";
import { Notes } from "./Notes";
import { STAGES } from "@/lib/fmt";

type Card = { id: number; name: string; business_name: string | null; city: string | null; stage: string; next: string; late: boolean; ai: { label: string; tone: string } | null; notes: number; note: string | null; owner: string };

export function Board({ cards: initial, showOwner }: { cards: Card[]; showOwner: boolean }) {
  const [cards, setCards] = useState(initial);
  const [over, setOver] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [, start] = useTransition();
  const move = (id: number, stage: string) => {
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
                  <div key={c.id} className="lm-card" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", String(c.id))}>
                    <Link href={`/leads/${c.id}`} className="lm-card-n">{c.business_name || c.name}</Link>
                    <div className="muted lm-ell">{[c.business_name ? c.name : null, c.city].filter(Boolean).join(" · ")}</div>
                    <div className="lm-card-f">
                      {c.next && <span className={`tag ${c.late ? "tag-warn" : ""}`}>{c.next}</span>}
                      {c.ai && <span className={`tag ${c.ai.tone}`}>AI: {c.ai.label}</span>}
                      {showOwner && <span className="tag">{c.owner}</span>}
                      <select aria-label="Move to" value={c.stage} onChange={(e) => move(c.id, e.target.value)} className="lm-card-move">
                        {STAGES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>
                    </div>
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
