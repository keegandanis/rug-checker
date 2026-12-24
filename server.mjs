import http from "node:http";
import { execFile } from "node:child_process";

const css = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:radial-gradient(circle at 50% 0,#1c2b0a,#090909 60%);color:#eee;font-family:system-ui,sans-serif}
main{max-width:480px;margin:0 auto;padding:48px 16px;text-align:center}
h1{font-size:44px;margin:0;color:#B6FF3B;text-shadow:0 0 24px #b6ff3b66}
form{display:flex;gap:8px;margin:28px 0}
input,button{padding:14px;border-radius:12px;font-size:15px}
input{flex:1;min-width:0;background:#141414;border:1px solid #333;color:#eee}
button{background:#B6FF3B;border:0;font-weight:700;cursor:pointer}
.card{background:#141414;border:2px solid var(--c);border-radius:20px;padding:24px;box-shadow:0 0 40px -12px var(--c)}
.score{font-size:80px;font-weight:800;color:var(--c)}
.score small{font-size:24px;color:#777}
.row{display:flex;justify-content:space-between;padding:12px 0;border-top:1px solid #262626}
.ca,.note{color:#777;font-size:12px;word-break:break-all}`;

const page = (body) => `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rug Checker</title><style>${css}</style>
<main><h1>Rug Checker</h1><p>Check it before you ape.</p>
<form><input name="ca" placeholder="Paste coin address" required><button>Check</button></form>
${body}
<p class="note">A good score does not mean safe. Locked liquidity and linked wallets aren't checked, so the top score is 8.</p></main>`;

const card = (ca, out) => {
  const mint = out.includes("Can mint more: true");
  const freeze = out.includes("Can freeze wallets: true");
  const top = Number(out.match(/without pools: ([\d.]+)/)[1]);
  const verdict = out.match(/VERDICT: (.+)/)[1];
  let score = 8 - (mint ? 4 : 0) - (freeze ? 4 : 0) - (top > 50 ? 5 : top > 30 ? 3 : top > 20 ? 1 : 0);
  if (verdict === "HIGH RISK") score = Math.min(score, 3);
  score = Math.max(score, 1);
  const color = verdict === "HIGH RISK" ? "#ff4d4d" : verdict === "SOME RED FLAGS" ? "#ffb020" : "#B6FF3B";
  const row = (name, value) => `<div class="row"><span>${name}</span><b>${value}</b></div>`;
  return `<div class="card" style="--c:${color}">
<div class="score">${score}<small>/10</small></div><h2>${verdict}</h2>
${row("Can mint more", mint ? "⚠️ Yes" : "✅ No")}
${row("Can freeze wallets", freeze ? "⚠️ Yes" : "✅ No")}
${row("Top 10 hold", top + "%")}
<p class="ca">${ca}</p></div>`;
};

http.createServer((req, res) => {
  const ca = new URL(req.url, "http://x").searchParams.get("ca")?.trim();
  const send = (body) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(page(body));
  };
  if (!ca) return send("");
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ca)) return send("<p>That isn't a coin address.</p>");
  execFile("node", ["check.mjs", ca], (err, out) =>
    send(err ? "<p>Couldn't check that coin.</p>" : card(ca, out)));
}).listen(process.env.PORT || 3000);
