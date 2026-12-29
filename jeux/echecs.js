// Échecs : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienSalonEc = (code) => location.origin + location.pathname + "?echecs=" + code;
  const TEMPS_EC = [[0, "Sans chrono"], [60, "1 min"], [180, "3 min"], [300, "5 min"], [600, "10 min"], [900, "15 min"], [1200, "20 min"]];
  const libTempsEc = (d) => d ? `${d / 60} min par joueur` : "sans chrono";
  const nbCoupsEc = (c) => c ? c.split(" ").length : 0;
  const campEc = (p) => p === p.toUpperCase() ? 0 : 1;
  // Trois sons en plus de ceux des petits chevaux (ajoutés à leur liste au premier coup : elle est déclarée plus bas).
  const SONS_EC = { ecCoup: [[430, 0, .03, "triangle", .12], [290, .025, .06, "triangle", .1]], ecPrise: [[320, 0, .03, "square", .05], [210, .03, .09, "triangle", .15]], ecEchec: [[784, 0, .07, "square", .05], [988, .08, .13, "square", .05]] };
  function arreterEchecs() { clearTimeout(sondeEc); sondeEc = null; clearInterval(ticEc); ticEc = null; salonEc = null; etatSalonEc = null; vueEc = null; partieEc = null; glisseEc = null; if (tchatEc) clearTimeout(tchatEc.minuterie); tchatEc = null; }

  // Les pièces : dessins maison (détail « d », œil « o »), colorés par la feuille de style.
  const SOCLE_EC = `<path d="M20 90h60a4 4 0 0 0 4-4v-3a8 8 0 0 0-8-8H24a8 8 0 0 0-8 8v3a4 4 0 0 0 4 4z"/>`;
  const FORMES_EC = {
    p: `<path d="M41 47c2 12-3 20-12 28h42c-9-8-14-16-12-28z"/><circle cx="50" cy="33" r="14"/><rect x="36" y="44" width="28" height="7" rx="3.5"/>${SOCLE_EC}`,
    r: `<path d="M27 16h11v9h7v-9h10v9h7v-9h11v20c0 4-3 6-7 7l3 32H31l3-32c-4-1-7-3-7-7z"/><path class="d" d="M34 43h32"/>${SOCLE_EC}`,
    n: `<path d="M33 75c1-15 12-21 13-31-6 4-13 7-18 3-4-4-1-9 3-12l10-13 2-12 9 8c17 4 24 20 22 38-1 8-3 14-3 19z"/><circle class="o" cx="45" cy="30" r="3.2"/><path class="d" d="M58 22c8 7 11 17 10 28"/>${SOCLE_EC}`,
    b: `<path d="M43 55c1 9-4 14-13 20h40c-9-6-14-11-13-20z"/><path d="M50 15c13 12 17 22 13 32-2 4-5 6-7 7H44c-2-1-5-3-7-7-4-10 0-20 13-32z"/><circle cx="50" cy="11" r="5"/><path class="d" d="M56 26L46 40"/><rect x="36" y="51" width="28" height="7" rx="3.5"/>${SOCLE_EC}`,
    q: `<path d="M24 31l11 20 4-26 11 23 11-23 4 26 11-20-7 31c0 5 1 9 3 13H28c2-4 3-8 3-13z"/><circle cx="24" cy="28" r="5.5"/><circle cx="39" cy="22" r="5.5"/><circle cx="50" cy="19" r="5.5"/><circle cx="61" cy="22" r="5.5"/><circle cx="76" cy="28" r="5.5"/><path class="d" d="M32 62h36"/>${SOCLE_EC}`,
    k: `<path d="M46 7h8v7h7v8h-7v9h-8v-9h-7v-8h7z"/><path d="M29 43c0-9 7-13 13-13 4 0 7 2 8 6 1-4 4-6 8-6 6 0 13 4 13 13 0 8-4 14-8 19 0 5 1 9 3 13H34c2-4 3-8 3-13-4-5-8-11-8-19z"/><path class="d" d="M37 62h26"/>${SOCLE_EC}` };
  const NOMS_PIECE_EC = { p: "pion", n: "cavalier", b: "fou", r: "tour", q: "dame", k: "roi" }, VALEUR_EC = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const svgPieceEc = (l, cls) => `<svg class="ec-piece ${campEc(l) ? "noir" : "blanc"}${cls ? " " + cls : ""}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${FORMES_EC[l.toLowerCase()]}</svg>`;
  // Le visage d'un robot : toujours le même pour un numéro donné.
  const avatarRobotEc = (n, taille) => personnagesMontres() ? AV.svg(AV.parDefaut("robot-echecs-" + n), { taille }) : `<span class="ch-robot" aria-hidden="true" style="width:${taille}px;height:${taille}px">🤖</span>`;
  const bilanRobotEc = (b) => b && b[0] + b[1] + b[2] ? [b[0] && pluriel(b[0], "victoire"), b[1] && pluriel(b[1], "nulle"), b[2] && pluriel(b[2], "défaite")].filter(Boolean).join(", ") : "";

  // depuisAmis : même règle que pour les petits chevaux (onglet allumé).
  function ouvrirEchecs(depuisAmis) {
    if (typeof depuisAmis === "boolean") ecDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterEchecs();
    if (!ecOuvertTrace) { ecOuvertTrace = true; journalEc("ouverture", {}); }
    afficherEcran("echecs"); rendreEcAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }

  function rendreEcAccueil() {
    const m = ECX.memoire(profilDefi()), el = $("ecran-echecs"), pro = ECX.prochain(m), rp = ECX.robot(pro), rs = m.solo ? ECX.robot(m.solo.niveau) : null;
    if (ligueEc === null) ligueEc = rp.ligue;
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}
      <span class="mode-badge echecs">Échecs</span><h2 class="titre-ecran" style="margin-top:4px">Échec et mat !</h2>
      <p class="sous-ecran">250 robots à battre, du débutant à la légende. Ou tes amis, en duel ou en mini-tournoi.</p>${boutonRegles("echecs")}
      <div class="panel"><h2>Seul, contre les robots</h2>
        <div class="ec-progres" role="img" aria-label="${m.battus} robots battus sur ${ECX.NB_ROBOTS}"><i style="width:${m.battus * 100 / ECX.NB_ROBOTS}%"></i></div>
        <p class="small" style="margin:0"><strong>${m.battus}</strong> / ${ECX.NB_ROBOTS} robots battus${m.record ? ` · ton record : ${esc(ECX.robot(m.record).nom)}, n° ${m.record}` : ""}</p>
        ${rs ? `<div class="actions-fin" style="margin:12px 0 0"><button class="btn primary btn-large" id="ec-reprendre">Reprendre ma partie contre ${esc(rs.nom)}</button></div>` : ""}
        <div class="ec-defi"><span class="ec-defi-av">${avatarRobotEc(pro, 52)}</span><span class="txt"><small>${m.battus ? "Prochain défi" : "Premier défi"}</small><b>${esc(rp.nom)} · n° ${pro}</b><small>Ligue ${ECX.LIGUES[rp.ligue].nom} ${ECX.LIGUES[rp.ligue].ico}</small></span><button class="btn ${rs ? "" : "primary"}" id="ec-prochain">Affronter</button></div>
        <div class="ec-ligues" id="ec-ligues" role="tablist" aria-label="Les 10 ligues"></div><div id="ec-ligue"></div></div>
      <div class="panel"><h2>Avec des amis</h2>
        <p class="small" style="margin:0">Chacun sur son téléphone. Un <strong>duel</strong> à deux, ou un <strong>mini-tournoi</strong> de 3 à 8 joueurs avec classement général. Sans chrono, ou de 1 à 20 minutes par joueur.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="ec-creer-duel">Créer un duel</button><button class="btn btn-jaune" id="ec-creer-tournoi">Mini-tournoi</button></div><button class="btn" id="ec-rejoindre">J'ai un code</button></div></div>
      <div id="ec-form"></div>
      ${amisActif() ? `<div class="panel" id="ec-amis" data-jeu="echecs" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${m.salons.length ? `<div class="panel"><h2>Mes salons</h2>${m.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${x.tournoi ? "🏆 " : ""}${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-salon-ec="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}`;
    const rep = $("ec-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloEc(null));
    $("ec-prochain").addEventListener("click", () => ficheRobotEc(pro));
    const creer = (genre) => () => amis.profil ? choisirPartieEc(o => defierAmis([], "echecs", null, o), genre) : formulaireEc("creer", genre);
    $("ec-creer-duel").addEventListener("click", creer("duel")); $("ec-creer-tournoi").addEventListener("click", creer("tournoi"));
    $("ec-rejoindre").addEventListener("click", () => formulaireEc("rejoindre"));
    el.querySelectorAll("[data-salon-ec]").forEach(b => b.addEventListener("click", () => ouvrirSalonEc(b.dataset.salonEc)));
    const za = $("ec-amis"); if (za) brancherAmisEnLigne(za);
    rendreLiguesEc(); brancherNav(el);
  }
  // Les 10 ligues en onglets, puis les 25 robots de la ligue choisie.
  function rendreLiguesEc() {
    const m = ECX.memoire(profilDefi()), pro = ECX.prochain(m), zl = $("ec-ligues"), z = $("ec-ligue"); if (!zl || !z) return;
    const battus = (l) => ECX.ROBOTS.filter(r => r.ligue === l && m.bots[r.n] && m.bots[r.n][0]).length, L = ECX.LIGUES[ligueEc];
    zl.innerHTML = ECX.LIGUES.map((x, i) => `<button type="button" role="tab" aria-selected="${i === ligueEc}" class="${i === ligueEc ? "on" : ""}${battus(i) === 25 ? " finie" : ""}" data-ligue="${i}"><span aria-hidden="true">${x.ico}</span> ${x.nom}<small>${battus(i)}/25</small></button>`).join("");
    z.innerHTML = `<p class="small" style="margin:8px 0">Robots ${ligueEc * 25 + 1} à ${ligueEc * 25 + 25}. ${L.texte}</p>
      <div class="ec-robots">${ECX.ROBOTS.filter(r => r.ligue === ligueEc).map(r => { const b = m.bots[r.n], ok = b && b[0];
        return `<button type="button" data-robot="${r.n}" class="${ok ? "battu" : ""}${r.n === pro ? " prochain" : ""}" aria-label="${esc(r.nom)}, robot numéro ${r.n}${ok ? ", battu" : r.n === pro ? ", prochain défi" : ""}"><b>${r.n}</b><small>${esc(r.nom)}</small></button>`; }).join("")}</div>`;
    zl.querySelectorAll("[data-ligue]").forEach(b => b.addEventListener("click", () => { ligueEc = Number(b.dataset.ligue); rendreLiguesEc(); }));
    z.querySelectorAll("[data-robot]").forEach(b => b.addEventListener("click", () => ficheRobotEc(Number(b.dataset.robot))));
    const on = zl.querySelector(".on"); if (on && zl.scrollWidth > zl.clientWidth) zl.scrollLeft = Math.max(0, on.offsetLeft - zl.offsetLeft - (zl.clientWidth - on.offsetWidth) / 2);
  }
  function ficheRobotEc(n) {
    const r = ECX.robot(n), L = ECX.LIGUES[r.ligue], m = ECX.memoire(profilDefi()), b = bilanRobotEc(m.bots[n]);
    vueJoueur(`${esc(r.nom)} · n° ${n}`, `<div class="ec-fiche">${avatarRobotEc(n, 72)}<p><strong>Ligue ${L.nom}</strong> ${L.ico}<br>${L.texte}</p></div>
      <p class="small">${b ? `Tes parties contre ${esc(r.nom)} : ${b}.` : `Tu n'as encore jamais affronté ${esc(r.nom)}.`}${m.solo ? ` Ta partie en cours contre ${esc(ECX.robot(m.solo.niveau).nom)} sera abandonnée.` : ""}</p>`,
      [["Jouer avec les blancs", () => { fermerJoueur(); lancerSoloEc(n, 0); }, "primary"], ["Jouer avec les noirs", () => { fermerJoueur(); lancerSoloEc(n, 1); }], ["Annuler", fermerJoueur]]);
  }

  // Format puis temps d'un salon, choisis en deux gestes avant de le créer. « suite » reçoit { genre, duree }.
  function choisirPartieEc(suite, genre) {
    const annuler = ["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }];
    if (!genre) return vueJoueur("Duel ou mini-tournoi ?", `<p>Un duel se joue à deux, partie après partie. Dans un mini-tournoi (3 à 8 joueurs), chacun rencontre tous les autres, et un classement général départage tout le monde.</p>`,
      [["⚔️ Duel · 2 joueurs", () => choisirPartieEc(suite, "duel"), "primary"], ["🏆 Mini-tournoi · 3 à 8 joueurs", () => choisirPartieEc(suite, "tournoi")], annuler]);
    vueJoueur("Combien de temps ?", `<p>${genre === "duel" ? "Au chrono, chaque joueur a ce temps pour toute la partie : à zéro, il perd. Il ne démarre qu'après le premier coup de chacun." : "Au chrono, les parties d'une ronde se jouent toutes en même temps : restez connectés. Sans chrono, chacun joue ses parties quand il veut."}</p>`,
      TEMPS_EC.map(([d, lib], i) => [d ? `⏱ ${lib} par joueur` : "Sans chrono · chacun joue quand il veut", async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite({ genre, duree: d }); fermerJoueur(); }, i ? "" : "primary"]).concat([annuler]));
  }
  const champPseudoEc = () => `<label class="small" for="ec-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="ec-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireEc(type, genre) {
    const zone = $("ec-form"), creer = type === "creer"; let duree = 0, tournoi = genre === "tournoi";
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer une partie entre amis" : "Rejoindre un salon"}</h2><form id="ec-form-salon">
        ${creer ? `<p class="small" style="margin:0">Format</p><div class="bac-themes" id="ec-genre"><button type="button" data-v="duel" class="${tournoi ? "" : "on"}" aria-pressed="${!tournoi}">⚔️ Duel · 2 joueurs</button><button type="button" data-v="tournoi" class="${tournoi ? "on" : ""}" aria-pressed="${tournoi}">🏆 Mini-tournoi · 3 à 8</button></div>
          <p class="small" style="margin:0">Temps par joueur</p><div class="bac-themes" id="ec-temps">${TEMPS_EC.map(([d, lib]) => `<button type="button" data-v="${d}" class="${d ? "" : "on"}" aria-pressed="${!d}">${lib}</button>`).join("")}</div>`
          : `<label class="small" for="ec-champ-code">Code du duel ou du tournoi (6 caractères)</label><input class="champ" id="ec-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoEc()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer" : "Rejoindre"}</button></div><p class="small" id="ec-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    zone.querySelectorAll("#ec-temps button").forEach(b => b.addEventListener("click", () => { duree = Number(b.dataset.v); zone.querySelectorAll("#ec-temps button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    zone.querySelectorAll("#ec-genre button").forEach(b => b.addEventListener("click", () => { tournoi = b.dataset.v === "tournoi"; zone.querySelectorAll("#ec-genre button").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    $("ec-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("ec-champ-pseudo").value); if (!pseudo) { $("ec-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("ec-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("ec_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_duree: duree, p_genre: tournoi ? "tournoi" : "duel" }) : await API.rpc("ec_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_EC[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce salon."));
        if (creer) journalEc("salon_cree", { temps: duree, tournoi }); else if (!r.deja) journalEc("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirSalonEc(creer ? r.code : code, creer);
      } catch (e) { $("ec-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Salon : duel ou tournoi ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonEc(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("ec_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalEc("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirSalonEc(code, false, conv);
  }
  async function ouvrirSalonEc(code, vientDeCreer, conv) {
    ecDepuisAmis = true; quitterJeuPrincipal(); arreterEchecs();
    const S = salonEc = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, partie: null, vues: new Set() };
    tchatEc = { code: S.code, messages: [], dernier: 0, pret: false, charge: false, envoi: false, brouillon: "", minuterie: null };
    afficherEcran("echecs"); barreBac(false);
    $("ecran-echecs").innerHTML = `<span class="mode-badge echecs">Échecs</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirSalonEc(); if (salonEc === S) planifierSondeEc();
  }
  // D'une partie de tournoi à la page du tournoi (la partie continue côté serveur).
  function retourTournoiEc() { const S = salonEc; if (!S) return ouvrirEchecs(); S.partie = null; partieEc = null; clearInterval(ticEc); ticEc = null; vueEc = null; fermerConfirmation(); if (etatSalonEc) recevoirSalonEc(Object.assign({}, etatSalonEc, { partie: null }), true); rafraichirSalonEc(); }
  function planifierSondeEc() {
    clearTimeout(sondeEc); if (!salonEc) return; const S = salonEc;
    sondeEc = setTimeout(async () => { if (ecranCourant === "echecs" && !document.hidden) await rafraichirSalonEc(); if (salonEc === S) planifierSondeEc(); }, rythmeSonde(partieEcEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && salonEc && ecranCourant === "echecs") rafraichirSalonEc(); });
  async function rafraichirSalonEc() {
    const S = salonEc; if (!S) return; if (S.charge) { S.encore = true; return; } S.charge = true; S.encore = false; let g; const demande = S.partie;
    try { g = await API.rpc("ec_etat", { p_code: S.code, p_joueur: joueurDefi(), p_partie: demande }); }
    catch (e) {
      if (salonEc !== S) return;
      if (!etatSalonEc) { $("ecran-echecs").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="ec-reessayer">Réessayer</button></div></div>`; $("ec-reessayer").addEventListener("click", () => ouvrirSalonEc(S.code, S.vientDeCreer, S.conv)); }
      return;
    } finally { S.charge = false; }
    if (salonEc !== S) return; const encore = S.encore;
    if (ecranCourant === "echecs" && S.partie === demande) recevoirSalonEc(g);
    if (encore && salonEc === S) return rafraichirSalonEc();   // une autre partie a été demandée pendant l'appel
  }
  // sur : réponse à un coup ou à une action ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirSalonEc(g, sur) {
    const S = salonEc, el = $("ecran-echecs"); lienVivant(S);
    if (!g || !g.existe) {
      ECX.oublierSalon(profilDefi(), S.code); arreterEchecs(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Salon introuvable</h2><p>Ce lien ou ce code ne correspond à aucun duel ni à aucun tournoi. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="ec-retour">Retour aux échecs</button></div></div>`;
      $("ec-retour").addEventListener("click", () => ouvrirEchecs()); return;
    }
    if (g.membre && tchatEc && tchatActif()) { if (g.tchat > tchatEc.dernier) chargerTchatEc(g.tchat); else tchatEc.pret = true; }
    const p = g.partie, tournoi = g.genre === "tournoi", autre = g.membres.find(m => !m.moi);
    if (g.membre) { ECX.memoriserSalon(profilDefi(), { code: g.code, titre: tournoi ? g.nom : autre ? "Contre " + autre.pseudo : "Duel en attente", tournoi }); publierAvatarSiBesoin(g); }
    if (!p) {   // page du salon : salle d'attente, tournoi, ou salon dont on n'est pas membre
      if (partieEc) { partieEc = null; clearInterval(ticEc); ticEc = null; vueEc = null; }
      etatSalonEc = g; S.partie = null;
      // Tournoi au chrono : ma partie de la ronde s'ouvre d'office, une fois (le chrono va tourner).
      const T = g.tournoi, due = g.membre && T && !T.fini && g.duree ? T.parties.find(x => x.mienne && x.ouverte && x.gagnant === null && !S.vues.has(x.id)) : null;
      if (due) { S.vues.add(due.id); S.partie = due.id; rafraichirSalonEc(); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && $("ec-zone") && $("ec-zone").contains(a), sig = JSON.stringify([g.membres, g.membre, g.ouvert, g.tournoi, g.hote]);
      if (sig !== vueEc && !saisie) { vueEc = sig; rendreSalonEc(g); }
      return;
    }
    const P = partieEc, meme = P && P.mode === "salon" && P.id === p.id;
    // Réponse partie avant mon dernier coup, ou coup encore en route : on garde ce qui est à l'écran.
    if (!sur && meme && (P.envoi || nbCoupsEc(p.coups) < nbCoupsEc(P.coups))) return;
    etatSalonEc = g; vueEc = null; if (tournoi) { S.partie = p.id; S.vues.add(p.id); }
    const suivi = { id: p.id, moi: p.mon_camp, coups: p.coups, gagnant: p.gagnant, fin: p.fin, duree: g.duree, restes: p.restes, tourne: p.tourne, recu: performance.now(), depart: p.depart_dans != null ? performance.now() + p.depart_dans : null,
      ouvert: g.ouvert && p.ouverte, nulle: p.nulle, blanc: p.blanc, noir: p.noir, tournoi: !!p.tournoi, ronde: p.ronde };
    if (!meme) {
      partieEc = Object.assign({ mode: "salon", envoi: false, direct: p.gagnant == null, retourne: p.mon_camp === 1 }, suivi);
      if (p.gagnant == null && p.mon_camp != null) suivreXp("echecs", g.code + "-" + p.id);
      monterPlateauEc(); if (P && P.mode === "salon" && !tournoi) effetCh("tour");
      return;
    }
    const neuf = nbCoupsEc(p.coups) > nbCoupsEc(P.affiche || ""); Object.assign(P, suivi); if (neuf) { P.choisie = -1; P.promo = null; }
    poserPiecesEc(true); if (neuf && p.gagnant == null) sonCoupEc(monTourEc() ? 25 : 0);
    rendreEc();
  }
  async function appelSalonEc(nom, b, params) {
    const S = salonEc; if (!S) return null; if (b) b.disabled = true;
    try {
      const r = await API.rpc(nom, Object.assign({ p_code: S.code, p_joueur: joueurDefi() }, params || {})); if (salonEc !== S) return null;
      if (r && r.salon) recevoirSalonEc(r.salon, true); else if (r && r.ok) { vueEc = null; rafraichirSalonEc(); }
      if (!r || !r.ok) toastNav(RAISONS_EC[r && r.raison] || "Action impossible.");
      if (b && b.isConnected) b.disabled = false; return r;
    } catch (e) { toastNav("Connexion impossible."); if (b && b.isConnected) b.disabled = false; return null; }
  }
  const htmlInviterEc = (g, ouvert) => `<details ${ouvert ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
    <div class="linkbox" style="margin-top:8px"><input readonly value="${lienSalonEc(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
    <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="ec-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="ec-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>`;
  const resultatEc = (x) => x.gagnant === null ? (x.ouverte ? "en cours" : "à venir") : x.gagnant === 3 ? "annulée" : x.gagnant === 2 ? "½ – ½" : x.gagnant === 0 ? "1 – 0" : "0 – 1";
  const rangEc = (r) => r === 1 ? "1er" : r + "e", ptsEc = (p) => String(p).replace(".5", "½").replace(/^0½$/, "½");

  // La page du salon. Seule la zone du haut est redessinée quand l'état change : la discussion garde sa saisie.
  function rendreSalonEc(g) {
    const S = salonEc, el = $("ecran-echecs"), on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const hote = g.membres.find(m => m.hote) || g.membres[0], moi = g.membres.find(m => m.moi), T = g.tournoi, tournoi = g.genre === "tournoi", n = g.membres.length;
    if (!$("ec-zone") || S.coque !== g.membre) {
      S.coque = g.membre; barreBac(false);
      el.innerHTML = `${mentionVisiteur()}<div id="ec-zone"></div>${g.membre ? htmlTchatEc(false) + htmlSignalerEc() : ""}<div class="actions" style="margin-top:16px"><button class="lien-discret" id="ec-retour">${S.conv ? "Retour à la conversation" : "Retour aux échecs"}</button></div>`;
      on("ec-retour", quitterSalonEc); on("ec-signaler", choisirJoueurEc); brancherTchatEc(); window.scrollTo(0, 0);
    }
    // Qui peut lancer le tournoi : l'hôte ou, s'il n'est plus là, le premier arrivé des présents (le serveur le dit : « lance »).
    const lanceur = g.membres.find(m => m.lance) || hote, jeLance = g.hote || lanceur.moi, relais = jeLance && !g.hote ? `<p class="small" style="margin:8px 0 0">${esc(hote.pseudo)} n'est plus là : tu peux lancer le tournoi.</p>` : "";
    const z = $("ec-zone"), badge = `<span class="mode-badge echecs">${tournoi ? "Mini-tournoi d'échecs" : "Échecs"}</span>`; let h;
    if (!g.membre) {
      const plein = n >= g.max_membres;
      h = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${tournoi ? esc(g.nom) : `${esc(hote.pseudo)} te défie`}</h2>
        <p class="sous-ecran">${tournoi ? "Chacun rencontre tous les autres, puis le classement général départage tout le monde" : "Une partie d'échecs à deux"} · ${libTempsEc(g.duree)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert || plein ? `<div class="panel"><p style="margin:0">${RAISONS_EC[g.ouvert ? "complet" : "ferme"]}</p></div>` : `<div class="panel"><h2>${tournoi ? "Rejoindre le tournoi" : "Relever le défi"}</h2>
          ${tournoi && T && !T.fini ? `<p class="small" style="margin:0 0 8px">Un tournoi est en cours : tu pourras le regarder, et jouer le suivant.</p>` : ""}<form id="ec-form-rejoindre">${champPseudoEc()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${tournoi ? "Rejoindre" : "Jouer"}</button></div><p class="small" id="ec-err" role="alert" style="color:#c0392b"></p></form></div>`}`;
    } else if (!tournoi) {
      h = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? "En attente de ton adversaire" : "Ce duel est fermé"}</h2>
        <p class="sous-ecran">Code <strong id="ec-code">${esc(g.code)}</strong> · ${libTempsEc(g.duree)}</p>
        ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${S.conv ? "Le duel est dans la conversation : le premier qui le rejoint joue contre toi." : "La partie commence dès qu'un ami rejoint. Les couleurs sont tirées au sort."}</p>
          <p class="small" style="margin:6px 0 0">Tu peux quitter cet écran : ${g.duree ? "le chrono ne démarre qu'après le premier coup de chacun." : "la partie t'attend."}</p>${g.duree ? "" : htmlNotifAttente()}${htmlInviterEc(g, !S.conv)}</div>
        ${amisActif() && !S.conv ? `<div class="panel" id="ec-amis" data-jeu="echecs" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}`;
    } else if (!T) {
      h = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2><p class="sous-ecran">Code <strong id="ec-code">${esc(g.code)}</strong> · ${libTempsEc(g.duree)} · 3 à 8 joueurs</p>
        ${g.ouvert ? htmlAPrevenir(g.code) : ""}
        <div class="panel"><h2>${pluriel(n, "joueur")}</h2>${htmlJoueurs(g.membres)}
          ${!g.ouvert ? `<p style="margin:8px 0 0">${RAISONS_EC.ferme}</p>` : jeLance ? (n >= 3 ? `${relais}<div class="actions-fin"><button class="btn primary btn-large" id="ec-lancer">Lancer le tournoi à ${n}</button></div>` : `<p class="small" style="margin:8px 0 0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> Il faut au moins 3 joueurs pour lancer le tournoi.</p>`)
            : `<p class="small" style="margin:8px 0 0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${esc(lanceur.pseudo)} lance le tournoi quand tout le monde est là.</p>`}
          ${g.ouvert ? htmlInviterEc(g, !S.conv && n < 3) : ""}</div>
        <div class="panel"><h2>Comment ça marche</h2><ul class="ec-regles"><li>Chacun rencontre tous les autres une fois${n >= 3 ? ` : ${n * (n - 1) / 2} parties à ${n}` : ""}.</li><li>Victoire : 1 point. Nulle : ½ point. À égalité, le départage compte les points des adversaires battus.</li>
          <li>${g.duree ? `Au chrono (${libTempsEc(g.duree)}) : les parties d'une ronde se jouent en même temps, et les chronos partent 10 secondes après le début de la ronde. Restez connectés !` : "Sans chrono : toutes les parties sont ouvertes dès le départ, chacun joue quand il veut."}</li></ul></div>
        ${amisActif() && !S.conv && g.ouvert ? `<div class="panel" id="ec-amis" data-jeu="echecs" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}
        ${!g.hote ? `<div class="actions" style="margin-top:10px"><button class="lien-discret" id="ec-partir">Quitter ce tournoi</button></div>` : ""}`;
    } else {
      const mes = T.parties.filter(x => x.mienne), inscrit = T.classement.find(c => c.moi), faites = T.parties.filter(x => x.gagnant !== null).length, premiers = T.classement.filter(c => c.rang === 1);
      const ligneMoi = (x) => { const blanc = x.blanc === moi.pseudo, adv = blanc ? x.noir : x.blanc;
        const etat = x.gagnant !== null ? (x.gagnant === 3 ? "annulée" : x.gagnant === 2 ? "nulle" : (x.gagnant === 0) === blanc ? "gagnée ✓" : "perdue") + (x.fin === "forfait" ? " (forfait)" : x.fin === "temps" ? " (au temps)" : "")
          : !x.ouverte ? `ronde ${x.ronde} · à venir` : x.a_moi ? "à toi de jouer" : x.n ? `à ${esc(adv)} de jouer` : `à ${esc(adv)} de commencer`;
        return `<div class="amis-ligne"><div class="qui"><strong>Contre ${esc(adv)}</strong><span class="small">avec les ${blanc ? "blancs" : "noirs"} · ${etat}</span></div>${x.gagnant !== null ? `<button class="btn" data-voir="${x.id}">Revoir</button>` : x.ouverte ? `<button class="btn${x.a_moi ? " primary" : ""}" data-voir="${x.id}">${x.a_moi ? "Jouer" : "Ouvrir"}</button>` : ""}</div>`; };
      const table = `<table class="ec-classement"><thead><tr><th class="rang">#</th><th class="nom">Joueur</th><th>Pts</th><th title="Parties jouées">J</th><th title="Départage">Dép.</th></tr></thead><tbody>${T.classement.map(c =>
        `<tr class="${c.moi ? "moi" : ""}"><td class="rang">${c.rang}</td><td class="nom">${esc(c.pseudo)}${c.moi ? " (toi)" : ""}${c.forfait ? ` <small>forfait</small>` : ""}</td><td><b>${ptsEc(c.points)}</b></td><td>${c.joues}</td><td>${ptsEc(c.depart)}</td></tr>`).join("")}</tbody></table>`;
      const rondes = [...new Set(T.parties.map(x => x.ronde))], toutes = `<details class="ec-toutes"><summary class="small pli">Toutes les parties (${faites}/${T.parties.length})</summary>${rondes.map(r =>
        `<p class="small ec-ronde">Ronde ${r}</p>${T.parties.filter(x => x.ronde === r).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.blanc)} – ${esc(x.noir)}</strong><span class="small">${resultatEc(x)}${x.gagnant === null && x.ouverte ? ` · ${pluriel(x.n, "coup")}` : ""}</span></div>${x.ouverte ? `<button class="btn" data-voir="${x.id}">${x.gagnant === null ? "Regarder" : "Revoir"}</button>` : ""}</div>`).join("")}`).join("")}</details>`;
      if (T.fini) {
        const pod = T.classement.filter(c => c.rang <= 3).slice(0, 3), ordre = pod.length === 3 ? [pod[1], pod[0], pod[2]] : pod;
        h = `${badge}<h2 class="titre-ecran" style="margin-top:4px">Classement général</h2><p class="sous-ecran">${premiers.length === 1 && premiers[0].points > 0 ? `🏆 ${premiers[0].moi ? "Tu remportes" : esc(premiers[0].pseudo) + " remporte"} le tournoi n° ${T.numero} !` : `Tournoi n° ${T.numero} terminé`}${inscrit && !(premiers.length === 1 && inscrit.rang === 1) ? ` Tu finis ${rangEc(inscrit.rang)} sur ${T.classement.length}.` : ""}</p>
          <div class="ec-podium" aria-hidden="true">${ordre.map(c => `<div class="r${c.rang}"><span class="ec-podium-av">${htmlAvatarJoueur(g.membres.find(m => m.pseudo === c.pseudo) || c, 44, c.rang)}</span><b>${esc(c.pseudo)}</b><small>${ptsEc(c.points)} pt${c.points > 1 ? "s" : ""}</small><i>${c.rang}</i></div>`).join("")}</div>
          <div class="panel">${table}<p class="small" style="margin:8px 0 0">Pts : victoire 1, nulle ½. Dép. : départage (points des adversaires battus, la moitié pour une nulle).</p>${toutes}</div>
          <div class="actions-fin">${jeLance && g.ouvert ? (n >= 3 ? `${relais}<button class="btn primary btn-large" id="ec-lancer">Nouveau tournoi à ${n}</button>` : `<p class="small" style="margin:0">Il faut au moins 3 joueurs pour relancer un tournoi.</p>`) : g.ouvert ? `<p class="small" style="margin:0">${esc(lanceur.pseudo)} peut lancer un nouveau tournoi.</p>` : ""}${boutonDecouvrir()}</div>
          ${g.ouvert ? `<div class="panel">${htmlInviterEc(g, false)}</div>` : ""}${!g.hote ? `<div class="actions" style="margin-top:10px"><button class="lien-discret" id="ec-partir">Quitter ce salon</button></div>` : ""}`;
      } else {
        h = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2><p class="sous-ecran">${g.duree ? `Ronde ${T.ronde} sur ${T.rondes} · ${libTempsEc(g.duree)}` : `${faites} partie${faites > 1 ? "s" : ""} finie${faites > 1 ? "s" : ""} sur ${T.parties.length} · sans chrono`}</p>
          <div class="panel"><h2>Tes parties</h2>${inscrit ? (inscrit.forfait ? `<p class="small" style="margin:0">Tu as quitté ce tournoi : tes parties sont perdues par forfait.</p>` : mes.map(ligneMoi).join("")) : `<p class="small" style="margin:0">Tu es arrivé pendant le tournoi : regarde les parties, tu joueras le suivant.</p>`}</div>
          <div class="panel"><h2>Classement</h2>${table}${toutes}</div>
          <div class="actions" style="margin-top:10px;gap:18px">${inscrit && !inscrit.forfait ? `<button class="lien-discret" id="ec-forfait">Quitter le tournoi</button>` : ""}${g.hote ? `<button class="lien-discret" id="ec-clore">Terminer le tournoi maintenant</button>` : ""}</div>`;
      }
      // Fin du tournoi vue en direct : une fête pour le vainqueur, une seule fois.
      if (T.fini && S.suivi === T.numero && S.fete !== T.numero) { S.fete = T.numero; journalEc("tournoi_fini", { joueurs: T.classement.length, rang: inscrit ? inscrit.rang : null, temps: g.duree }); if (inscrit && inscrit.rang === 1 && inscrit.points > 0) { effetCh("victoire", [60, 40, 60, 40, 160]); confettis(); } }
      if (!T.fini) S.suivi = T.numero;
    }
    z.innerHTML = h;
    const partager = () => inviterParMessage(tournoi ? "tournoi" : "echecs", (moi || hote).pseudo, g.code, lienSalonEc(g.code), "ec-copie-ok", rythmeInvit(g.duree));
    on("ec-partager", partager); brancherAPrevenir(partager); brancherCopie(z);
    const za = $("ec-amis"); if (za) brancherAmisEnLigne(za);
    const f = $("ec-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("ec-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
      try { const r = await API.rpc("ec_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("ec-err").textContent = RAISONS_EC[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
        journalEc("salon_rejoint", {}); assurerProfilAmis(pseudo); vueEc = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonEc();
      } catch (e) { $("ec-err").textContent = "Connexion impossible."; bt.disabled = false; }
    });
    on("ec-lancer", async () => { debloquerSonCh(); const r = await appelSalonEc("ec_lancer", $("ec-lancer")); if (r && r.ok) journalEc("tournoi_lance", { joueurs: n, temps: g.duree }); });
    on("ec-forfait", () => confirmerDlg("Quitter le tournoi ?", "Toutes tes parties non finies sont perdues par forfait. Tu restes au classement.", () => appelSalonEc("ec_quitter", null)));
    on("ec-clore", () => confirmerDlg("Terminer le tournoi ?", "Les parties non finies sont annulées : elles ne comptent pas. Le classement est arrêté tel quel.", () => appelSalonEc("ec_clore", null)));
    on("ec-partir", async () => { const r = await appelSalonEc("ec_quitter", $("ec-partir")); if (r && r.ok) { ECX.oublierSalon(profilDefi(), g.code); quitterSalonEc(); } });
    z.querySelectorAll("[data-voir]").forEach(b => b.addEventListener("click", () => { debloquerSonCh(); S.partie = Number(b.dataset.voir); S.vues.add(S.partie); b.disabled = true; rafraichirSalonEc(); }));
  }

  // ---------- Seul, contre un robot ----------
  // niveau null : reprendre la partie gardée sur l'appareil. camp : 0 les blancs, 1 les noirs.
  function lancerSoloEc(niveau, camp) {
    arreterEchecs(); debloquerSonCh();
    const m = ECX.memoire(profilDefi()), solo = niveau ? { coups: "", niveau, moi: camp ? 1 : 0 } : m.solo; if (!solo) return rendreEcAccueil();
    if (ecranCourant !== "echecs") afficherEcran("echecs");
    if (niveau) journalEc("solo_debut", { niveau, camp: solo.moi });
    partieEc = { mode: "solo", coups: solo.coups, niveau: solo.niveau, moi: solo.moi, reflechit: false, direct: true, gagnant: null, fin: null, retourne: solo.moi === 1 };
    ECX.garderSolo(profilDefi(), { coups: solo.coups, niveau: solo.niveau, moi: solo.moi });
    monterPlateauEc(); tourRobotEc();
  }
  // Le robot réfléchit dans une tâche de fond (Worker) pour ne pas figer l'écran ; sans Worker, il réfléchit ici.
  function demanderRobotEc(coups, niveau) {
    return new Promise((ok) => {
      const ici = () => setTimeout(() => ok(ECX.choisir(coups, niveau)), 30);
      try {
        if (!robotEc) { const w = new Worker("echecs.js"); robotEc = { w, n: 0, attente: {} };
          w.onmessage = (ev) => { const f = robotEc.attente[ev.data.id]; delete robotEc.attente[ev.data.id]; if (f) f.ok(ev.data.coup); };
          w.onerror = () => { const l = Object.values(robotEc.attente); robotEc.attente = {}; robotEc.casse = true; l.forEach(f => f.ici()); }; }
        if (robotEc.casse) return ici();
        const id = ++robotEc.n; robotEc.attente[id] = { ok, ici }; robotEc.w.postMessage({ id, coups, niveau });
      } catch (e) { robotEc = { casse: true }; ici(); }
    });
  }
  async function tourRobotEc() {
    const P = partieEc, e = ECX.lire(P.coups); if (P.mode !== "solo" || e.fin || e.trait === P.moi) return;
    P.reflechit = true; rendreEc(); const coups = P.coups, t0 = Date.now(), c = await demanderRobotEc(coups, P.niveau);
    await pauseCh(Math.max(0, 700 - (Date.now() - t0)));   // un coup trop rapide serait difficile à suivre
    if (partieEc !== P || P.coups !== coups || !c) return;
    P.reflechit = false; jouerSoloEc(c);
  }
  function jouerSoloEc(uci) {
    const P = partieEc; P.coups = P.coups ? P.coups + " " + uci : uci; P.choisie = -1; P.promo = null; const e = ECX.lire(P.coups); poserPiecesEc(true);
    if (!e.fin) { ECX.garderSolo(profilDefi(), { coups: P.coups, niveau: P.niveau, moi: P.moi }); sonCoupEc(); }
    else finirSoloEc(e.gagnant === "nul" ? 2 : e.gagnant, e.fin);
    rendreEc(); if (!e.fin) tourRobotEc();
  }
  function finirSoloEc(gagnant, fin) {
    const P = partieEc; P.gagnant = gagnant; P.fin = fin; P.reflechit = false;
    const r = gagnant === 2 ? "nul" : gagnant === P.moi ? "gagne" : "perdu"; P.premiere = r === "gagne" && !((ECX.memoire(profilDefi()).bots[P.niveau] || [0])[0]);
    ECX.enregistrerPartie(profilDefi(), P.niveau, r); journalEc("solo_fin", { niveau: P.niveau, gagne: r === "gagne", nul: r === "nul", coups: nbCoupsEc(P.coups), fin });
  }
  // Reprendre son dernier coup (et la réponse du robot) : seulement contre un robot.
  function reprendreCoupEc() {
    const P = partieEc; if (!P || P.mode !== "solo" || !monTourEc()) return; const l = P.coups.split(" "); if (l.length < 2) return;
    P.coups = l.slice(0, -2).join(" "); P.choisie = -1; P.promo = null; P.affiche = null;
    ECX.garderSolo(profilDefi(), { coups: P.coups, niveau: P.niveau, moi: P.moi }); poserPiecesEc(false); rendreEc();
  }
  // Qui joue un camp : { pseudo, moi, robot, en_ligne, avatar… }.
  function joueurEc(camp) {
    const P = partieEc;
    if (P.mode === "solo") return camp === P.moi ? { pseudo: "Toi", moi: true, en_ligne: true } : { pseudo: ECX.robot(P.niveau).nom, robot: true, en_ligne: true };
    const nom = camp ? P.noir : P.blanc; return etatSalonEc.membres.find(m => m.pseudo === nom) || { pseudo: nom || "Joueur parti", en_ligne: false };
  }
  function sonCoupEc(vibration) {
    const e = ECX.lire(partieEc.coups); if (!e || !e.n) return; if (!SONS_CH.ecCoup) Object.assign(SONS_CH, SONS_EC);
    effetCh(e.echec ? "ecEchec" : /x/.test(e.san[e.n - 1]) ? "ecPrise" : "ecCoup", vibration || 0);
  }
  function monterPlateauEc() {
    const P = partieEc, el = $("ecran-echecs"), solo = P.mode === "solo"; barreBac(true);
    Object.assign(P, { affiche: null, clos: false, choisie: -1, promo: null, sig: {}, aide: ECX.memoire(profilDefi()).aide });
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge echecs">${solo ? `Robot n° ${P.niveau} · ligue ${ECX.LIGUES[ECX.robot(P.niveau).ligue].nom}` : P.tournoi ? `Tournoi · ronde ${P.ronde}` : "Duel d'échecs"}</span><span class="ch-entete-actions"><button class="btn-rouge" id="ec-quitter">Quitter</button></span></div>
      <div id="ec-haut"></div>
      <div class="ec-plateau"><div class="ec-damier" id="ec-damier"><div class="ec-cases" id="ec-cases"></div><div class="ec-pieces" id="ec-pieces"></div><p class="ec-dit hidden" id="ec-dit"></p><div class="ec-promo hidden" id="ec-promo"></div></div></div>
      <div id="ec-bas"></div>
      <p class="ec-msg" id="ec-msg" role="status" aria-live="polite"></p><div id="ec-offre"></div>
      <div class="ec-outils" id="ec-outils"></div>
      <div class="ec-coups" id="ec-coups" aria-label="Coups joués" tabindex="0"></div>
      <div id="ec-fin"></div>${solo ? "" : htmlTchatEc(true) + (P.moi != null ? htmlSignalerEc() : "")}`;
    $("ec-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : sortirPartieEc));
    if (!solo) { brancherTchatEc(); const s = $("ec-signaler"); if (s) s.addEventListener("click", choisirJoueurEc); }
    clearInterval(ticEc); ticEc = P.duree || !solo ? setInterval(() => { const d = !!(partieEc && partieEc.depart); horlogesEc(); if (d) rendreEc(); if (salonEc && partieEc) veillerLien(salonEc, partieEc.gagnant == null && ecranCourant === "echecs", "ec-msg"); }, 200) : null;
    dessinerCasesEc(); poserPiecesEc(false); rendreEc(); window.scrollTo(0, 0);
  }
  // Les 64 cases, dans l'ordre où on les voit : les blancs en bas, ou les noirs si le plateau est retourné.
  function dessinerCasesEc() {
    const P = partieEc, z = $("ec-cases"); let h = "";
    for (let i = 0; i < 64; i++) { const x = P.retourne ? 63 - i : i, c = x % 8, l = x >> 3;
      h += `<button type="button" data-x="${x}">${i % 8 === 0 ? `<span class="lg" aria-hidden="true">${8 - l}</span>` : ""}${i >= 56 ? `<span class="cl" aria-hidden="true">${"abcdefgh"[c]}</span>` : ""}</button>`; }
    z.innerHTML = h;
    z.querySelectorAll("button").forEach(b => { const x = Number(b.dataset.x); b.addEventListener("click", () => toucherCaseEc(x)); b.addEventListener("pointerdown", (ev) => debutGlisseEc(ev, x)); });
  }
  function placerPieceEc(el, x) { const P = partieEc, c = x % 8, l = x >> 3; el.dataset.x = x; el.style.transform = `translate(${(P.retourne ? 7 - c : c) * 100}%, ${(P.retourne ? 7 - l : l) * 100}%)`; }
  // Met les pièces à l'écran d'accord avec la partie. Un seul coup de plus que ce qui est affiché : la pièce glisse.
  function poserPiecesEc(anime) {
    const P = partieEc, z = $("ec-pieces"), e = ECX.lire(P.coups); if (!z || !e) return;
    const creer = (p, x) => { const el = document.createElement("i"); el.className = "ec-p"; el.dataset.p = p; el.innerHTML = svgPieceEc(p); placerPieceEc(el, x); z.appendChild(el); return el; };
    const ici = (x) => z.querySelector(`.ec-p[data-x="${x}"]`), oter = (el) => { el.removeAttribute("data-x"); el.classList.add("prise"); setTimeout(() => el.remove(), 200); };
    const suite = anime && P.affiche !== null && P.coups !== P.affiche && P.coups.startsWith(P.affiche) && nbCoupsEc(P.coups) === nbCoupsEc(P.affiche) + 1;
    if (!suite && P.coups !== P.affiche) { z.innerHTML = ""; e.cases.forEach((p, x) => { if (p) creer(p, x); }); }
    else if (suite) {
      const d = e.dernier, el = ici(d.de), pris = ici(d.a); if (pris) oter(pris);
      if (el) { placerPieceEc(el, d.a);
        if (el.dataset.p.toLowerCase() === "k" && Math.abs(d.a - d.de) === 2) { const tour = ici(d.a > d.de ? d.de + 3 : d.de - 4); if (tour) placerPieceEc(tour, d.a > d.de ? d.de + 1 : d.de - 1); } }
      for (let x = 0; x < 64; x++) { const veut = e.cases[x], a = ici(x);   // prise en passant, promotion, ou un écart imprévu
        if (a && !veut) oter(a); else if (a && a.dataset.p !== veut) { a.dataset.p = veut; a.innerHTML = svgPieceEc(veut); } else if (!a && veut) creer(veut, x); }
    }
    P.affiche = P.coups;
  }
  const tempsEc = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  // [moi, l'autre] : qui a déjà joué ? Le chrono part quand les deux l'ont fait (en tournoi, dès le début de la ronde).
  const dejaJoueEc = () => [partieEc.moi, 1 - partieEc.moi].map(c => !!partieEc.tournoi || nbCoupsEc(partieEc.coups) > c);
  function texteQuitterEc() { return texteQuitterDuel(partieEc.duree, dejaJoueEc(), joueurEc(1 - partieEc.moi).pseudo); }
  function horlogesEc() {
    const P = partieEc; if (!P || !P.restes) return;
    [0, 1].forEach(c => { const z = $("ec-h" + c); if (!z) return; const r = resteEc(c), txt = tempsEc(r); if (z.textContent !== txt) z.textContent = txt; z.classList.toggle("urgent", r < 20000 && P.gagnant == null); });
    // Début de ronde : le compte à rebours s'affiche dans le message ; à son terme, le serveur dit si le chrono tourne.
    if (P.depart && performance.now() >= P.depart) { P.depart = null; rafraichirSalonEc(); }
    // À zéro, c'est le serveur qui tranche : on lui demande tout de suite.
    if (P.gagnant == null && P.tourne && !P.envoi && !resteEc(ECX.lire(P.coups).trait) && Date.now() - (P.verifie || 0) > 800) { P.verifie = Date.now(); rafraichirSalonEc(); }
  }
  const LIB_FIN_EC = { mat: "par échec et mat", abandon: "par abandon", temps: "au temps", forfait: "par forfait" };
  const LIB_NULLE_EC = { pat: "Pat : aucun coup possible, sans être en échec.", materiel: "Plus assez de pièces pour faire mat.", cinquante: "50 coups sans prise ni coup de pion.", repetition: "La même position est revenue trois fois.", accord: "Nulle d'un commun accord.", temps: "Temps écoulé, mais l'adversaire n'avait plus que son roi." };
  // Change le contenu d'une zone seulement s'il a changé (l'écran est redessiné à chaque réponse du serveur).
  function majZoneEc(id, html) { const P = partieEc, z = $(id); if (!z || P.sig[id] === html) return false; P.sig[id] = html; z.innerHTML = html; return true; }
  function rendreEc() {
    const P = partieEc, e = P && ECX.lire(P.coups); if (!e || !$("ec-cases")) return;
    const solo = P.mode === "solo", fini = P.gagnant != null, enCours = !fini && !e.fin, aMoi = monTourEc(), joueur = P.moi != null, J = [joueurEc(0), joueurEc(1)], av = ECX.avantage(e);
    const carte = (camp) => { const x = J[camp], pr = e.prises[camp].slice().sort((a, b) => VALEUR_EC[b.toLowerCase()] - VALEUR_EC[a.toLowerCase()]), plus = camp ? -av : av;
      return `<div class="ec-joueur${enCours && e.trait === camp ? " actif" : ""}${x.en_ligne || x.moi ? "" : " absent"}"><span class="ch-perso">${x.robot ? avatarRobotEc(P.niveau, 36) : htmlAvatarJoueur(x, 36, camp)}</span>
        <span class="txt"><b><i class="ec-pastille ${camp ? "noir" : "blanc"}" aria-hidden="true"></i><span>${esc(x.pseudo)}</span></b><small><span>${camp ? "Noirs" : "Blancs"}${x.en_ligne || x.moi ? "" : " · absent"}</span><span class="ec-prises" aria-label="${pr.length ? `a pris ${pr.length} pièce${pr.length > 1 ? "s" : ""}` : ""}">${pr.map(p => svgPieceEc(p, "ec-mini")).join("")}</span>${plus > 0 ? `<span class="ec-plus">+${plus}</span>` : ""}</small></span>
        ${solo || P.tournoi || x.victoires == null ? "" : htmlScore(x)}${P.restes ? `<span class="ec-horloge" id="ec-h${camp}" aria-label="Temps restant"></span>` : ""}</div>`; };
    const enBas = P.retourne ? 1 : 0; majZoneEc("ec-haut", carte(1 - enBas)); majZoneEc("ec-bas", carte(enBas)); horlogesEc();
    // Cases : dernier coup, pièce choisie, coups possibles (points) et prises possibles (anneaux rouges) si l'aide est allumée.
    const cibles = {}; if (P.choisie >= 0 && aMoi) e.coups.forEach(c => { if (c.de === P.choisie) cibles[c.a] = c.prise ? "prise" : "cible"; });
    document.querySelectorAll("#ec-cases button").forEach(b => { const x = Number(b.dataset.x), p = e.cases[x], montre = P.aide && cibles[x];
      const cl = ((x % 8 + (x >> 3)) % 2 ? "f" : "c") + (e.dernier && (x === e.dernier.de || x === e.dernier.a) ? " dernier" : "") + (x === P.choisie ? " choisie" : "") + (montre ? " " + montre : "") + (e.echec && x === e.roi ? " echec" : "") + (aMoi && p && campEc(p) === P.moi ? " prenable" : "");
      if (b.className !== cl) b.className = cl;
      const lib = `${ECX.nomCase(x)}, ${p ? `${NOMS_PIECE_EC[p.toLowerCase()]} ${campEc(p) ? "noir" : "blanc"}` : "case vide"}${x === P.choisie ? ", choisie" : ""}${montre ? (montre === "prise" ? ", prise possible" : ", coup possible") : ""}`;
      if (b.getAttribute("aria-label") !== lib) b.setAttribute("aria-label", lib); });
    $("ec-damier").classList.toggle("a-toi", aMoi);
    const zp = $("ec-promo");
    if (P.promo && aMoi) { if (majZoneEc("ec-promo", `<div role="dialog" aria-label="Choisis la pièce de promotion"><p>Ton pion devient…</p><div>${"qrbn".split("").map(l => `<button type="button" data-promo="${l}" aria-label="${NOMS_PIECE_EC[l]}">${svgPieceEc(P.moi ? l : l.toUpperCase())}</button>`).join("")}</div><button type="button" class="lien-discret" data-promo="">Annuler</button></div>`))
        zp.querySelectorAll("[data-promo]").forEach(b => b.addEventListener("click", () => { const pr = P.promo; P.promo = null; if (b.dataset.promo && pr) jouerCoupEc(ECX.nomCase(pr.de) + ECX.nomCase(pr.a) + b.dataset.promo); else { P.choisie = -1; rendreEc(); } }));
      zp.classList.remove("hidden"); }
    else if (!zp.classList.contains("hidden")) { zp.classList.add("hidden"); P.sig["ec-promo"] = ""; zp.innerHTML = ""; }
    // Message
    const moi = joueur ? J[P.moi] : null, a = joueur ? J[1 - P.moi] : null, der = e.n ? e.san[e.n - 1] : "", attente = P.depart ? Math.max(0, Math.ceil((P.depart - performance.now()) / 1000)) : 0;
    const departDuel = P.duree && !P.tourne && !P.tournoi && !attente ? " Le chrono part après le premier coup de chacun." : "";
    const msg = !enCours ? "" : !joueur ? `${attente ? `La ronde commence dans ${attente} s. ` : ""}Aux ${e.trait ? "noirs" : "blancs"} de jouer (${J[e.trait].pseudo}).`
      : !solo && !P.ouvert ? "Ce salon est fermé : la partie ne peut plus continuer."
      : attente ? `La ronde commence dans ${attente} s. ${aMoi ? "Tu as les blancs : tu peux déjà jouer." : `${a.pseudo} a les blancs.`}`
      : aMoi ? `${e.echec ? "Échec ! " : ""}${e.n ? `${a.pseudo} a joué ${der}. À toi !` : "Tu as les blancs : à toi de commencer."}${departDuel}`
      : P.envoi ? "Coup envoyé…" : solo ? `${e.echec ? "Échec ! " : ""}${a.pseudo} réfléchit…`
      : a.en_ligne ? `${e.echec ? "Échec ! " : ""}À ${a.pseudo} de jouer…${departDuel}` : P.duree ? P.tourne || P.tournoi ? `${a.pseudo} est absent${P.tourne ? " : son chrono tourne." : "."}` : texteAbsentDuel(a.pseudo, dejaJoueEc()) : `À ${a.pseudo} de jouer. Tu peux quitter : la partie t'attend.`;
    const zm = $("ec-msg"); if (zm.textContent !== msg) zm.textContent = msg; zm.classList.toggle("hidden", !msg); zm.classList.toggle("echec", enCours && e.echec);
    // Proposition de nulle
    const actif = !solo && joueur && enCours && P.ouvert;
    if (majZoneEc("ec-offre", actif && P.nulle === 1 - P.moi ? `<div class="ec-offre"><p><strong>${esc(a.pseudo)}</strong> propose la nulle.</p><button class="btn primary" id="ec-nulle-oui">Accepter</button><button class="btn" id="ec-nulle-non">Refuser</button></div>` : actif && P.nulle === P.moi ? `<p class="ec-offre-note">Nulle proposée à ${esc(a.pseudo)}. Elle tombe si un coup est joué.</p>` : "")) {
      const oui = $("ec-nulle-oui"), non = $("ec-nulle-non");
      if (oui) oui.addEventListener("click", () => appelSalonEc("ec_nulle", oui, { p_partie: P.id, p_action: "accepter" })); if (non) non.addEventListener("click", () => appelSalonEc("ec_nulle", non, { p_partie: P.id, p_action: "refuser" })); }
    // Coups joués
    if (majZoneEc("ec-coups", e.n ? e.san.map((s, i) => `${i % 2 ? "" : `<span class="n">${i / 2 + 1}.</span>`}<b${i === e.n - 1 ? ' class="der"' : ""}>${esc(s)}</b>`).join("") : `<span class="n">Les coups joués s'affichent ici.</span>`)) { const zc = $("ec-coups"); zc.scrollLeft = zc.scrollWidth; }
    // Outils
    const outils = `<button type="button" class="ec-outil" id="ec-aide" aria-pressed="${P.aide}" title="Montrer où la pièce choisie peut aller, et ce qu'elle peut prendre"><span class="ec-inter" aria-hidden="true"></span>Coups possibles</button><button type="button" class="ec-outil" id="ec-tourner" aria-label="Retourner le plateau" title="Retourner le plateau">⇅</button>`
      + (solo && enCours ? `<button type="button" class="ec-outil" id="ec-reprise"${aMoi && e.n >= 2 ? "" : " disabled"}>↩ Reprendre mon coup</button><button type="button" class="ec-outil" id="ec-abandon">🏳 Abandonner</button>` : "")
      + (actif ? `<button type="button" class="ec-outil" id="ec-nulle"${P.nulle != null || P.envoi || e.n < 2 ? " disabled" : ""}>½ Proposer la nulle</button><button type="button" class="ec-outil" id="ec-abandon"${P.envoi ? " disabled" : ""}>🏳 Abandonner</button>` : "");
    if (majZoneEc("ec-outils", outils)) {
      $("ec-aide").addEventListener("click", () => { P.aide = !P.aide; ECX.reglerAide(profilDefi(), P.aide); journalEc("aide_coups", { allumee: P.aide }); rendreEc(); });
      $("ec-tourner").addEventListener("click", () => { P.retourne = !P.retourne; P.affiche = null; dessinerCasesEc(); poserPiecesEc(false); rendreEc(); });
      const rp = $("ec-reprise"), ab = $("ec-abandon"), nu = $("ec-nulle");
      if (rp) rp.addEventListener("click", reprendreCoupEc);
      if (nu) nu.addEventListener("click", () => appelSalonEc("ec_nulle", nu, { p_partie: P.id, p_action: "proposer" }));
      if (ab) ab.addEventListener("click", () => confirmerDlg("Abandonner la partie ?", `${a.pseudo} la gagne.`, () => { if (partieEc !== P) return; if (solo) { finirSoloEc(1 - P.moi, "abandon"); rendreEc(); } else appelSalonEc("ec_abandonner", null, { p_partie: P.id }); }));
    }
    if (fini) finEc();
  }
  function toucherCaseEc(x) {
    const P = partieEc; if (!P || P.promo || (P.glisse && Date.now() - P.glisse < 350)) return; debloquerSonCh();
    if (!monTourEc()) return;
    const p = ECX.lire(P.coups).cases[x], mienne = !!p && campEc(p) === P.moi;
    if (P.choisie >= 0 && x !== P.choisie && tenterCoupEc(P.choisie, x)) return;
    P.choisie = mienne && x !== P.choisie ? x : -1; rendreEc();
  }
  // Joue de → a si le coup est permis (la pièce de promotion est demandée d'abord). Renvoie false si le coup n'existe pas.
  function tenterCoupEc(de, a) {
    const P = partieEc, l = ECX.lire(P.coups).coups.filter(c => c.de === de && c.a === a); if (!l.length) return false;
    if (l.length > 1) { P.choisie = de; P.promo = { de, a }; rendreEc(); return true; }
    jouerCoupEc(l[0].uci); return true;
  }
  // Glisser une pièce jusqu'à sa case (souris ou doigt) : même effet que toucher la pièce, puis la case.
  function debutGlisseEc(ev, x) {
    const P = partieEc; if (!P || ev.button > 0 || P.promo || !monTourEc()) return;
    const p = ECX.lire(P.coups).cases[x]; if (!p || campEc(p) !== P.moi) return;
    glisseEc = { x, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, actif: false, el: document.querySelector(`#ec-pieces .ec-p[data-x="${x}"]`) };
  }
  window.addEventListener("pointermove", (ev) => {
    const G = glisseEc, P = partieEc; if (!G || ev.pointerId !== G.id || !P || !$("ec-damier")) return;
    if (!G.actif) { if (Math.hypot(ev.clientX - G.x0, ev.clientY - G.y0) < 8) return; G.actif = true; if (P.choisie !== G.x) { P.choisie = G.x; rendreEc(); } if (G.el) G.el.classList.add("tire"); }
    const r = $("ec-damier").getBoundingClientRect(), t = r.width / 8;
    if (G.el) G.el.style.transform = `translate(${ev.clientX - r.left - t / 2}px, ${ev.clientY - r.top - t * (ev.pointerType === "touch" ? 1.1 : 0.5)}px) scale(1.2)`;
  });
  function finGlisseEc(ev) {
    const G = glisseEc, P = partieEc; if (!G || ev.pointerId !== G.id) return; glisseEc = null; if (!G.actif || !P || !$("ec-damier")) return;
    const r = $("ec-damier").getBoundingClientRect(), c = Math.floor((ev.clientX - r.left) / (r.width / 8)), l = Math.floor((ev.clientY - r.top) / (r.height / 8));
    if (G.el) G.el.classList.remove("tire");
    P.glisse = Date.now();   // le « clic » qui suit le lâcher ne compte pas
    const cible = c >= 0 && c < 8 && l >= 0 && l < 8 ? (P.retourne ? 63 - (l * 8 + c) : l * 8 + c) : -1;
    if (G.el && G.el.isConnected) placerPieceEc(G.el, G.x);
    if (ev.type === "pointerup" && cible >= 0 && cible !== G.x && monTourEc() && tenterCoupEc(G.x, cible)) return;
    P.choisie = cible === G.x ? G.x : -1; rendreEc();
  }
  window.addEventListener("pointerup", finGlisseEc); window.addEventListener("pointercancel", finGlisseEc);
  async function jouerCoupEc(uci) {
    const P = partieEc; if (!P || !monTourEc() || !ECX.jouable(P.coups, uci)) return; debloquerSonCh();
    if (P.mode === "solo") return jouerSoloEc(uci);
    // La pièce bouge tout de suite ; mon chrono s'arrête à l'écran, le serveur donne ensuite le temps exact.
    const n = nbCoupsEc(P.coups), avant = P.coups, chrono = { restes: P.restes, recu: P.recu, tourne: P.tourne }; if (P.restes) { P.restes = [0, 1].map(resteEc); P.recu = performance.now(); P.tourne = false; }
    P.envoi = true; P.coups = avant ? avant + " " + uci : uci; P.choisie = -1; P.promo = null; poserPiecesEc(true); sonCoupEc(); rendreEc();
    let r = null; for (let essai = 0; essai < 3 && !r && partieEc === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc("ec_jouer", { p_code: salonEc.code, p_joueur: joueurDefi(), p_partie: P.id, p_n: n, p_coup: uci }); } catch (e) {} }
    if (partieEc !== P) return; P.envoi = false;
    // « retard » après un nouvel essai : le premier envoi était bien arrivé.
    if (r && r.salon) { if (!r.ok && r.raison !== "retard" && r.raison !== "pas_de_partie") toastNav("Coup refusé."); return recevoirSalonEc(r.salon, true); }
    // Rien n'est parti : mon temps continue de descendre depuis la dernière réponse du serveur.
    Object.assign(P, chrono); P.coups = avant; P.affiche = null; poserPiecesEc(false); rendreEc(); toastNav("Connexion impossible : ton coup n'est pas parti."); rafraichirSalonEc();
  }

  // Fin de partie : le plateau reste affiché ; le résultat vient dessous.
  function finEc() {
    const P = partieEc, z = $("ec-fin"), solo = P.mode === "solo", joueur = P.moi != null, J = [joueurEc(0), joueurEc(1)], nul = P.gagnant === 2, annulee = P.gagnant === 3, gagne = joueur && P.gagnant === P.moi;
    const titre = annulee ? "Partie annulée" : nul ? "Partie nulle" : gagne ? `🏆 Tu gagnes ${LIB_FIN_EC[P.fin] || ""} !` : `${esc(J[P.gagnant].pseudo)} gagne ${LIB_FIN_EC[P.fin] || ""}`;
    let sous = annulee ? "Le tournoi a été arrêté avant la fin de cette partie : elle ne compte pas." : nul ? LIB_NULLE_EC[P.fin] || "" : "", boutons;
    if (solo) {
      const m = ECX.memoire(profilDefi()), r = ECX.robot(P.niveau), suivant = P.niveau < ECX.NB_ROBOTS ? ECX.robot(P.niveau + 1) : null;
      sous += `${sous ? " " : ""}${P.premiere ? `${esc(r.nom)} est battu pour la première fois : ${m.battus} robot${m.battus > 1 ? "s" : ""} sur ${ECX.NB_ROBOTS}.` : `Contre ${esc(r.nom)} : ${bilanRobotEc(m.bots[P.niveau])}.`}${gagne && P.niveau === ECX.NB_ROBOTS ? " Tu as battu le plus fort de tous !" : ""}`;
      boutons = `${boutonsNiveauFin(gagne, `<button class="btn btn-large" data-robot="${P.niveau}">${gagne ? "Rejouer" : "Revanche"} contre ${esc(r.nom)}</button>`, suivant ? `<button class="btn btn-large" data-robot="${suivant.n}">Affronter ${esc(suivant.nom)} · n° ${suivant.n}</button>` : "")}${rangFin("ec-accueil", visiteurDefi ? "Choisir un autre robot" : "Autre robot")}`;
    } else if (P.tournoi) {
      boutons = `<button class="btn primary btn-large" id="ec-accueil">Retour au tournoi</button>`;
    } else {
      const m = etatSalonEc.membres.find(x => x.moi), a = etatSalonEc.membres.find(x => !x.moi) || { pseudo: "ton ami", victoires: 0 };
      if (m) sous += finDuel(m, a, m.nulles | 0);
      boutons = `${P.ouvert || etatSalonEc.ouvert ? zoneRv("echecs") : `<p class="small" style="margin:0">Ce duel est fermé.</p>`}<button class="btn btn-large" id="ec-accueil">${salonEc.conv ? "Retour à la conversation" : "Retour aux échecs"}</button>${boutonAutresJeux()}`;
    }
    const quitte = ["abandon", "forfait"].includes(P.fin) && !gagne && !nul;
    const xp = solo ? xpSeul("echecs", P, gagne, quitte) : joueur && !annulee ? xpAmi("echecs", etatSalonEc.code + "-" + P.id, gagne, quitte) : "";
    const html = `<div class="panel p4-resultat"><h2 id="ec-titre-fin" tabindex="-1">${titre}</h2><div class="sous-fin">${sous}</div>${xp}<div class="actions-fin">${boutons}</div>${boutonPlateau()}</div>`;
    if (z.dataset.sig !== html) { z.dataset.sig = html; z.innerHTML = html; brancherNav(z);
      z.querySelectorAll("[data-robot]").forEach(b => b.addEventListener("click", () => { const n = Number(b.dataset.robot); lancerSoloEc(n, n === P.niveau ? 1 - P.moi : P.moi); }));
      $("ec-accueil").addEventListener("click", () => solo ? ouvrirEchecs() : sortirPartieEc());
 }
    if (!solo) majRv("echecs");
    if (P.clos) return; P.clos = true; fermerConfirmation(); barreBac(false); clearInterval(ticEc); ticEc = null;
    if (!P.direct) return;   // partie rouverte après la fin : ni bruit ni trace
    if (!solo && joueur) journalEc("partie_finie", { gagne, nul, temps: P.duree, fin: P.fin, tournoi: P.tournoi, coups: nbCoupsEc(P.coups) });
    if (joueur) { effetCh(gagne ? "victoire" : nul || annulee ? "tour" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis(); }
    setTimeout(() => { if (partieEc !== P) return; const t = $("ec-titre-fin"); if (t) { t.focus({ preventScroll: true }); mettreEnAvant(z); } }, 900);
  }

  // ---------- Discussion du salon ----------
  function htmlTchatEc(enJeu) {
    if (!tchatEc || !tchatActif()) return "";
    return `<div class="${enJeu ? "" : "panel "}ch-tchat" id="ec-tchat">${enJeu ? "" : "<h2>Discussion</h2>"}
      <div class="ch-tchat-liste" id="ec-tchat-liste" role="log" aria-live="polite" aria-label="Discussion du salon" tabindex="0"></div>
      <form class="ch-tchat-form" id="ec-tchat-form"><input class="champ" id="ec-tchat-champ" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="${enJeu ? "Écrire à ton adversaire…" : "Écrire aux joueurs…"}" aria-label="Ton message aux joueurs du salon"><button class="btn primary" type="submit">Envoyer</button></form>
      <p class="small ch-tchat-note" id="ec-tchat-note" role="status">${NOTE_TCHAT}</p></div>`;
  }
  function brancherTchatEc() {
    const f = $("ec-tchat-form"), T = tchatEc; if (!f || !T) return;
    const champ = $("ec-tchat-champ"); champ.value = T.brouillon;
    champ.addEventListener("input", () => { T.brouillon = champ.value; });
    f.addEventListener("submit", (ev) => { ev.preventDefault(); direEc(); });
    rendreTchatEc(true);
  }
  function rendreTchatEc(enBas) {
    const l = $("ec-tchat-liste"), T = tchatEc; if (!l || !T) return;
    const colle = enBas || l.scrollHeight - l.scrollTop - l.clientHeight < 30;
    l.innerHTML = T.messages.length ? T.messages.map(m => `<p><b>${esc(m.pseudo)}${m.moi ? " (toi)" : ""}</b> ${esc(m.texte)}</p>`).join("") : `<p class="vide">Aucun message pour l'instant.</p>`;
    if (colle) l.scrollTop = l.scrollHeight;
  }
  function noteTchatEc(erreur) { const n = $("ec-tchat-note"); if (!n) return; n.textContent = erreur || NOTE_TCHAT; n.classList.toggle("err", !!erreur); }
  // jusqua : numéro du dernier message annoncé par le salon (ou celui qu'on vient d'envoyer).
  async function chargerTchatEc(jusqua) {
    const T = tchatEc; if (!T || T.charge) return;
    T.charge = true;
    try {
      const r = await API.rpc("ec_messages", { p_code: T.code, p_joueur: joueurDefi(), p_apres: T.dernier });
      if (tchatEc !== T || !r || !r.ok) return;
      const neufs = r.messages.filter(m => m.id > T.dernier), premiere = !T.pret;
      T.messages = T.messages.concat(neufs).slice(-60); T.dernier = Math.max(T.dernier, jusqua || 0, ...neufs.map(m => m.id)); T.pret = true;
      if (neufs.length) rendreTchatEc(neufs.some(m => m.moi));
      const autres = neufs.filter(m => !m.moi);   // les messages déjà là à l'arrivée ne sont pas annoncés
      if (!premiere && autres.length) { annoncerMessageEc(autres[autres.length - 1]); effetCh("reaction"); }
    } catch (e) {} finally { T.charge = false; }
  }
  // Pendant la partie, la discussion est sous le plateau : le dernier message reçu s'affiche 4,5 s en haut du plateau.
  function annoncerMessageEc(m) {
    const d = $("ec-dit"), T = tchatEc; if (!d || !T) return;
    d.innerHTML = `<b>${esc(m.pseudo)}</b> ${esc(m.texte)}`;
    d.classList.remove("hidden", "neuf"); void d.offsetWidth; d.classList.add("neuf");
    clearTimeout(T.minuterie); T.minuterie = setTimeout(() => { const e = $("ec-dit"); if (e) e.classList.add("hidden"); }, 4500);
  }
  async function direEc() {
    const T = tchatEc, champ = $("ec-tchat-champ"); if (!T || !champ || T.envoi) return;
    const texte = champ.value.replace(/\s+/g, " ").trim(); if (!texte) return;
    const bouton = () => document.querySelector("#ec-tchat-form button");
    T.envoi = true; bouton().disabled = true; debloquerSonCh();
    try {
      const r = await API.rpc("ec_dire", { p_code: T.code, p_joueur: joueurDefi(), p_texte: texte });
      if (tchatEc !== T) return;
      if (r && r.ok) { T.brouillon = ""; const c = $("ec-tchat-champ"); if (c) c.value = ""; noteTchatEc(""); await chargerTchatEc(r.id); }
      else noteTchatEc(RAISONS_TCHAT[r && r.raison] || "Message non envoyé.");
    } catch (e) { if (tchatEc === T) noteTchatEc("Connexion impossible : message non envoyé."); }
    finally { T.envoi = false; const b = bouton(); if (b) b.disabled = false; }
  }
  // Joueurs du salon qu'on peut signaler : les membres, et les auteurs de messages partis depuis.
  function ciblesSalonEc() {
    const g = etatSalonEc; if (!g || !g.membre) return [];
    const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "echecs", bloque: !!m.bloque } })), vus = new Set(g.membres.map(m => m.pseudo));
    (tchatEc ? tchatEc.messages : []).slice().reverse().forEach(m => { if (!m.moi && !vus.has(m.pseudo)) { vus.add(m.pseudo); l.push({ pseudo: m.pseudo, cible: { salon: g.code, message: m.id, jeu: "echecs" } }); } });
    return l;
  }
  function choisirJoueurEc() {
    const l = ciblesSalonEc();
    if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur dans ce salon.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
  const htmlSignalerEc = () => `<div class="actions" style="margin-top:10px"><button type="button" class="lien-discret" id="ec-signaler">Signaler ou bloquer un joueur</button></div>`;
