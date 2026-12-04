// AUTO-GENERATED from tools/chiikawa-manifest.json by tools/sync_theme.py — DO NOT HAND-EDIT.
export const DEFAULT_PROTAGONIST = "chiikawa";
export const CHAR_META = Object.freeze({
  "chiikawa": {
    "id": "chiikawa",
    "group": "core-trio",
    "name": "Chiikawa",
    "zh": "吉伊卡哇",
    "role": "Brave Heart · Lv.5 Weeding",
    "zhRole": "勇敢主角 · 除草5级",
    "color": "#ffb8cf"
  },
  "usagi": {
    "id": "usagi",
    "group": "core-trio",
    "name": "Usagi",
    "zh": "乌萨奇",
    "role": "Tōbatsu Ace · Lv.2 Weeding",
    "zhRole": "讨伐王牌 · 除草2级",
    "color": "#ffe066"
  },
  "hachiware": {
    "id": "hachiware",
    "group": "core-trio",
    "name": "Hachiware",
    "zh": "小八",
    "role": "Loyal Friend · Lv.5 Weeding",
    "zhRole": "暖心挚友 · 除草5级",
    "color": "#7cc4ff"
  },
  "momonga": {
    "id": "momonga",
    "group": "squad-pals",
    "name": "Momonga",
    "zh": "飞鼠",
    "role": "Fluffy Menace",
    "zhRole": "任性装可爱",
    "color": "#c8b4ff"
  },
  "rakko": {
    "id": "rakko",
    "group": "squad-pals",
    "name": "Rakko",
    "zh": "海獭师傅",
    "role": "Rank #1 Tōbatsu Master",
    "zhRole": "讨伐榜第1名",
    "color": "#e2cca6"
  },
  "kurimanju": {
    "id": "kurimanju",
    "group": "squad-pals",
    "name": "Kurimanju",
    "zh": "栗子馒头",
    "role": "Licensed Snack Senior",
    "zhRole": "持证美食前辈",
    "color": "#f6c252"
  },
  "shisa": {
    "id": "shisa",
    "group": "squad-pals",
    "name": "Shisa",
    "zh": "狮萨",
    "role": "Super Part-Timer · Rou",
    "zhRole": "超级打工证 · 郎学徒",
    "color": "#ffbc5c"
  },
  "furuhonya": {
    "id": "furuhonya",
    "group": "squad-pals",
    "name": "Furuhonya",
    "zh": "古本屋",
    "role": "Bookshop Pal (Kani-chan)",
    "zhRole": "旧书摊伙伴 · 螃蟹酱",
    "color": "#ff94b8"
  },
  "pajama-green": {
    "id": "pajama-green",
    "group": "squad-pals",
    "name": "Pajama Green",
    "zh": "睡衣派对·绿",
    "role": "Pajama Parties Leader",
    "zhRole": "睡衣派对领队",
    "color": "#8ef0b8"
  },
  "chiikabu": {
    "id": "chiikabu",
    "group": "squad-pals",
    "name": "Chiikabu",
    "zh": "小独角仙",
    "role": "Horned Tiny Friend",
    "zhRole": "友好萌宠 · 小甲虫",
    "color": "#ffd2a8"
  },
  "ode": {
    "id": "ode",
    "group": "squad-pals",
    "name": "Ode",
    "zh": "奥德",
    "role": "Gentle Prison Ally",
    "zhRole": "牢狱篇温柔巨人盟友",
    "color": "#d8b4e8"
  },
  "yoroi-pochette": {
    "id": "yoroi-pochette",
    "group": "yoroi-org",
    "name": "Pochette Yoroi",
    "zh": "便携包之铠",
    "role": "Yoroi Org · Crafts & Pouches",
    "zhRole": "铠甲部 · 手工小包与睡衣",
    "color": "#c8d6ec"
  },
  "yoroi-labor": {
    "id": "yoroi-labor",
    "group": "yoroi-org",
    "name": "Labor Yoroi",
    "zh": "劳动之铠",
    "role": "Yoroi Org · Quests & Rewards",
    "zhRole": "铠甲部 · 派工与报酬结算",
    "color": "#a8c8b8"
  },
  "yoroi-ramen": {
    "id": "yoroi-ramen",
    "group": "yoroi-org",
    "name": "Ramen Yoroi",
    "zh": "拉面之铠",
    "role": "Yoroi Org · Ramen Rou Master",
    "zhRole": "铠甲部 · 郎拉面店主",
    "color": "#ffbe68"
  },
  "yoroi-great": {
    "id": "yoroi-great",
    "group": "yoroi-org",
    "name": "Great Yoroi",
    "zh": "伟大之铠",
    "role": "Yoroi Org · Chief Supervisor",
    "zhRole": "铠甲部 · 王冠高层上司",
    "color": "#ffd86a"
  },
  "pajama-pink": {
    "id": "pajama-pink",
    "group": "squad-pals",
    "name": "Pajama Pink",
    "zh": "睡衣派对·粉",
    "role": "Pajama Parties Chorus",
    "zhRole": "睡衣派对和声",
    "color": "#ffa8cc"
  },
  "usagi-lop": {
    "id": "usagi-lop",
    "group": "special",
    "name": "Lop Usagi",
    "zh": "垂耳乌萨奇",
    "role": "Special · Fluffy Lop-Ear",
    "zhRole": "收藏变体 · 垂耳乌萨奇",
    "color": "#ffd68c"
  },
  "usagi-magical": {
    "id": "usagi-magical",
    "group": "special",
    "name": "Magical Usagi",
    "zh": "魔法乌萨奇",
    "role": "Special · Super Magical",
    "zhRole": "收藏变体 · 超魔法少女",
    "color": "#ff98de"
  }
});
export const LEGACY_CHARACTERS = Object.freeze({"yoroi": "yoroi-pochette"});
export const charMetaFor = (id, fallbackId = DEFAULT_PROTAGONIST) =>
  CHAR_META[LEGACY_CHARACTERS[id] ?? id]
  ?? CHAR_META[LEGACY_CHARACTERS[fallbackId] ?? fallbackId]
  ?? CHAR_META[DEFAULT_PROTAGONIST];
