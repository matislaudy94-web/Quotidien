// Bataille (jeu de cartes) : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  // Les tests posent window.QuotidienBatailleAlea (tirages choisis, partie jouée sans pauses) et window.QuotidienBataillePaquet
  // (une fonction qui rend le paquet de la prochaine partie, déjà rangé).
  const aleaBt = () => (window.QuotidienBatailleAlea || Math.random)();
  const viteBt = () => !!(window.QuotidienBatailleAlea && window.QuotidienBatailleAlea.vite);
  const rapideBt = () => !!partieBt && partieBt.rythme === "rapide";
  const pauseBt = (ms) => pauseCh(viteBt() ? 15 : rapideBt() ? Math.max(40, ms * .2) : ms);
  const paquetBt = () => typeof window.QuotidienBataillePaquet === "function" ? window.QuotidienBataillePaquet() : null;
  function arreterBt() { if (partieBt) clearTimeout(partieBt.minuteur); partieBt = null; clearTimeout(sondeBt); sondeBt = null; tableBt = null; etatTableBt = null; vueBt = null; }
  // Les robots portent les noms que la tradition donne aux figures des cartes françaises.
  const ROBOTS_BT = ["Hector", "Lancelot", "Ogier", "Judith", "Rachel", "Argine", "Pallas", "César"];
  const RYTHMES_BT = [["main", "À la main"], ["auto", "Auto"], ["rapide", "Rapide"]];

  // Les cartes : le jeu dessiné pour Szpaki (mêmes symboles, mêmes couleurs), sans les deux cartes dorées de ce jeu-là.
  function svgCarteBt(c) {
    if (c == null) return svgCarteSz(null);
    const v = BTX.valeur(c), k = BTX.couleur(c), coul = coulSz(k);
    const coin = `<text x="${v === 10 ? 3.6 : 6.8}" y="19.5" font-size="${v === 10 ? 16.5 : 18}"${v === 10 ? ` letter-spacing="-1.6"` : ""} fill="${coul}">${LETTRE_SZ[v]}</text>${symbSz(k, 6.5, 23, 10.5)}`;
    return `<svg viewBox="0 0 60 84" aria-hidden="true"><rect x="1.5" y="1.5" width="57" height="81" rx="7" fill="#fffdf6" stroke="#22184f" stroke-width="1.6"/>
      ${v > 10 ? `<rect x="15" y="22" width="30" height="40" rx="6" fill="${FOND_FIG_SZ[v]}"/><text x="30" y="46" text-anchor="middle" font-size="24" fill="${coul}">${LETTRE_SZ[v]}</text>${symbSz(k, 24, 47.5, 12)}` : symbSz(k, 17, 30, 26)}
      ${coin}<g transform="rotate(180 30 42)">${coin}</g></svg>`;
  }
  // La couleur ne compte pas à la bataille : dans une phrase, une carte se dit par sa valeur (« Roi », « 10 », « As »).
  const valBt = (c) => BTX.VALEURS[BTX.valeur(c)];
  const tonBt = (c) => (BTX.valeur(c) === 12 ? "Ta " : "Ton ") + valBt(c), sonBt = (c) => (BTX.valeur(c) === 12 ? "sa " : "son ") + valBt(c);
  // « Bataille de Rois », « Bataille d'As », « Bataille de 9 ».
  const deBt = (c) => { const v = BTX.valeur(c); return v === 1 ? "d'As" : v > 10 ? `de ${valBt(c)}s` : `de ${valBt(c)}`; };
  // « toi et Hector », « Hector, Judith et Ogier ».
  const listeBt = (l) => { const n = l.map(j => j ? partieBt.noms[j] : "toi"); return n.length > 1 ? n.slice(0, -1).join(", ") + " et " + n[n.length - 1] : n[0] || ""; };
  const rangBt = (i) => i === 1 ? "1er" : i + "e";

  // ---------- Accueil du jeu : règles, réglages de la partie, historique ----------
  // depuisAmis : même règle que pour le puissance 4 (onglet allumé).
  function ouvrirBataille(depuisAmis) {
    if (typeof depuisAmis === "boolean") btDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterBt();
    if (!btOuvertTrace) { btOuvertTrace = true; journalBt("ouverture", {}); }
    afficherEcran("bataille"); rendreBtAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const bilanBt = (b) => b.parties ? `${pluriel(b.victoires, "victoire")} sur ${b.parties}` : "pas encore joué";
  const htmlReglesBt = () => `<ul class="bn-regles">
    <li>Toutes les cartes sont <strong>distribuées face cachée</strong>. Personne ne regarde son tas.</li>
    <li>En même temps, chacun <strong>retourne la carte du dessus</strong> de son tas. La <strong>plus forte</strong> ramasse toutes les cartes posées.</li>
    <li><strong>L'ordre des cartes</strong>, de la plus forte à la plus faible : As ${etiSz(0)}, Roi ${etiSz(25)}, Dame ${etiSz(37)}, Valet ${etiSz(49)}, puis 10, 9, 8… jusqu'au 2. La couleur ne compte pas.</li>
    <li><strong>Deux cartes égales : bataille !</strong> Les joueurs à égalité posent une carte <strong>face cachée</strong>, puis en retournent une autre. La plus forte ramasse tout, cartes cachées comprises. Encore égalité ? On recommence.</li>
    <li>Les cartes gagnées vont <strong>sous ton tas</strong>, sans être mélangées.</li>
    <li>Un joueur qui n'a <strong>plus de cartes</strong> est éliminé. Le <strong>dernier à avoir des cartes</strong> gagne la partie.</li>
    <li>C'est un <strong>jeu de hasard</strong> : personne ne choisit ses cartes, les robots non plus.</li></ul>`;
  function rendreBtAccueil() {
    const ec = BTX.memoire(profilDefi()), el = $("ecran-bataille"), r = ec.reglages, total = joueesBt(ec), rec = ec.records;
    const desc = { 32: "Du 7 à l'As : une partie rapide, de 2 à 5 minutes le plus souvent.", 52: "Le jeu entier : une partie longue. Le mode « Rapide » retourne les cartes à ta place." };
    const choix = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
    const jour = (t) => { try { return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); } catch (e) { return ""; } };
    const records = [rec.serie > 1 ? `${rec.serie} batailles d'affilée` : "", rec.courte ? `victoire la plus rapide : ${pluriel(rec.courte, "retournement")}` : "", rec.longue ? `partie la plus longue : ${pluriel(rec.longue, "retournement")}` : ""].filter(Boolean);
    barreBac(false);
    el.innerHTML = `${mentionVisiteurBt()}
      <span class="mode-badge bataille">Bataille</span><h2 class="titre-ecran" style="margin-top:4px">La plus forte carte ramasse tout</h2>
      <div class="sz-apercu" aria-hidden="true">${[[6, -2], [23, -1], [37, 0], [51, 1], [0, 2]].map(([c, i]) => `<span class="sz-carte" style="--i:${i}">${svgCarteBt(c)}</span>`).join("")}</div>
      <p class="sous-ecran">Chacun retourne une carte : la plus forte ramasse. Deux cartes égales ? Bataille ! Le dernier à avoir des cartes gagne.</p>${boutonRegles("bataille")}
      <div class="panel"><h2>${ec.solo ? "Ta partie t'attend" : "Contre les robots"}</h2>
        ${ec.solo ? `<p class="small" style="margin:0 0 4px">${ec.solo.E.jeu} cartes · ${ec.solo.noms.map((n, j) => ec.solo.E.elimines.includes(j) ? "" : `${j ? esc(n) : "toi"} ${ec.solo.E.tas[j].length}`).filter(Boolean).join(" · ")}</p><div class="actions-fin" style="margin:6px 0 14px"><button class="btn primary btn-large" id="bt-reprendre">Reprendre ma partie</button></div>` : ""}
        <p class="small" style="margin:0">Nombre de joueurs (toi et des robots 🤖)</p>${choix("bt-nb", [[1, "2 joueurs"], [2, "3 joueurs"], [3, "4 joueurs"]], r.adversaires)}
        <p class="small" style="margin:8px 0 0">Jeu de cartes</p>${choix("bt-jeu", BTX.JEUX.map(x => [x.id, x.nom]), r.jeu)}
        <p class="small" id="bt-desc" style="margin:4px 0 0">${desc[r.jeu]} <span id="bt-bilan">${r.jeu} cartes : ${bilanBt(ec.bilans[r.jeu])}.</span></p>
        <div class="actions-fin"><button class="btn ${ec.solo ? "" : "primary "}btn-large" id="bt-nouvelle">Nouvelle partie</button></div></div>
      <div class="panel"><h2>Entre amis</h2>
        <p class="small" style="margin:0">De 2 à 4 joueurs, chacun sur son téléphone : le serveur distribue les cartes, chacun retourne la sienne. On rejoue dès que tout le monde a touché « Rejouer » : la table compte les victoires.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="bt-creer">Créer une table</button><button class="btn" id="bt-rejoindre">J'ai un code</button></div></div></div>
      <div id="bt-form"></div>
      ${amisActif() ? `<div class="panel" id="bt-amis" data-jeu="bataille" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel" id="bt-tables"><h2>Mes tables</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-table="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel"><details id="bt-regles"${total || ec.solo ? "" : " open"}><summary class="pli">Les règles en bref</summary>${htmlReglesBt()}</details></div>
      ${ec.historique.length ? `<div class="panel"><details id="bt-historique"><summary class="pli">Historique · ${pluriel(total, "partie")}</summary>
        <p class="small" style="margin:0 0 6px">${BTX.JEUX.map(x => `${x.nom} : ${bilanBt(ec.bilans[x.id])}`).join(" · ")}</p>
        ${records.length ? `<p class="small" id="bt-records" style="margin:0 0 6px">Records : ${records.join(" · ")}.</p>` : ""}
        ${ec.historique.map(h => `<div class="sz-histo"><span class="quand">${jour(h.t)}</span><span class="quoi"><strong>${h.abandon ? "Abandon" : h.nul ? "Partie nulle" : h.gagnant === 0 ? "Victoire" : "Défaite"}</strong> · ${h.jeu} cartes · ${pluriel(h.tours, "retournement")} · ${pluriel(h.batailles, "bataille")}<br><span class="small">${h.rangs.map((j, i) => `${i + 1}. ${j ? esc(h.noms[j]) : "Toi"}`).join(" · ")}</span></span></div>`).join("")}</details></div>` : ""}`;
    const rep = $("bt-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloBt(true));
    const brancher = (id, f) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => { f(b.dataset.v); el.querySelectorAll(`#${id} button`).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    brancher("bt-nb", v => { BTX.reglerSolo(profilDefi(), { adversaires: Number(v) }); });
    brancher("bt-jeu", v => { const m = BTX.reglerSolo(profilDefi(), { jeu: Number(v) }); $("bt-desc").innerHTML = `${desc[v]} <span id="bt-bilan">${v} cartes : ${bilanBt(m.bilans[v])}.</span>`; });
    $("bt-creer").addEventListener("click", () => amis.profil ? choisirTableBt(o => defierAmis([], "bataille", null, o)) : formulaireBt("creer"));
    $("bt-rejoindre").addEventListener("click", () => formulaireBt("rejoindre"));
    el.querySelectorAll("[data-table]").forEach(b => b.addEventListener("click", () => ouvrirTableBt(b.dataset.table)));
    const za = $("bt-amis"); if (za) brancherAmisEnLigne(za);
    $("bt-nouvelle").addEventListener("click", () => BTX.memoire(profilDefi()).solo ? confirmerDlg("Commencer une nouvelle partie ?", "Ta partie en cours sera abandonnée.", () => lancerSoloBt(false)) : lancerSoloBt(false));
    brancherNav(el);
  }

  // ---------- La partie ----------
  // reprendre : la partie gardée sur l'appareil. Sinon une partie neuve, avec les réglages de l'accueil.
  function lancerSoloBt(reprendre) {
    arreterBt(); debloquerSonCh();
    const ec = BTX.memoire(profilDefi()); let solo = reprendre ? ec.solo : null, neuve = false;
    if (!solo) {
      const nb = ec.reglages.adversaires + 1, jeu = ec.reglages.jeu, libres = ROBOTS_BT.slice(), noms = ["Toi"];
      for (let i = 1; i < nb; i++) noms.push(libres.splice(Math.floor(Math.random() * libres.length), 1)[0]);
      solo = { noms, E: BTX.nouvelle({ nb, jeu, alea: aleaBt, paquet: paquetBt() }) }; neuve = true;
      journalBt("solo_debut", { cartes: jeu, joueurs: nb });
    }
    const P = partieBt = { mode: "solo", noms: solo.noms, E: solo.E, rythme: "main", anim: false, fini: false, abandon: false, suite: false, msg: null, aff: null, minuteur: null, rangs: null, tours: 0, batailles: 0, serie: 0, cartesMoi: 0, neuve };
    const E = P.E, enLice = E.lice && E.lice.includes(0);
    garderBt(); P.aff = affBt(E);
    afficherEcran("bataille"); monterBt();
    P.msg = neuve ? `Les cartes sont distribuées : ${E.tas[0].length} chacun${E.ecart.length ? `, ${pluriel(E.ecart.length, "carte")} ${E.ecart.length > 1 ? "écartées" : "écartée"}` : ""}. Retourne ta première carte !`
      : E.lice ? `Bataille en cours entre ${listeBt(E.lice)} : ${pluriel(E.pot.length, "carte")} en jeu.${enLice ? " À toi de retourner." : ""}` : "Ta partie reprend. Retourne ta carte !";
    rendreBt(); if (neuve) effetCh("pioche");
  }
  const garderBt = () => { const P = partieBt; BTX.garderSolo(profilDefi(), { noms: P.noms, E: P.E }); };
  // Ce que l'écran montre d'un état du moteur : la taille des tas, les cartes posées devant chacun (poses : { carte,
  // sous (ses cartes déjà posées dessous), neuve }), le nombre de cartes en jeu, les éliminés, ceux qui ont la plus forte carte.
  const affBt = (E) => ({ tailles: E.tas.map(t => t.length), poses: Array.from({ length: E.nb }, () => null), pot: E.pot.length, elimines: E.elimines.slice(), fortes: [], lice: E.lice ? E.lice.slice() : null, bosse: null });
  const pretBt = () => { const P = partieBt; return !!P && !P.fini && !P.anim && P.E.phase === "jeu"; };

  function monterBt() {
    const P = partieBt, el = $("ecran-bataille"); barreBac(true);
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge bataille" id="bt-titre"></span><span class="ch-entete-actions"><button class="btn-rouge" id="bt-quitter">Quitter</button></span></div>
      <div id="bt-fin"></div>
      <div class="bt-table" id="bt-table">
        <div class="bt-parts" id="bt-parts" role="img"></div>
        <div class="sz-tapis bt-tapis n${P.E.nb}" id="bt-tapis">
          <div class="bt-robots n${P.E.nb}" id="bt-robots"></div>
          <p class="bt-enjeu" id="bt-enjeu"></p>
          <div class="bt-moi" id="bt-moi"></div>
          <p class="bt-effet hidden" id="bt-effet" aria-hidden="true"></p>
        </div>
        <div class="bt-bas"><div class="bt-delai hidden" id="bt-delai" aria-hidden="true"><i></i></div><p class="sz-msg" id="bt-msg" role="status" aria-live="polite"></p>
          <div class="bt-commande"><button type="button" class="bt-montas" id="bt-montas"><span class="sz-carte" aria-hidden="true">${svgCarteBt(null)}</span><b data-tas="0"></b></button>
            <button type="button" class="btn primary btn-large" id="bt-retourner"></button></div>
          <div class="bac-themes bt-rythme" id="bt-rythme" role="group" aria-label="Rythme de la partie">${(P.mode === "table" ? RYTHMES_BT.slice(0, 2) : RYTHMES_BT).map(([v, lib]) => `<button type="button" data-v="${v}">${lib}</button>`).join("")}</div></div>
        <div class="ec-outils"><button type="button" class="ec-outil" id="bt-voir-regles" data-regles="bataille" aria-haspopup="dialog">📖 Règles</button><button type="button" class="ec-outil" id="bt-abandon">🏳 Abandonner</button></div>
      </div>`;
    $("bt-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : () => P.mode === "table" ? quitterTableBt() : ouvrirBataille()));
    // Mon tas et le bouton font la même chose : retourner ma carte. Pendant une partie automatique, ils me rendent la main.
    const geste = () => { if (partieBt !== P || P.fini) return; if (P.rythme !== "main") return reglerRythmeBt("main"); if (P.mode === "table") return P.anim && P.joueurs[0].auto ? reprendreTableBt() : retournerTableBt(); tourBt(); };
    $("bt-montas").addEventListener("click", geste); $("bt-retourner").addEventListener("click", geste);
    $("bt-rythme").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-v]"); if (b) reglerRythmeBt(b.dataset.v); });
    $("bt-abandon").addEventListener("click", () => P.mode === "table"
      ? confirmerDlg("Abandonner la partie ?", P.noms.length - P.aff.elimines.length > 2 ? "Tes cartes sont remises en jeu : le gagnant du prochain pli les ramasse." : "Ton adversaire gagne la partie.", () => { if (partieBt !== P || P.fini) return; appelTableBt("bt_abandonner"); })
      : confirmerDlg("Abandonner la partie ?", "Elle compte comme une défaite.", () => { if (partieBt !== P || P.fini) return; finirSoloBt(true); montrerFinBt(true); }));
    window.scrollTo(0, 0);
  }
  // « À la main » : je retourne chaque carte. « Auto » et « Rapide » : les cartes se retournent toutes seules.
  function reglerRythmeBt(v) {
    const P = partieBt; if (!P || P.fini || !RYTHMES_BT.some(x => x[0] === v) || (P.mode === "table" && v === "rapide")) return; debloquerSonCh();
    P.rythme = v; clearTimeout(P.minuteur); rendreBt(); planifierBt();
  }
  // Le prochain retournement d'une partie automatique. Une fenêtre ouverte (règles, « Quitter ») le fait attendre.
  function planifierBt() {
    const P = partieBt; if (P && P.mode === "table") return planifierTableBt();
    if (!P || P.fini || P.anim || P.rythme === "main" || P.E.phase !== "jeu") return;
    clearTimeout(P.minuteur);
    P.minuteur = setTimeout(() => { if (partieBt !== P || ecranCourant !== "bataille") return; if (document.querySelector("dialog[open]")) return planifierBt(); tourBt(); }, viteBt() ? 15 : P.rythme === "rapide" ? 90 : 520);
  }
  // Bandeau au milieu du tapis : « Bataille ! ».
  function effetBt(texte, classe) {
    const z = $("bt-effet"); if (!z) return;
    if (!texte) { z.classList.add("hidden"); return; }
    z.className = "bt-effet hidden" + (classe ? " " + classe : ""); z.textContent = texte; void z.offsetWidth; z.classList.remove("hidden");
  }
  function rendreBt() {
    const P = partieBt; if (!P || !$("bt-tapis")) return;
    const a = P.aff, E = P.E, T = P.mode === "table", nom = (j) => j || P.temoin ? esc(P.noms[j]) : "Toi", sorti = (j) => a.elimines.includes(j);
    $("bt-titre").textContent = `Bataille · ${E.jeu} cartes${T && P.numero > 1 ? ` · partie ${P.numero}` : ""}`;
    $("bt-table").dataset.anim = P.anim ? "1" : "0";   // un retournement est en cours de dessin (les tests attendent sa fin)
    // La barre des parts : qui tient combien de cartes (moi en jaune), et ce qui est en jeu au milieu.
    $("bt-parts").innerHTML = a.tailles.map((n, j) => n ? `<i class="j${j}" style="flex-grow:${n}"></i>` : "").join("") + (a.pot ? `<i class="pot" style="flex-grow:${a.pot}"></i>` : "");
    $("bt-parts").setAttribute("aria-label", a.tailles.map((n, j) => sorti(j) ? `${nom(j)} : hors jeu` : `${nom(j)} : ${pluriel(n, "carte")}`).join(", ") + (a.pot ? `, en jeu : ${pluriel(a.pot, "carte")}` : ""));
    // La carte posée devant un joueur : la plus forte est entourée, les autres s'éteignent.
    const pose = (j) => { const p = a.poses[j], forte = a.fortes.includes(j), faible = a.fortes.length > 0 && !forte;
      return `<span class="bt-pose${forte ? " forte" : faible ? " faible" : ""}" id="bt-pose-${j}">${p ? `${p.sous ? `<i class="bt-sous" aria-hidden="true"></i>` : ""}<span class="sz-carte${p.neuve ? " bt-neuve" : ""}" data-c="${p.carte}" role="img" aria-label="${nom(j)} : ${BTX.nomCarte(p.carte)}">${svgCarteBt(p.carte)}</span>${p.sous ? `<em class="bt-nb" data-posees="${j}" aria-label="${p.sous + 1} cartes posées">×${p.sous + 1}</em>` : ""}` : `<i class="bt-vide" aria-hidden="true"></i>`}</span>`; };
    // Autour du tapis : les robots, ou les amis de la table (leur personnage, « ✓ » quand ils ont touché « Retourner »,
    // « auto » quand le serveur retourne à leur place).
    const att = T && !P.fini ? attendusBt(P) : [];
    $("bt-robots").innerHTML = P.noms.map((n, j) => { if (!j) return ""; const m = T ? P.joueurs[j] : null;
      const marque = !m || !att.includes(j) ? "" : m.auto ? `<em class="bt-marque auto" data-marque="auto" role="img" aria-label="le serveur retourne ses cartes">auto</em>` : m.pret ? `<em class="bt-marque" data-marque="pret" role="img" aria-label="a retourné">✓</em>` : "";
      return `<div class="bt-place j${j}${sorti(j) ? " out" : ""}${a.bosse === j ? " bosse" : ""}${a.lice && a.lice.includes(j) ? " lice" : ""}${m && !m.en_ligne ? " absent" : ""}" id="bt-p-${j}" data-joueur="${j}">
        <span class="bt-qui">${m ? `<span class="bt-av">${htmlAvatarJoueur(m, 24, j)}</span>` : `<span class="ch-robot" aria-hidden="true">🤖</span>`}<span class="bt-nom">${esc(n)}</span></span>
        <span class="bt-tas" id="bt-tas-${j}">${sorti(j) ? `<span data-tas="${j}">${m && m.abandon ? "abandon" : "hors jeu"}</span>` : `<i class="dc-dos" aria-hidden="true"></i><b data-tas="${j}" aria-label="${pluriel(a.tailles[j], "carte")}">${a.tailles[j]}</b>${marque}`}</span>
        ${pose(j)}</div>`; }).join("");
    $("bt-enjeu").textContent = a.pot ? `En jeu : ${pluriel(a.pot, "carte")}` : "";
    $("bt-moi").innerHTML = pose(0);
    // Mon tas, le bouton, le rythme.
    const enLice = !a.lice || a.lice.includes(0), auto = P.rythme !== "main", tas = $("bt-montas"), b = $("bt-retourner");
    let lib = auto ? "⏸ Reprendre la main" : a.lice ? (enLice ? "Bataille ! Retourner" : "Voir la bataille") : "Retourner ma carte", bloque = P.fini;
    if (T) {
      // À une table : le bouton n'est actif que si mon retournement est attendu et pas encore donné.
      const aMoi = !P.temoin && att.includes(0), autres = att.filter(j => j && !P.joueurs[j].pret && !P.joueurs[j].auto);
      if (!auto) lib = sorti(0) || P.temoin ? "Tu regardes la partie" : !aMoi ? "Bataille en cours…" : P.pretMoi ? (autres.length > 1 ? "En attente des autres…" : autres.length ? `En attente de ${P.noms[autres[0]]}…` : "Les cartes arrivent…") : P.joueurs[0].auto ? "Reprendre la main" : a.lice ? "Bataille ! Retourner" : "Retourner ma carte";
      bloque = P.fini || (!auto && (!aMoi || P.pretMoi));
      // Le temps qui reste avant que le serveur retourne à la place de ceux qu'on attend encore.
      const zd = $("bt-delai"), montre = !P.fini && !P.anim && att.some(j => j ? !P.joueurs[j].auto && !P.joueurs[j].pret : !P.pretMoi), cle = montre ? P.coup + ":" + P.cleLimite : "";
      zd.classList.toggle("hidden", !montre);
      if (zd.dataset.cle !== cle) { zd.dataset.cle = cle; const i = zd.firstElementChild, reste = Math.max(0, P.limite - performance.now()); if (i.getAnimations) i.getAnimations().forEach(x => x.cancel());
        if (montre && i.animate) i.animate([{ width: Math.min(100, reste / 100) + "%" }, { width: "0%" }], { duration: Math.max(1, reste), fill: "forwards" }); }
    }
    tas.querySelector("b").textContent = a.tailles[0]; tas.classList.toggle("bosse", a.bosse === 0); tas.disabled = bloque;
    tas.setAttribute("aria-label", `Ton tas : ${pluriel(a.tailles[0], "carte")}. ${auto ? "Reprendre la main" : "Retourner ma carte"}`);
    if (b.textContent !== lib) b.textContent = lib;
    b.classList.toggle("primary", !auto); b.disabled = bloque;
    $("bt-rythme").querySelectorAll("button").forEach(x => { const on = x.dataset.v === P.rythme; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); });
    const msg = P.msg || "", zm = $("bt-msg"); if (zm.textContent !== msg) zm.textContent = msg;
    $("bt-abandon").disabled = P.fini || (T && (P.temoin || sorti(0)));
  }

  // Une carte vole d'un point à un autre (de : sa place relevée avant de redessiner). Sans animation si le système le demande, ni en partie rapide.
  function volBt(de, vers, c, ms) {
    const scene = $("bt-table");
    if (!scene || !de || !vers || !scene.animate || viteBt() || rapideBt() || matchMedia("(prefers-reduced-motion: reduce)").matches) return pauseBt(ms * .6);
    const s = scene.getBoundingClientRect(), a = de, b = vers.getBoundingClientRect(), l = 50, el = document.createElement("span");
    el.className = "sz-carte sz-vol"; el.style.setProperty("--lc", l + "px"); el.innerHTML = svgCarteBt(c);
    el.style.left = (a.left + a.width / 2 - s.left - l / 2) + "px"; el.style.top = (a.top + a.height / 2 - s.top - l * .7) + "px";
    scene.appendChild(el);
    const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
    return new Promise(fin => { let fait = false; const oter = () => { if (fait) return; fait = true; el.remove(); fin(); };
      try { const an = el.animate([{ transform: "translate(0, 0) rotate(-6deg) scale(1)" }, { transform: `translate(${dx}px, ${dy}px) rotate(6deg) scale(.55)`, opacity: .85 }], { duration: ms, easing: "cubic-bezier(.3, .7, .3, 1)", fill: "forwards" }); an.onfinish = oter; an.oncancel = oter; } catch (e) {}
      setTimeout(oter, ms + 80); });
  }
  // Un retournement, demandé par moi ou par la partie automatique : le moteur le joue, la partie est gardée, puis l'écran le montre.
  async function tourBt() {
    const P = partieBt; if (!pretBt()) return; debloquerSonCh(); clearTimeout(P.minuteur);
    const E = P.E, a = P.aff, evt = BTX.retourner(E); if (!evt) return;
    P.tours = E.tours; P.batailles = E.batailles; P.serie = E.plusLongue; P.cartesMoi = E.tas[0].length;
    // Je n'ai plus de cartes et des robots jouent encore : ils finissent la partie entre eux, sans rien montrer.
    if (E.phase === "jeu" && E.elimines.includes(0)) { P.suite = true; BTX.finir(E); }
    if (E.phase === "fin") finirSoloBt(false); else garderBt();
    P.anim = true;
    await montrerTourBt(P, a, evt);
    if (partieBt !== P || P.abandon) return;
    P.anim = false; effetBt(null);
    if (P.fini) return montrerFinBt(true);
    // L'écran rattrape le moteur : pendant une bataille, les cartes posées restent sur le tapis, celles des joueurs en bataille entourées.
    const b = affBt(E); if (E.lice) { b.poses = a.poses.map(p => p ? { carte: p.carte, sous: p.sous, neuve: false } : null); b.fortes = E.lice.slice(); } P.aff = b;
    rendreBt(); planifierBt();
  }
  async function montrerTourBt(P, a, evt) {
    const vivant = () => partieBt === P && ecranCourant === "bataille" && !P.abandon && !!$("bt-tapis");
    P.aff = a; a.fortes = [];
    // Un joueur en bataille n'a plus de carte : il la perd.
    if (evt.forfaits.length) {
      P.msg = evt.forfaits.map(j => j ? `${P.noms[j]} n'a plus de carte pour la bataille.` : "Tu n'as plus de carte pour la bataille.").join(" "); rendreBt(); effetCh("pas");
      await pauseBt(1000); if (!vivant()) return;
    }
    if (evt.joue.length) {
      // Les cartes arrivent sur le tapis (en bataille : une carte cachée dessous, puis la carte retournée).
      evt.joue.forEach(x => { const p = a.poses[x.j], n = x.cachee != null ? 2 : 1; a.tailles[x.j] -= n; a.pot += n; a.poses[x.j] = { carte: x.carte, sous: (p ? p.sous + 1 : 0) + n - 1, neuve: true }; });
      if (evt.bataille) P.msg = "Une carte cachée, puis une carte retournée…"; else P.msg = "";
      rendreBt(); effetCh("carte");
      await pauseBt(evt.bataille ? 620 : 360); if (!vivant()) return;
      a.poses.forEach(p => { if (p) p.neuve = false; }); a.fortes = evt.fortes.slice();
      const c = evt.joue.find(x => x.j === evt.fortes[0]).carte;
      if (evt.egalite) {
        a.lice = evt.fortes.slice();
        P.msg = `Bataille ${deBt(c)} entre ${listeBt(evt.fortes)} !${evt.fortes.includes(0) ? "" : " Tu attends la suite."}`; rendreBt();
        effetBt("Bataille !", "bataille"); effetCh("maison", evt.fortes.includes(0) ? 40 : 0);
        await pauseBt(1050); if (!vivant()) return;
      } else {
        const g = evt.gagnant, n = evt.butin.length;
        P.msg = g ? `${P.noms[g]} l'emporte avec ${sonBt(c)} et ramasse ${pluriel(n, "carte")}.` : `${tonBt(c)} l'emporte : tu ramasses ${pluriel(n, "carte")}.`; rendreBt();
        if (evt.bataille) effetBt(g ? `${P.noms[g]} gagne la bataille` : "Tu gagnes la bataille !", g ? "" : "bravo");
        effetCh(g ? "pas" : "sortie", !g && evt.bataille ? 25 : 0);
        await pauseBt(evt.bataille ? 1000 : 520); if (!vivant()) return;
      }
    } else if (evt.gagnant != null) {
      // Bataille finie faute de cartes : celui qui peut encore jouer ramasse.
      const g = evt.gagnant; P.msg = `Plus personne ne peut continuer la bataille contre ${g ? P.noms[g] + ", qui ramasse" : "toi : tu ramasses"} ${pluriel(evt.butin.length, "carte")}.`; rendreBt();
      effetCh(g ? "pas" : "sortie"); await pauseBt(1100); if (!vivant()) return;
    } else if (evt.reste) {
      P.msg = `Plus personne ne peut continuer la bataille : les ${evt.reste} cartes restent en jeu pour le prochain pli.`; a.poses = a.poses.map(() => null); a.fortes = []; a.lice = null; rendreBt();
      await pauseBt(1400); if (!vivant()) return;
    }
    if (evt.gagnant != null) { await ramasserBt(P, a, evt.gagnant, evt.butin.length); if (!vivant()) return; }
    // Un joueur sans carte quitte la table (moi : c'est la fin de ma partie, l'écran de fin le dit). « Hors jeu » : les
    // robots portent des prénoms d'hommes et de femmes, le mot ne s'accorde pas.
    const sortis = evt.elimines.filter(j => j && !a.elimines.includes(j));
    if (sortis.length && !P.fini) {
      sortis.forEach(j => a.elimines.push(j)); P.msg = `${listeBt(sortis)} ${sortis.length > 1 ? "n'ont" : "n'a"} plus de cartes : hors jeu.`; rendreBt(); effetCh("defaite");
      await pauseBt(1100);
    }
  }
  // Les cartes du tapis s'envolent vers le tas du gagnant, dont le compteur monte.
  async function ramasserBt(P, a, g, n) {
    const cible = g ? $("bt-tas-" + g) : $("bt-montas"), places = a.poses.map((p, j) => { const e = p && $("bt-pose-" + j); return p && e ? [p.carte, e.getBoundingClientRect()] : null; }).filter(Boolean);
    a.poses = a.poses.map(() => null); a.pot = 0; a.fortes = []; a.lice = null; rendreBt();
    await Promise.all(places.map(([c, r], i) => volBt(r, cible, c, 270 + i * 40)));
    if (partieBt !== P || P.abandon || !$("bt-tapis")) return;
    a.tailles[g] += n; a.bosse = g; rendreBt(); effetCh("pas"); await pauseBt(140); a.bosse = null;
  }
  // La partie est finie (quelqu'un a toutes les cartes, ou je n'en ai plus), ou je l'abandonne : elle entre dans le bilan et l'historique.
  function finirSoloBt(abandon) {
    const P = partieBt, E = P.E; if (P.fini) return; P.fini = true; P.abandon = !!abandon; clearTimeout(P.minuteur);
    if (abandon) { P.tours = E.tours; P.batailles = E.batailles; P.serie = E.plusLongue; P.cartesMoi = E.tas[0].length; }
    // Classement : après un abandon, je suis dernier de ceux qui jouaient encore.
    const c = BTX.classement(E); P.rangs = abandon ? c.filter(j => j !== 0 && !E.elimines.includes(j)).concat([0], c.filter(j => j !== 0 && E.elimines.includes(j))) : c;
    const gagnant = abandon || E.nul ? null : E.gagnant;
    BTX.enregistrerPartie(profilDefi(), { jeu: E.jeu, noms: P.noms, rangs: P.rangs, gagnant, tours: P.tours, batailles: P.batailles, serie: P.serie, abandon: !!abandon, nul: !abandon && E.nul });
    P.xp = xpSeul("bataille", P, gagnant === 0, abandon);
    journalBt("solo_fin", { cartes: E.jeu, joueurs: E.nb, gagne: gagnant === 0, rang: P.rangs.indexOf(0) + 1, tours: P.tours, batailles: P.batailles, fin: abandon ? "abandon" : E.limite ? "limite" : E.nul ? "nul" : "cartes" });
  }
  // Fin de la partie : le gagnant, le classement, ce qui s'est passé. direct : la partie vient de finir sous mes yeux (bruit, confettis).
  function montrerFinBt(direct) {
    const P = partieBt, E = P.E, z = $("bt-fin"), g = E.gagnant, gagne = !P.abandon && !E.nul && g === 0, nom = (j) => j ? esc(P.noms[j]) : "Toi";
    const total = BTX.paquet(E.jeu).length - E.ecart.length, rang = P.rangs.indexOf(0) + 1, mem = BTX.memoire(profilDefi());
    $("bt-table").classList.add("hidden"); $("bt-titre").textContent = "Partie terminée";
    const titre = P.abandon ? "Partie abandonnée" : gagne ? "🏆 Tu gagnes la partie !" : E.nul ? "Partie nulle" : `${nom(g)} gagne la partie`;
    const texte = P.abandon ? `Tu avais ${pluriel(P.cartesMoi, "carte")} sur ${total}.`
      : E.limite ? `La partie s'est arrêtée après ${E.tours} retournements : ${E.nul ? "les plus gros tas sont à égalité" : "le plus gros tas gagne"}.`
      : gagne ? `Tu as ramassé les ${total} cartes.` : E.nul ? "Plus personne n'a de carte : personne ne gagne."
      : E.nb > 2 ? `Tu n'as plus de cartes : tu finis ${rangBt(rang)} sur ${E.nb}.${P.suite ? " Les robots ont fini la partie entre eux." : ""}` : `${nom(g)} a ramassé les ${total} cartes.`;
    z.innerHTML = `<div class="panel p4-resultat"><h2 id="bt-titre-fin" tabindex="-1">${titre}</h2>
      <p id="bt-texte-fin">${texte}${E.nb > 2 && !P.abandon ? `<br>${P.rangs.map((j, i) => `${i + 1}. ${nom(j)}`).join(" · ")}` : ""}</p>
      <p class="bt-bilan" id="bt-stats">${pluriel(P.tours, "retournement")} · ${pluriel(P.batailles, "bataille")}${P.serie > 1 ? ` · ${P.serie} batailles d'affilée` : ""}</p>
      <p class="small" style="margin-top:6px">${E.jeu} cartes : ${bilanBt(mem.bilans[E.jeu])}</p>
      ${P.xp || ""}<div class="actions-fin"><button class="btn primary btn-large" id="bt-rejouer">Rejouer</button>${rangFin("bt-accueil", "Réglages et historique")}</div></div>`;
    brancherNav(z);
    $("bt-rejouer").addEventListener("click", () => lancerSoloBt(false)); $("bt-accueil").addEventListener("click", () => ouvrirBataille());
    window.scrollTo(0, 0); fermerConfirmation(); barreBac(false);
    if (!direct) return;
    if (!P.abandon) { effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis(); }
    setTimeout(() => { if (partieBt !== P) return; const t = $("bt-titre-fin"); if (t) t.focus({ preventScroll: true }); }, 400);
  }

  // ---------- Entre amis : une table de 2 à 4 ----------
  // Le serveur distribue et garde les cartes (fonctions bt_*, voir README). Chaque joueur attendu touche « Retourner » :
  // les cartes se retournent quand tous l'ont fait. Passé 10 secondes, le serveur retourne à la place des retardataires
  // (« auto »), jusqu'à ce qu'ils retouchent le bouton. On rejoue dès que tout le monde a touché « Rejouer » : la table compte les victoires de chacun.
  // À l'écran, les joueurs sont rangés à partir de moi (rang 0), dans l'ordre des sièges : le tapis sert aux deux modes.
  const lienTableBt = (code) => location.origin + location.pathname + "?bataille=" + code;
  const mentionVisiteurBt = () => visiteurBataille ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement à la bataille.</p>` : "";
  const tableBtEnCours = () => !!(partieBt && partieBt.mode === "table" && !partieBt.fini);

  // Le nombre de joueurs et le jeu de cartes d'une table, choisis en deux gestes avant de la créer. « suite » reçoit
  // { jeu, places }. places connu (les amis sont déjà choisis) : on ne demande que le jeu de cartes.
  function choisirTableBt(suite, places) {
    const annuler = ["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }];
    const cartes = (n) => vueJoueur("Quel jeu de cartes ?", `<p>32 cartes (du 7 à l'As) : une partie de quelques minutes. 52 cartes : une partie longue.</p>`,
      BTX.JEUX.map((x, i) => [x.nom, async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite({ jeu: x.id, places: n }); fermerJoueur(); }, i ? "" : "primary"]).concat([annuler]));
    if (places) return cartes(places);
    vueJoueur("Combien de joueurs ?", `<p>La partie commence dès que la table est pleine. Tu pourras aussi la lancer avant, dès que vous êtes deux.</p>`,
      [2, 3, 4].map((n, i) => [`${n} joueurs`, () => cartes(n), i ? "" : "primary"]).concat([annuler]));
  }
  const champPseudoBt = () => `<label class="small" for="bt-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="bt-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireBt(type) {
    const zone = $("bt-form"), creer = type === "creer"; let jeu = 32, places = 2;
    const choix = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer une table" : "Rejoindre une table"}</h2><form id="bt-form-table">
        ${creer ? `<p class="small" style="margin:0">Nombre de joueurs</p>${choix("bt-places", [[2, "2 joueurs"], [3, "3 joueurs"], [4, "4 joueurs"]], places)}<p class="small" style="margin:8px 0 0">Jeu de cartes</p>${choix("bt-cartes", BTX.JEUX.map(x => [x.id, x.nom]), jeu)}`
          : `<label class="small" for="bt-champ-code">Code de la table (6 caractères)</label><input class="champ" id="bt-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoBt()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer la table" : "Rejoindre"}</button></div><p class="small" id="bt-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    const brancher = (id, f) => zone.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => { f(Number(b.dataset.v)); zone.querySelectorAll(`#${id} button`).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    brancher("bt-places", v => { places = v; }); brancher("bt-cartes", v => { jeu = v; });
    $("bt-form-table").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("bt-champ-pseudo").value); if (!pseudo) { $("bt-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("bt-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("bt_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_jeu: jeu, p_places: places }) : await API.rpc("bt_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_BT[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre cette table."));
        if (creer) journalBt("salon_cree", { places, cartes: jeu }); else if (!r.deja) journalBt("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirTableBt(creer ? r.code : code, creer);
      } catch (e) { $("bt-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreTableBt(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("bt_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalBt("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirTableBt(code, false, conv);
  }
  async function ouvrirTableBt(code, vientDeCreer, conv) {
    btDepuisAmis = true; quitterJeuPrincipal(); arreterBt();
    const D = tableBt = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, charge: false };
    afficherEcran("bataille"); barreBac(false);
    $("ecran-bataille").innerHTML = `<span class="mode-badge bataille">Bataille</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement de la table…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirTableBt(); if (tableBt === D) planifierSondeBt();
  }
  function planifierSondeBt() {
    clearTimeout(sondeBt); if (!tableBt) return; const D = tableBt;
    sondeBt = setTimeout(async () => { if (ecranCourant === "bataille" && !document.hidden) await rafraichirTableBt(); if (tableBt === D) planifierSondeBt(); }, rythmeSonde(tableBtEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tableBt && ecranCourant === "bataille") rafraichirTableBt(); });
  async function rafraichirTableBt() {
    const D = tableBt; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("bt_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (tableBt !== D) return;
      if (!etatTableBt) { $("ecran-bataille").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="bt-reessayer">Réessayer</button></div></div>`; $("bt-reessayer").addEventListener("click", () => ouvrirTableBt(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (tableBt === D && ecranCourant === "bataille") recevoirTableBt(g);
  }
  // sur : réponse à un retournement, à un abandon ou à une revanche ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirTableBt(g, sur) {
    const el = $("ecran-bataille");
    if (!g || !g.existe) {
      BTX.oublierSalon(profilDefi(), tableBt.code); arreterBt(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Table introuvable</h2><p>Ce lien ou ce code ne correspond à aucune table. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="bt-retour">Retour à la bataille</button></div></div>`;
      $("bt-retour").addEventListener("click", () => ouvrirBataille()); return;
    }
    const p = g.partie;
    if (!p) {   // salle d'attente, ou table dont on n'est pas joueur
      etatTableBt = g; if (g.membre) { BTX.memoriserSalon(profilDefi(), { code: g.code, titre: "Table en attente" }); publierAvatarSiBesoin(g); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres.map(m => [m.pseudo, m.en_ligne]), g.membre, g.ouvert, g.en_cours]);
      if (sig !== vueBt && !saisie) { vueBt = sig; if (partieBt) clearTimeout(partieBt.minuteur); partieBt = null; rendreAttenteBt(g); }
      return;
    }
    const P = partieBt && partieBt.mode === "table" ? partieBt : null, meme = !!P && P.numero === p.numero;
    // Réponse partie avant ma dernière action, ou action encore en route : on garde ce qui est à l'écran.
    if (!sur && P && (P.envoi || p.numero < P.numero || (meme && p.coup < P.coup))) return;
    etatTableBt = g; vueBt = null; publierAvatarSiBesoin(g);
    if (!meme) return monterTableBt(g);
    P.recu = g; if (!P.anim) suivreTableBt();
  }

  function rendreAttenteBt(g) {
    const el = $("ecran-bataille"), hote = g.membres.find(m => m.hote) || g.membres[0], nb = g.membres.length, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="bt-retour">${tableBt.conv ? "Retour à la conversation" : "Retour à la bataille"}</button></div>`;
    barreBac(false);
    if (!g.membre) {
      const raison = !g.ouvert ? "ferme" : nb >= g.max_membres ? "complet" : g.en_cours ? "en_cours" : null;
      el.innerHTML = `${mentionVisiteurBt()}<span class="mode-badge bataille">Bataille</span><h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à sa table</h2>
        <p class="sous-ecran">Une bataille à ${g.max_membres} · ${g.jeu} cartes.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_BT[raison]}</p></div>` : `<div class="panel"><h2>S'asseoir à la table</h2><form id="bt-form-rejoindre">${champPseudoBt()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="bt-err" role="alert" style="color:#c0392b"></p></form></div>`}${retour}`;
      const f = $("bt-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("bt-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("bt_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("bt-err").textContent = RAISONS_BT[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalBt("salon_rejoint", {}); assurerProfilAmis(pseudo); vueBt = null; if (document.activeElement) document.activeElement.blur(); rafraichirTableBt();
        } catch (e) { $("bt-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("bt-retour", quitterTableBt); return;
    }
    el.innerHTML = `${mentionVisiteurBt()}<span class="mode-badge bataille">Bataille</span><h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? `En attente des joueurs (${nb}/${g.max_membres})` : "Cette table est fermée"}</h2>
      <p class="sous-ecran">Code <strong id="bt-code">${esc(g.code)}</strong> · ${g.jeu} cartes</p>
      <div class="panel">${htmlJoueurs(g.membres)}${g.ouvert && g.hote && nb >= 2 ? `<div class="actions-fin"><button class="btn primary btn-large" id="bt-demarrer">Commencer à ${nb}</button></div>` : ""}</div>
      ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${nb >= 2 && !g.hote ? `La partie commence quand la table est pleine, ou quand ${esc(hote.pseudo)} la lance.` : tableBt.conv ? "La table est dans la conversation : la partie commence dès qu'elle est pleine." : "La partie commence dès que la table est pleine."}</p>
        <p class="small" style="margin:6px 0 0">Reste sur cet écran : la partie démarre dès que la table est pleine, et chacun a 10 secondes pour retourner sa carte.</p>
        <details ${tableBt.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienTableBt(g.code)}" aria-label="Lien de la table"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="bt-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="bt-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
      ${amisActif() && !tableBt.conv ? `<div class="panel" id="bt-amis" data-jeu="bataille" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
    const partager = async () => {
      const texte = `🃏 BATAILLE — ${(g.membres.find(m => m.moi) || hote).pseudo} t'invite à sa table (${g.max_membres} joueurs, ${g.jeu} cartes).\nCode : ${g.code}\n${lienTableBt(g.code)}`;
      try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
      const c = $("bt-copie-ok"); if (c) c.classList.remove("hidden");
    };
    on("bt-partager", partager); brancherAPrevenir(partager); on("bt-retour", quitterTableBt);
    on("bt-demarrer", () => { debloquerSonCh(); appelTableBt("bt_demarrer", $("bt-demarrer")); });
    const za = $("bt-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el);
  }

  // Les joueurs de la partie, rangés à partir de moi, avec ce que le serveur dit d'eux (cartes, prêt, auto, présence).
  function majJoueursBt(P, g) {
    P.joueurs = P.sieges.map((s, j) => g.membres.find(m => m.siege === s) || P.joueurs[j]);
    P.pretMoi = !P.temoin && !!P.joueurs[0].pret;
    const p = g.partie; P.tours = p.tours; P.batailles = p.batailles;
    // L'heure limite du retournement : elle ne bouge que si le serveur en donne une autre (nouveau pli, joueur qui reprend la main).
    if (p.reste_ms != null) { const lim = performance.now() + p.reste_ms; if (P.coupLimite !== p.coup || Math.abs(lim - P.limite) > 1500) { P.limite = lim; P.coupLimite = p.coup; P.cleLimite++; } }
  }
  const affTableBt = (P, g) => { const p = g.partie; return { tailles: P.joueurs.map(m => m.cartes || 0), poses: P.joueurs.map(() => null), pot: p.pot, elimines: P.rangs(p.sortis), fortes: [], lice: p.lice.length ? P.rangs(p.lice) : null, bosse: null }; };
  // Ce que le serveur dit d'un retournement, traduit pour l'écran : les sièges deviennent des rangs.
  const evtTableBt = (P, d) => ({ bataille: d.bataille, joue: d.joue.map(x => ({ j: P.rang(x.j), carte: x.carte, cachee: x.cachee ? -1 : null })).filter(x => x.j >= 0).sort((x, y) => x.j - y.j), forfaits: P.rangs(d.forfaits), fortes: P.rangs(d.fortes),
    egalite: d.egalite, gagnant: d.gagnant == null ? null : P.rang(d.gagnant), butin: { length: d.butin }, reste: d.reste, elimines: P.rangs(d.elimines) });

  // Une partie arrive à l'écran : la première, la revanche, ou celle qu'on retrouve en rouvrant la table.
  function monterTableBt(g) {
    const p = g.partie, anc = partieBt && partieBt.mode === "table" ? partieBt : null; if (partieBt) clearTimeout(partieBt.minuteur);
    const J = g.membres.filter(m => m.joue), k = J.findIndex(m => m.moi), n = J.length, ordre = J.map((_, i) => J[(Math.max(k, 0) + i) % n]);
    BTX.memoriserSalon(profilDefi(), { code: g.code, titre: "Avec " + (g.membres.filter(m => !m.moi).map(m => m.pseudo).join(", ") || "des amis") });
    const P = partieBt = { mode: "table", numero: p.numero, coup: p.coup, sieges: ordre.map(m => m.siege), joueurs: ordre, noms: ordre.map(m => m.pseudo), temoin: k < 0, E: { nb: n, jeu: g.jeu, phase: "jeu" },
      rythme: "main", anim: false, fini: p.gagnant != null, abandon: false, msg: null, aff: null, minuteur: null, envoi: false, reprise: false, pretMoi: false, recu: null, direct: p.gagnant == null, clos: false, tours: p.tours, batailles: p.batailles,
      limite: 0, coupLimite: -1, cleLimite: 0, sig: "" };
    // Un siège, une liste de sièges : leur rang à l'écran (moi : 0), dans l'ordre de l'écran.
    P.rang = (siege) => P.sieges.indexOf(siege); P.rangs = (l) => (l || []).map(P.rang).filter(j => j >= 0).sort((x, y) => x - y);
    majJoueursBt(P, g); P.aff = affTableBt(P, g); if (!P.fini && !P.temoin) suivreXp("bataille", g.code + "-" + p.numero);
    monterBt();
    if (P.fini) { rendreBt(); return montrerFinTableBt(false); }
    const a = P.aff;
    P.msg = a.elimines.includes(0) ? "Tu n'as plus de cartes : tu regardes la fin de la partie."
      : !p.coup ? `Les cartes sont distribuées : ${a.tailles[0]} chacun${p.ecart ? `, ${pluriel(p.ecart, "carte")} ${p.ecart > 1 ? "écartées" : "écartée"}` : ""}. Retourne ta première carte !`
      : a.lice ? `Bataille en cours entre ${listeBt(a.lice)} : ${pluriel(a.pot, "carte")} en jeu.${a.lice.includes(0) ? " À toi de retourner." : ""}` : "La partie continue. Retourne ta carte !";
    rendreBt(); if (anc || !p.coup) effetCh("pioche"); planifierTableBt();
  }
  // Le dernier état reçu du serveur passe à l'écran. Un seul retournement d'écart : on le montre carte par carte.
  // Davantage (le téléphone était ailleurs) : l'écran saute à l'état du serveur.
  async function suivreTableBt() {
    const P = partieBt; if (!P || P.mode !== "table" || P.anim || !P.recu) return;
    const g = P.recu, p = g.partie, d = p.dernier, avant = P.coup, a = P.aff; P.recu = null;
    majJoueursBt(P, g);
    if (p.coup === avant) {   // rien de neuf sur le tapis : seulement qui est prêt, qui est là
      // (Si le serveur ne compte pas comme l'écran, c'est lui qui a raison : les cartes posées restent, le reste est repris.)
      const b = affTableBt(P, g), compte = (x) => JSON.stringify([x.tailles, x.pot, x.elimines, x.lice]);
      if (compte(b) !== compte(a)) { if (b.lice && a.lice) { b.poses = a.poses; b.fortes = a.fortes; } P.aff = b; P.sig = ""; }
      const sig = JSON.stringify([P.joueurs.map(m => [m.pret, m.auto, m.en_ligne]), P.cleLimite]);
      if (sig !== P.sig) { P.sig = sig; rendreBt(); }
      if (p.gagnant != null && !P.fini) { P.fini = true; montrerFinTableBt(true); } else if (P.fini) montrerFinTableBt(false);
      return planifierTableBt();
    }
    P.coup = p.coup; P.sig = ""; clearTimeout(P.minuteur);
    const dedans = !a.elimines.includes(0), fin = p.gagnant != null, suivi = p.coup === avant + 1 && d && d.coup === p.coup && !document.hidden;
    if (fin) P.fini = true;
    if (suivi) {
      P.anim = true;
      if (d.abandon != null) await montrerAbandonBt(P, a, d); else await montrerTourBt(P, a, evtTableBt(P, d));
      if (partieBt !== P) return;
      P.anim = false; effetBt(null);
    }
    // L'écran rattrape le serveur : pendant une bataille, les cartes posées restent sur le tapis, celles des joueurs en bataille entourées.
    const b = affTableBt(P, g);
    if (b.lice && suivi && d.abandon == null) { b.poses = a.poses.map(p2 => p2 ? { carte: p2.carte, sous: p2.sous, neuve: false } : null); b.fortes = b.lice.slice(); }
    P.aff = b;
    if (fin) return montrerFinTableBt(true);
    if (!suivi) P.msg = b.lice ? `Bataille en cours entre ${listeBt(b.lice)} : ${pluriel(b.pot, "carte")} en jeu.` : "La partie continue.";
    if (b.elimines.includes(0)) { if (dedans || !suivi) P.msg = P.joueurs[0].abandon ? "Tu as abandonné : tu peux regarder la fin de la partie." : "Tu n'as plus de cartes : tu regardes la fin de la partie."; }
    else if (P.joueurs[0].auto && P.rythme === "main") P.msg = "Le serveur retourne tes cartes à ta place. Touche « Reprendre la main » pour les retourner toi-même.";
    rendreBt();
    if (P.recu) return suivreTableBt();   // un autre état est arrivé pendant le dessin
    planifierTableBt();
  }
  // Un joueur abandonne : il sort du jeu, ses cartes sont remises en jeu.
  async function montrerAbandonBt(P, a, d) {
    const j = P.rang(d.abandon); if (j < 0) return;
    a.tailles[j] = 0; a.pot += d.cartes; if (!a.elimines.includes(j)) a.elimines.push(j);
    if (a.lice) { a.lice = a.lice.filter(x => x !== j); a.fortes = a.fortes.filter(x => x !== j); if (!a.lice.length) a.lice = null; }
    P.msg = `${j ? P.noms[j] + " abandonne" : "Tu abandonnes"}${d.fin || !d.cartes ? "." : ` : ${d.cartes > 1 ? `${j ? "ses" : "tes"} ${d.cartes} cartes sont remises` : `${j ? "sa" : "ta"} carte est remise`} en jeu.`}`;
    rendreBt(); effetCh("defaite"); await pauseBt(d.fin ? 700 : 1300);
  }
  // En rythme « Auto », le téléphone touche « Retourner » à ma place dès que mon retournement est attendu.
  function planifierTableBt() {
    const P = partieBt; if (!P || P.mode !== "table" || P.fini || P.anim || P.envoi || P.pretMoi || P.temoin || P.rythme !== "auto" || !attendusBt(P).includes(0)) return;
    clearTimeout(P.minuteur);
    P.minuteur = setTimeout(() => { if (partieBt !== P || ecranCourant !== "bataille") return; if (document.querySelector("dialog[open]")) return planifierTableBt(); retournerTableBt(); }, viteBt() ? 15 : 520);
  }
  // Je touche « Retourner » : le serveur le note, et retourne les cartes si j'étais le dernier attendu.
  async function retournerTableBt() {
    const P = partieBt, D = tableBt; if (!P || P.mode !== "table" || P.fini || P.anim || P.envoi || P.pretMoi || P.temoin || !attendusBt(P).includes(0)) return;
    debloquerSonCh(); clearTimeout(P.minuteur); P.envoi = true; P.pretMoi = true; rendreBt();
    let r = null;
    try { r = await API.rpc("bt_retourner", { p_code: D.code, p_joueur: joueurDefi(), p_partie: P.numero, p_coup: P.coup }); } catch (e) {}
    if (partieBt !== P) return; P.envoi = false;
    // « retard » : un retournement est passé entre-temps (le serveur a joué pour moi) ; l'état reçu remet l'écran à l'heure.
    if (r && r.salon) { if (!r.ok && !["retard", "pas_de_partie", "pas_toi"].includes(r.raison)) toastNav(RAISONS_BT[r.raison] || "Action refusée."); return recevoirTableBt(r.salon, true); }
    P.pretMoi = false; P.sig = ""; rendreBt(); toastNav("Connexion impossible : rien n'est parti."); rafraichirTableBt();
  }
  // Le serveur retourne à ma place, et je touche le bouton pendant qu'un pli se dessine : je reprends la main tout de
  // suite, sans retourner de carte (le coup -1 n'existe pas), pour que le pli suivant m'attende.
  async function reprendreTableBt() {
    const P = partieBt, D = tableBt; if (!P || P.mode !== "table" || P.fini || P.temoin || P.reprise) return; P.reprise = true; let r = null;
    try { r = await API.rpc("bt_retourner", { p_code: D.code, p_joueur: joueurDefi(), p_partie: P.numero, p_coup: -1 }); } catch (e) {}
    if (partieBt !== P) return; P.reprise = false; if (r && r.salon) recevoirTableBt(r.salon, true);
  }
  // Lancer la partie, la revanche, abandonner.
  async function appelTableBt(nom, b) {
    const P = partieBt && partieBt.mode === "table" ? partieBt : null, D = tableBt; if (!D) return; if (b) b.disabled = true;
    try { const r = await API.rpc(nom, { p_code: D.code, p_joueur: joueurDefi(), p_partie: P ? P.numero : 0 }); if (tableBt !== D) return; if (r && r.salon) recevoirTableBt(r.salon, true); if (!r || !r.ok) toastNav(RAISONS_BT[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); }
    if (b && b.isConnected) b.disabled = false;
  }
  // Fin d'une partie de table : le gagnant, les victoires de chacun à cette table, la revanche. direct : la partie vient
  // de finir sous mes yeux (bruit, confettis, trace). L'écran est redessiné quand un compteur ou la table change.
  function montrerFinTableBt(direct) {
    const P = partieBt, g = etatTableBt, p = g.partie, z = $("bt-fin"); if (!z) return;
    const nul = p.gagnant < 0, G = nul ? null : g.membres.find(m => m.siege === p.gagnant) || { pseudo: "?" }, gagne = !!G && !!G.moi, moi = g.membres.find(m => m.moi), attente = g.membres.filter(m => !m.joue).map(m => m.pseudo);
    const total = P.joueurs.reduce((n, m) => n + (m.cartes || 0), 0);
    const titre = nul ? "Partie nulle" : gagne ? `🏆 Tu gagnes la partie${p.fin === "abandon" ? " par abandon" : ""} !` : `${esc(G.pseudo)} gagne la partie${p.fin === "abandon" ? " par abandon" : ""}`;
    const texte = p.fin === "limite" ? `La partie s'est arrêtée après ${p.tours} retournements : ${nul ? "les plus gros tas sont à égalité" : "le plus gros tas gagne"}.` : nul ? "Plus personne n'a de carte : personne ne gagne."
      : p.fin === "abandon" ? (moi && moi.abandon ? "Tu as abandonné cette partie." : gagne ? "Tu es le dernier à la table." : `${esc(G.pseudo)} est le dernier à la table.`) : gagne ? `Tu as ramassé les ${total} cartes.` : `${esc(G.pseudo)} a ramassé les ${total} cartes.`;
    const xp = P.temoin || !moi ? "" : xpAmi("bataille", g.code + "-" + P.numero, gagne, moi.abandon);
    const html = `<div class="panel p4-resultat"><h2 id="bt-titre-fin" tabindex="-1">${titre}</h2>
      <p id="bt-texte-fin">${texte}</p>
      <p class="bt-bilan" id="bt-stats">${pluriel(p.tours, "retournement")} · ${pluriel(p.batailles, "bataille")}</p>
      ${scoreFinal(g.membres.map(m => ({ nom: m.moi ? "Toi" : m.pseudo, v: m.victoires | 0, gagne: !nul && m.siege === p.gagnant })))}
      <p class="small" id="bt-victoires" style="margin-top:6px">Victoires à cette table : ${g.membres.map(m => `${m.moi ? "toi" : esc(m.pseudo)} ${m.victoires}`).join(" · ")}${attente.length ? `<br>${attente.map(esc).join(", ")} ${attente.length > 1 ? "attendent" : "attend"} la prochaine partie.` : ""}</p>
      ${xp}<div class="actions-fin">${g.ouvert ? `${zoneRv("bataille", moi && moi.joue ? "" : "Nouvelle partie")}` : `<p class="small" style="margin:0">Cette table est fermée.</p>`}<button class="btn btn-large" id="bt-accueil">${tableBt.conv ? "Retour à la conversation" : "Retour à la bataille"}</button>${boutonAutresJeux()}</div></div>`;
    if (z.dataset.sig !== html) {
      z.dataset.sig = html; z.innerHTML = html; brancherNav(z);
      $("bt-accueil").addEventListener("click", quitterTableBt);
    }
    majRv("bataille");
    if (P.clos) return; P.clos = true; P.fini = true; clearTimeout(P.minuteur);
    $("bt-table").classList.add("hidden"); $("bt-titre").textContent = "Partie terminée";
    window.scrollTo(0, 0); fermerConfirmation(); barreBac(false);
    if (!direct || !P.direct) return;   // table rouverte après la fin : ni bruit ni trace
    if (!P.temoin) journalBt("partie_finie", { gagne, nul, joueurs: P.noms.length, cartes: g.jeu, tours: p.tours, batailles: p.batailles, fin: p.fin || "cartes" });
    effetCh(gagne ? "victoire" : nul ? "tour" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis();
    setTimeout(() => { if (partieBt !== P) return; const t = $("bt-titre-fin"); if (t) t.focus({ preventScroll: true }); }, 400);
  }
