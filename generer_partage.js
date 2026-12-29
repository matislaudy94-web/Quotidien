// Fabrique icones/partage.jpg (1200 × 630) : l'image de l'aperçu quand un lien de Quotidien est envoyé dans Messages, WhatsApp…
// node generer_partage.js (quelques secondes). À relancer si le logo, les couleurs ou les personnages changent.
// Elle reprend les styles, les dessins des jeux et les personnages de l'application : rien n'est redessiné ici.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const page = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const style = page.match(/<style>([\s\S]*?)<\/style>/)[1], ico = (n) => page.match(new RegExp("const " + n + " = `([^`]+)`"))[1];
const JEUX = [ico("ICO_P4"), "♟️", ico("ICO_YAMS"), "🚢", ico("ICO_ULTIMO"), "🐴", ico("ICO_COULEUR"), "🧠"];
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><base href="file://${__dirname}/"><style>${style}
  body { width: 1200px; height: 630px; min-height: 0; overflow: hidden; position: relative; }
  .logo { position: absolute; left: 60px; top: 58px; gap: 8px; font-size: 54px; } .logo span { width: 70px; height: 80px; border-radius: 20px; box-shadow: inset 0 -8px 0 rgba(0,0,0,.18); }
  h2 { position: absolute; left: 60px; top: 186px; margin: 0; font: 700 100px/1.04 var(--title); color: #fff; } h2 b { color: var(--c0); }
  .jeux { position: absolute; left: 60px; bottom: 56px; display: flex; gap: 14px; } .jeux i { width: 78px; height: 78px; border-radius: 22px; background: var(--cream); box-shadow: 0 7px 0 var(--cream-edge); display: grid; place-items: center; font: 44px/1 var(--text); font-style: normal; } .jeux svg { width: 58px; height: auto; }
  .p { position: absolute; border-radius: 50%; overflow: hidden; box-shadow: 0 0 0 10px #fff, 0 16px 0 10px rgba(0,0,0,.28); } .p svg { display: block; width: 100%; height: 100%; }
  </style></head><body><h1 class="logo">${[..."QUOTIDIEN"].map(l => `<span>${l}</span>`).join("")}</h1><h2>Viens jouer<br><b>avec moi !</b></h2>
  <div class="jeux">${JEUX.map(j => `<i>${j}</i>`).join("")}</div><div class="p" id="a" style="right:64px;top:62px;width:270px;height:270px"></div><div class="p" id="c" style="right:110px;bottom:46px;width:206px;height:206px"></div></body></html>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } }), tmp = path.join(__dirname, ".partage_tmp.html"); fs.writeFileSync(tmp, html);
  try {
    await p.goto("file://" + tmp); await p.addScriptTag({ path: path.join(__dirname, "avatar.js") });
    await p.evaluate(() => { const AV = window.QuotidienAvatar, d = (id, t, x) => { document.getElementById(id).innerHTML = AV.svg(Object.assign({ v: 1 }, x), { taille: t, niveau: 1 }); };
      d("a", 270, { espece: "chat", tuile: "orange", yeux: "malins", bouche: "dents", costume: "pirate", chapeau: "tricorne", fond: "ciel" });
      d("c", 206, { espece: "humain", tuile: "caramel", coiffure: "boucles", cheveux: "noir", yeux: "clin", bouche: "rire", costume: "tshirt", tenue: "vert", fond: "soleil" }); });
    await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(__dirname, "icones", "partage.jpg"), type: "jpeg", quality: 88 });
  } finally { fs.unlinkSync(tmp); await b.close(); }
})();
