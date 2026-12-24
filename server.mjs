import http from "node:http";
import { execFile } from "node:child_process";

const css = `*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:radial-gradient(circle at 50% 0,#1c2b0a,#090909 60%);color:#eee;font-family:system-ui,sans-serif}
main{max-width:480px;margin:0 auto;padding:48px 16px;text-align:center}
h1{font-size:44px;margin:0;color:#B6FF3B;text-shadow:0 0 24px #b6ff3b66}
form{display:flex;gap:8px;margin:28px 0}
input,button,select{padding:14px;border-radius:12px;font-size:15px}
input{flex:1;min-width:0;background:#141414;border:1px solid #333;color:#eee}
button{background:#B6FF3B;border:0;font-weight:700}
.card{background:#141414;border:2px solid var(--c);border-radius:20px;padding:24px;box-shadow:0 0 40px -12px var(--c)}
.score{font-size:80px;font-weight:800;color:var(--c)}
.row{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid #262626}
.flag{text-align:left;color:#ffb020}
.ca,.note{color:#777;font-size:12px;word-break:break-all}`;

const page = (body) => `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rug Checker</title><style>${css}</style>
<main><h1>Rug Checker</h1><p>Check it before you ape.</p>
<form><input name="ca" placeholder="Paste coin address" required><select name="mode"><option value="migrated">Migrated</option><option value="new">New pair</option></select><button>Check</button></form>
${body}
<p class="note">A good score does not mean safe. Locked liquidity and linked wallets aren't checked, so the top score is 8.</p></main>`;

const market = async (ca) => {
  const res = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${ca}/pools`);
  if (!res.ok) throw new Error("GeckoTerminal " + res.status);
  const pools = (await res.json()).data.map((p) => p.attributes);
  if (!pools.length) return null;
  const main = pools.sort((a, b) => b.reserve_in_usd - a.reserve_in_usd)[0];
  const t = main.transactions.h24;
  return {
    liq: Number(main.reserve_in_usd),
    vol: Number(main.volume_usd.h24),
    change: Number(main.price_change_percentage.h24),
    age: (Date.now() - Math.min(...pools.map((p) => Date.parse(p.pool_created_at)))) / 3600000,
    buyers: t.buyers, sellers: t.sellers,
    perWallet: (t.buys + t.sells) / Math.max(t.buyers + t.sellers, 1),
  };
};

const card = (ca, out, m, isNew) => {
  const mint = out.includes("Can mint more: true");
  const freeze = out.includes("Can freeze wallets: true");
  const top = Number(out.match(/without pools: ([\d.]+)/)[1]);
  const flags = [];
  let score = 8;
  const hit = (bad, points, text) => { if (bad) { score -= points; flags.push(text); } };
  hit(mint, 5, "Someone can mint more");
  hit(freeze, 5, "Someone can freeze wallets");
  hit(top > 30, 3, "Top 10 hold over 30%");
  hit(top > 20 && top <= 30, 1, "Top 10 hold over 20%");
  if (!m) {
    hit(true, 5, "No trading data found");
  } else {
    hit(isNew && m.liq < 3000, 3, "Almost no liquidity");
    hit(!isNew && m.liq < 10000, 4, "Very low liquidity");
    hit(!isNew && m.liq >= 10000 && m.liq < 30000, 2, "Low liquidity");
    hit(!isNew && m.age < 24, 2, "Less than a day old");
    hit(m.change < -50, 4, "Price down over 50% in 24h");
    hit(m.perWallet > 4, 3, "Possible volume bots: few wallets, many trades");
    hit(!isNew && m.vol > m.liq * 20, 2, "Possible fake volume: huge next to liquidity");
    hit(m.buyers > 50 && m.sellers < m.buyers * 0.2, 4, "Very few sellers: may be hard to sell");
    hit(m.vol < 1000, 2, "Almost no trading");
  }
  if (isNew) { flags.push("New pair: very risky by nature"); score = Math.min(score, 6); }
  score = Math.max(score, 1);
  const [verdict, color] = score <= 3 ? ["HIGH RISK", "#ff4d4d"]
    : score <= 6 ? ["SOME RED FLAGS", "#ffb020"] : ["NO MAJOR FLAGS FOUND", "#B6FF3B"];
  const row = (name, value) => `<div class="row"><span>${name}</span><b>${value}</b></div>`;
  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
  return `<div class="card" style="--c:${color}">
<div class="score">${score}/10</div><h2>${verdict}</h2>
${flags.map((f) => `<p class="flag">⚠️ ${f}</p>`).join("")}
${row("Can mint more", mint ? "Yes" : "No")}
${row("Can freeze wallets", freeze ? "Yes" : "No")}
${row("Top 10 hold", top + "%")}
${m ? row("Liquidity", usd(m.liq)) + row("24h volume", usd(m.vol)) + row("Trades per wallet", m.perWallet.toFixed(1)) : ""}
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
  execFile("node", ["check.mjs", ca], async (err, out, errOut) => {
    try {
      if (err) throw new Error(errOut);
      send(card(ca, out, await market(ca), req.url.includes("mode=new")));
    } catch (e) {
      console.error(e);
      send("<p>Couldn't check that coin. Try again in a minute.</p>");
    }
  });
}).listen(process.env.PORT || 3000);
