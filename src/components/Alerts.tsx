"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";

type Item = { key: string; href: string; title: string; text: string };

// One sound player for the whole visit. Browsers only let it play after the person has clicked something.
let audio: AudioContext | null = null;
const canPlay = () => audio?.state === "running";
async function unlock() {
  audio ??= new AudioContext();
  if (audio.state !== "running") await audio.resume().catch(() => {});
  return canPlay();
}
// Two rising notes, three times.
function ring() {
  if (!audio || !canPlay()) return;
  const t0 = audio.currentTime + 0.05;
  for (let i = 0; i < 3; i++) for (const [at, hz] of [[0, 880], [0.18, 1318.5]]) {
    const t = t0 + i * 0.75 + at, osc = audio.createOscillator(), vol = audio.createGain();
    osc.type = "triangle"; osc.frequency.value = hz;
    vol.gain.setValueAtTime(0.0001, t); vol.gain.exponentialRampToValueAtTime(0.7, t + 0.02); vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    osc.connect(vol).connect(audio.destination); osc.start(t); osc.stop(t + 0.45);
  }
}

const SEEN = "nx-alerts-seen", AFTER = "nx-alerts-after";
const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export function Alerts({ uid }: { uid: string }) {
  const router = useRouter();
  const [state, setState] = useState<"" | "off" | "on" | "blocked">("");
  const [items, setItems] = useState<Item[]>([]);
  const nav = useRef(router);
  nav.current = router;

  const look = () => {
    if (!("Notification" in window)) return setState(canPlay() ? "on" : "off");
    if (Notification.permission === "denied") return setState("blocked");
    setState(Notification.permission === "granted" && canPlay() ? "on" : "off");
  };

  useEffect(() => {
    // Any click turns the sound back on after a reload.
    const click = () => { if ("Notification" in window && Notification.permission === "granted") unlock().then(look); };
    if ("Notification" in window && Notification.permission === "granted") unlock().then(look); else look();
    window.addEventListener("pointerdown", click);

    // With several tabs open only one of them checks and rings.
    const stop = new AbortController();
    let worker: Worker | null = null;
    navigator.locks?.request("nx-alerts", { signal: stop.signal }, () => new Promise<void>((done) => {
      stop.signal.addEventListener("abort", () => { worker?.terminate(); done(); });
      worker = new Worker("/alerts-worker.js");
      worker.onmessage = (e: MessageEvent<{ now?: string; items?: Item[] }>) => {
        if (!e.data.now) return;
        write(AFTER + uid, e.data.now);
        const seen = read(SEEN + uid).split("|");
        const fresh = (e.data.items ?? []).filter((x) => !seen.includes(x.key));
        if (!fresh.length) return;
        write(SEEN + uid, [...seen, ...fresh.map((x) => x.key)].slice(-200).join("|"));
        ring();
        setItems((old) => [...fresh, ...old].slice(0, 4));
        if ("Notification" in window && Notification.permission === "granted") for (const x of fresh.slice(-5)) {
          const n = new Notification(x.title, { body: x.text, tag: x.key, icon: "/icon.png", requireInteraction: true });
          n.onclick = () => { window.focus(); nav.current.push(x.href); n.close(); };
        }
        const a = document.activeElement;
        if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) nav.current.refresh();
      };
      worker.postMessage({ after: read(AFTER + uid) || new Date().toISOString() });
    })).catch(() => {});
    return () => { window.removeEventListener("pointerdown", click); stop.abort(); };
  }, [uid]);

  const turnOn = async () => {
    await unlock();
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    ring(); look();
  };

  return (
    <>
      {state === "off" && <button className="btn lm-alert-on" onClick={turnOn}><Icon name="bell" size={16} /> Turn on lead alerts</button>}
      {state === "on" && <button className="btn btn-sec btn-icon" onClick={() => { unlock().then(ring); }} title="Lead alerts are on. Click to test the sound." aria-label="Test the alert sound"><Icon name="bell" /></button>}
      {state === "blocked" && <span className="tag tag-warn" title="Click the icon left of the web address, allow Notifications, then reload.">Alerts blocked in this browser</span>}
      {items.length > 0 && (
        <div className="lm-toasts" role="alert">
          {items.map((x) => (
            <div key={x.key} className="lm-toast">
              <button className="lm-toast-b" onClick={() => { setItems((o) => o.filter((y) => y.key !== x.key)); router.push(x.href); }}><b>{x.title}</b><span>{x.text}</span></button>
              <button className="lm-toast-x" aria-label="Close" onClick={() => setItems((o) => o.filter((y) => y.key !== x.key))}>×</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
