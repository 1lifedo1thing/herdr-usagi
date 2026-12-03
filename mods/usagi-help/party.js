// Subset of usagi-party/lib.js for usagi-help (a mod can't import outside its folder). Keep in sync!
export const ROSTER = [
  { id: "usagi",         name: "Usagi",         role: "Tōbatsu Ace",      color: "#ffe066", cry: "Yaha!" },
  { id: "usagi-devil",   name: "Devil Usagi",   role: "Mischief Imp",     color: "#ff7aa8", cry: "Ura!" },
  { id: "usagi-pajama",  name: "Pajama Usagi",  role: "Pajama Party",     color: "#8ef0b8", cry: "Puruya!" },
  { id: "usagi-angel",   name: "Angel Usagi",   role: "Chaos Angel",      color: "#b8e8ff", cry: "Fuun!" },
  { id: "usagi-magical", name: "Magical Usagi", role: "Super Magical",    color: "#ff98de", cry: "Yaha!" },
  { id: "usagi-chef",    name: "Chef Usagi",    role: "Ramen Master",     color: "#ffae5c", cry: "Haa?!" },
  { id: "usagi-lop",     name: "Lop Usagi",     role: "Fluffy Lop-Ear",   color: "#ffd68c", cry: "Puruya!" },
  { id: "usagi-pumpkin", name: "Pumpkin Usagi", role: "Halloween Imp",    color: "#ff9248", cry: "Ura!" },
  { id: "usagi-squid",   name: "Squid Usagi",   role: "Ocean Chaos",      color: "#96ecff", cry: "Ika Yaha!" },
  { id: "usagi-king",    name: "Crown Usagi",   role: "Chaos Monarch",    color: "#ffd85a", cry: "Yahaha!" },
  { id: "chiikawa",      name: "Chiikawa",      role: "Brave Heart",      color: "#ffb8cf", cry: "Wa!" },
  { id: "hachiware",     name: "Hachiware",     role: "Loyal Friend",     color: "#7cc4ff", cry: "Eii!" },
  { id: "rakko",         name: "Rakko",         role: "Rank #1 Hunter",   color: "#e2cca6", cry: "Hah!" },
  { id: "momonga",       name: "Momonga",       role: "Fluffy Menace",    color: "#c8b4ff", cry: "Mite!" },
  { id: "kurimanju",     name: "Kurimanju",     role: "Snack Senior",     color: "#f6c252", cry: "Haa~!" },
  { id: "shisa",         name: "Shisa",         role: "Ramen Apprentice", color: "#ffbc5c", cry: "Rou!" },
  { id: "furuhonya",     name: "Furuhonya",     role: "Bookshop Pal",     color: "#ff94b8", cry: "Kani!" },
  { id: "yoroi",         name: "Yoroi-san",     role: "Craft Knight",     color: "#c2d0e6", cry: "Yosh!" },
];
const BY_ID = new Map(ROSTER.map((c) => [c.id, c]));
export const character = (id) => BY_ID.get(id) ?? null;
export const facePath = (c) => (c ? `mods/usagi-party/faces/${c.id}.png` : null);
export const isAgentPane = (q) => /claude|codex/i.test(`${q?.app ?? ""} ${q?.program?.key ?? ""}`);
export function agentKey(a, agents) {
  const first = (agents ?? []).find((x) => x.tab === a.tab);
  return first && first.address !== a.address ? `agent:${a.address}` : `tab:${a.tab}`;
}
export const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
export function mix(a, b, k) {
  const ch = (c, i) => parseInt(String(c).slice(1 + i * 2, 3 + i * 2), 16) || 0;
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - k) + ch(b, i) * k).toString(16).padStart(2, "0")).join("")}`;
}
