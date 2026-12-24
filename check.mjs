const URL = `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
const rpc = async (method, params) => {
  const res = await fetch(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result;
};

const mint = process.argv[2];
const acct = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
const info = acct.value.data.parsed.info;
const top = await rpc("getTokenLargestAccounts", [mint]);
const top10 = top.value.slice(0, 10).reduce((s, a) => s + Number(a.amount), 0);

console.log("Can mint more:", info.mintAuthority !== null);
console.log("Can freeze wallets:", info.freezeAuthority !== null);
console.log("Top 10 accounts:", (top10 / Number(info.supply) * 100).toFixed(1) + "%");

const many = async (keys) =>
  (await rpc("getMultipleAccounts", [keys, { encoding: "jsonParsed" }])).value;
const accounts = await many(top.value.map((a) => a.address));
const owners = accounts.map((a) => a.data.parsed.info.owner);
const ownerInfo = await many(owners);
const RAYDIUM = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";
const SYSTEM = "11111111111111111111111111111111";
const wallets = top.value.filter((a, i) =>
  owners[i] !== RAYDIUM && (!ownerInfo[i] || ownerInfo[i].owner === SYSTEM));
const held = wallets.slice(0, 10).reduce((s, a) => s + Number(a.amount), 0);
console.log("Top 10 without pools:", (held / Number(info.supply) * 100).toFixed(1) + "%");

const pct = (held / Number(info.supply)) * 100;
const flags = [];
if (info.mintAuthority !== null) flags.push("Someone can still mint more");
if (info.freezeAuthority !== null) flags.push("Someone can freeze your wallet");
if (pct > 30) flags.push("Top 10 hold over 30%");
const serious = info.mintAuthority !== null || info.freezeAuthority !== null || pct > 50;
console.log("VERDICT:", serious ? "HIGH RISK" : flags.length ? "SOME RED FLAGS" : "NO MAJOR FLAGS FOUND");
flags.forEach((f) => console.log(" -", f));
