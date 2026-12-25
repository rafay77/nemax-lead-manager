// Runs apart from the page, so the browser does not slow it down when the tab is in the background.
let after = "";
async function check() {
  try {
    const r = await fetch("/api/alerts?after=" + encodeURIComponent(after), { cache: "no-store", redirect: "manual" });
    if (r.status !== 200) { postMessage({ signedOut: r.type === "opaqueredirect" }); return; }
    const d = await r.json();
    after = d.now;
    postMessage(d);
  } catch { /* offline: the next check catches up */ }
}
onmessage = (e) => { after = e.data.after; check(); setInterval(check, 8000); };
