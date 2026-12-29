// Service worker de Quotidien. Deux rôles, indépendants :
// 1) afficher les notifications (grille du jour, invitations et tours de jeu), même Quotidien fermé (voir notification.js) ;
// 2) garder le site sur le téléphone, pour qu'il s'ouvre aussitôt (depuis le 24/12/2026, interrupteur « memoire » de config.js).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// ---------- Le site gardé sur le téléphone ----------
// Une « version » est une copie complète du site (page, scripts, jeux, polices), dans son propre cache : jamais un mélange de
// deux versions. La page demande « preparer » une fois affichée ; tout est alors revérifié auprès du site (sans rien retélécharger
// si rien n'a changé). S'il y a du neuf, la nouvelle version attend dans « suivante » et prend la place à la prochaine ouverture.
// Tant que la page n'a rien demandé, il n'y a pas de version gardée et tout passe par le réseau, comme sans ce fichier.
// Rien d'autre n'est gardé : ni la base (autre adresse), ni l'administration, ni les musiques.
const ETAT = "quotidien-etat", PAUSE_MS = 5 * 60 * 1000;
const lireEtat = async () => { if (!(await caches.has(ETAT))) return {}; const r = await (await caches.open(ETAT)).match("etat"); return r ? r.json() : {}; };
const ecrireEtat = async (e) => (await caches.open(ETAT)).put("etat", new Response(JSON.stringify(e)));
const chemin = (url) => { const s = self.registration.scope; return url.indexOf(s) === 0 ? url.slice(s.length).split(/[?#]/)[0] : null; };

// Les fichiers d'une version, lus dans sa page : scripts, icônes, polices, et un fichier par jeu (liste TEMOINS d'index.html).
// Deux gros fichiers ne servent pas à tout le monde (démo et grilles bonus ; mot mystère) : gardés seulement s'ils ont servi.
const A_L_USAGE = ["variantes.js", "mystere_mots.js"];
function fichiersDe(page) {
  const l = new Set();
  for (const m of page.matchAll(/(?:src|href)="([^":?#$]+\.(?:js|woff2|png))"/g)) l.add(m[1]);
  for (const m of page.matchAll(/url\(["']?([^"')]+\.woff2)/g)) l.add(m[1]);
  const jeux = page.match(/const TEMOINS = \{([^}]*)\}/);
  if (jeux) for (const m of jeux[1].matchAll(/(\w+):/g)) l.add("jeux/" + m[1] + ".js");
  A_L_USAGE.forEach(f => l.delete(f));
  return l;
}
const memes = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };
// Toujours revérifié auprès du site. Fichier absent du site : on s'en passe (null). Autre panne : tout s'arrête, la version en place reste.
async function prendre(f) { const r = await fetch(self.registration.scope + f, { cache: "no-cache" }); if (f && r.status === 404) return null; if (!r.ok) throw new Error(f + " : " + r.status); return r; }

let preparation = null;
const preparer = () => preparation || (preparation = _preparer().catch(() => false).finally(() => { preparation = null; }));
async function _preparer() {
  const e = await lireEtat();
  if (e.suivante) return true;   // déjà prête : elle prendra la place à la prochaine ouverture
  if (e.actuelle && Date.now() - (e.verifiee || 0) < PAUSE_MS) return false;
  const page = await (await prendre("")).text(), liste = fichiersDe(page), vieille = e.actuelle ? await caches.open(e.actuelle) : null;
  if (vieille) for (const f of A_L_USAGE) if (await vieille.match(self.registration.scope + f)) liste.add(f);
  const nom = "quotidien-" + Date.now(), neuve = await caches.open(nom); let change = !vieille;
  try {
    const garder = async (f) => {
      const r = await prendre(f); if (!r) return;
      const avant = vieille && await vieille.match(self.registration.scope + f), copie = r.clone();
      if (!change && (!avant || !memes(await avant.arrayBuffer(), await r.arrayBuffer()))) change = true;
      await neuve.put(self.registration.scope + f, copie);
    };
    const file = ["", ...liste];
    await Promise.all([0, 1, 2, 3].map(async () => { while (file.length) await garder(file.shift()); }));
    // Le site a pu être publié pendant la copie : la page doit être restée la même, sinon on recommencera plus tard.
    if (await (await neuve.match(self.registration.scope)).text() !== page || await (await prendre("")).text() !== page) throw new Error("publication en cours");
  } catch (err) { await caches.delete(nom); throw err; }
  if (!change) { await caches.delete(nom); await ecrireEtat({ actuelle: e.actuelle, verifiee: Date.now() }); return false; }
  await ecrireEtat(vieille ? { actuelle: e.actuelle, suivante: nom, verifiee: Date.now() } : { actuelle: nom, verifiee: Date.now() });
  return !!vieille;
}
async function annoncer(neuve) { if (neuve) (await self.clients.matchAll({ type: "window" })).forEach(c => c.postMessage("nouvelle-version")); }
// Lancé aussi à chaque ouverture, sans attendre la demande de la page : si une version publiée était cassée au point de ne plus
// rien demander, la version corrigée arriverait quand même sur les téléphones.
const verifierPlusTard = async () => { if (!(await lireEtat()).actuelle) return; await new Promise(r => setTimeout(r, 6000)); if ((await lireEtat()).actuelle) await annoncer(await preparer()); };
async function vider() { for (const n of await caches.keys()) if (/^quotidien-/.test(n)) await caches.delete(n); }

self.addEventListener("message", (e) => {
  if (e.data === "preparer") e.waitUntil(preparer().then(annoncer));
  if (e.data === "vider") e.waitUntil(vider());
});

// Ouverture de la page : la version qui attendait prend la place, l'ancienne est effacée.
async function pageGardee(requete) {
  let e = await lireEtat();
  if (e.suivante) { const vieille = e.actuelle; e = { actuelle: e.suivante, verifiee: e.verifiee }; await ecrireEtat(e); if (vieille) await caches.delete(vieille); }
  const r = e.actuelle && await (await caches.open(e.actuelle)).match(self.registration.scope);
  return r || fetch(requete);
}
async function fichierGarde(requete, qui) {
  const page = qui && await self.clients.get(qui); if (page && /admin\.html/.test(page.url)) return fetch(requete);
  const e = await lireEtat(); if (!e.actuelle) return fetch(requete);
  const c = await caches.open(e.actuelle), r = await c.match(requete.url); if (r) return r;
  const n = await fetch(requete);
  if (n.ok && /\.(js|woff2|png)$/.test(requete.url)) { try { await c.put(requete.url, n.clone()); } catch (err) { /* téléphone plein : tant pis */ } }
  return n;
}
self.addEventListener("fetch", (e) => {
  const q = e.request, f = q.method === "GET" ? chemin(q.url) : null; if (f === null) return;
  const sans = (p) => e.respondWith(p.catch(() => fetch(q)));   // cache illisible : le réseau, comme avant
  if (q.mode === "navigate") { if (f === "" || f === "index.html") { sans(pageGardee(q)); e.waitUntil(verifierPlusTard().catch(() => {})); } return; }
  if (/\.(js|woff2|png)$/.test(f) && f !== "sw.js" && q.url.indexOf("?") < 0) sans(fichierGarde(q, e.clientId));
});

// ---------- Les notifications ----------

// Adresse ouverte par la notification : le lien personnel du joueur, avec « n=1 » pour que la visite soit classée
// « venue par la notification » et non « retour spontané ». Entre amis, l'adresse porte aussi la partie : « &puissance=CODE ».
function adresse(p, jeu, code) {
  const propre = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), id = propre(p), c = propre(code).slice(0, 8);
  return self.registration.scope + (id ? "?p=" + id + "&n=1" : "?n=1") + (id && c && /^[a-z]{3,12}$/.test(jeu || "") ? "&" + jeu + "=" + c : "");
}

// L'essai demandé depuis la fenêtre 🔊 : le téléphone note qu'il l'a reçu. Quotidien sait alors si le message s'est perdu en
// route ou si le téléphone l'a rangé sans le montrer (voir NOTIF.essaiRecu).
// Le nom du cache ne commence pas par « quotidien- » : « vider » l'effacerait.
const noterEssai = async () => (await caches.open("essai-notif")).put("recu", new Response(String(Date.now())));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  const parties = d.genre === "parties", essai = d.genre === "essai", code = String(d.code || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 8);
  if (essai) e.waitUntil(noterEssai().catch(() => {}));
  e.waitUntil(self.registration.showNotification(String(d.titre || "La grille du jour t'attend").slice(0, 60), {
    body: String(d.texte || "4 groupes à trouver. À toi de jouer !").slice(0, 160),
    icon: "icones/icone-192.png", badge: "icones/icone-192.png",
    // Une seule notification par sujet : celle du jour remplace celle de la veille, un nouveau tour remplace le précédent
    // de la même partie (et sonne de nouveau).
    tag: essai ? "essai" : parties ? "partie-" + code : "grille-du-jour", renotify: parties || essai,
    data: { url: essai ? adresse(d.p).replace("&n=1", "").replace("?n=1", "") : adresse(d.p, d.jeu, d.code) },   // un essai n'est pas un rappel
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenetres) => {
    // Quotidien déjà ouvert : on y revient et on recharge sur la grille du jour ou sur la partie ; sinon on l'ouvre.
    const f = fenetres.find(c => c.url.indexOf(self.registration.scope) === 0);
    if (f && f.navigate) return f.navigate(url).then(c => (c || f).focus()).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
