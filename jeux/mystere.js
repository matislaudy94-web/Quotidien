// Le mot mystère : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const RANGS_MY = ["AZERTYUIOP", "QSDFGHJKLM", "↵WXCVBN⌫"];
  const BRAVO_MY = ["Incroyable !", "Magnifique !", "Bravo !", "Bien joué !", "Trouvé !", "De justesse !"];
  // Les tests posent window.QuotidienMystereGraine pour choisir le mot libre tiré.
  const graineMy = () => typeof window.QuotidienMystereGraine === "number" ? window.QuotidienMystereGraine : null;
  function chargerMotsMy() {
    if (MY.dicoPret()) return Promise.resolve(true);
    if (!chargementMotsMy) chargementMotsMy = new Promise((ok, ko) => {
      const sc = document.createElement("script"); sc.src = "mystere_mots.js";
      const rate = (m) => { chargementMotsMy = null; sc.remove(); ko(new Error(m)); };
      sc.onload = () => MY.dicoPret() ? ok(true) : rate("dictionnaire vide");
      sc.onerror = () => rate("mystere_mots.js injoignable");
      document.head.appendChild(sc);
    });
    return chargementMotsMy;
  }
  function ouvrirMystere() {
    if (!mystereActif()) { ouvrirAccueil(); return; }
    quitterJeuPrincipal(); revenirJour();
    if (!myOuvertTrace) { myOuvertTrace = true; journalMini("mystere", "ouverture"); }
    partieMy = null; saisieMy = ""; myVerrou = false;
    chargerMotsMy().catch(() => {}); // s'il manque encore à la première proposition, elle l'attendra
    afficherEcran("mystere"); rendreMyAccueil();
  }
  // Depuis l'accueil ou « Continue à jouer » : droit dans le mot du jour pour qui connaît le jeu (comme « Jouer maintenant »
  // pour la grille du jour) ; la toute première fois, par l'écran des règles. Mot du jour déjà joué : l'écran du jeu.
  function jouerMystere() {
    ouvrirMystere(); if (ecranCourant !== "mystere") return;
    const prof = profilDefi(), pj = MY.partieDuJour(prof, jourParis()), e = MY.lire(prof);
    if (pj && pj.fini) return;
    if ((pj && pj.essais.length) || e.joues || e.libresJoues) lancerMy("jour");
  }
  // Une ligne de la grille : un essai jugé, la ligne en cours de saisie, ou une ligne vide.
  function htmlRangMy(P, k, revele) {
    const essai = P.essais[k];
    if (essai) { const n = MY.noter(essai, P.mot); return `<div class="my-rang${revele ? " revele" : ""}" role="listitem" data-essai="${essai}" data-note="${n}">${[...essai].map((c, i) => htmlCaseMy(c, n[i], "", i)).join("")}</div>`; }
    const courant = !P.fini && k === P.essais.length;
    return `<div class="my-rang${courant ? " courant" : ""}" role="listitem"${courant ? ' id="my-courant"' : ""}>${Array.from({ length: P.mot.length }, (_, i) => htmlCaseMy(courant ? saisieMy[i] || "" : "", "", courant && saisieMy[i] ? "saisie" : "")).join("")}</div>`;
  }
  // mini : seulement les essais joués, en petit (résultat du jour, écran de fin). revele : rang de l'essai qui vient d'être jugé.
  const htmlGrilleMy = (P, mini, revele) => `<div class="my-grille${mini ? " mini" : ""}" style="--n:${P.mot.length}" role="list" aria-label="${mini ? "Tes essais" : `Grille : ${MY.ESSAIS} essais de ${P.mot.length} lettres`}">${Array.from({ length: mini ? P.essais.length : MY.ESSAIS }, (_, k) => htmlRangMy(P, k, revele === k)).join("")}</div>`;
  const htmlReglesMy = (M) => `<ul class="regles-defi">
      <li>Chaque jour, <strong>un mot à deviner en ${MY.ESSAIS} essais</strong>, le même pour tout le monde. Aujourd'hui : <strong>${M.longueur} lettres</strong>.</li>
      <li>Chaque essai est un vrai mot, de la bonne longueur. Les accents ne comptent pas (É = E).</li>
      <li>Après chaque essai, chaque lettre reçoit une marque :</li></ul>
    <ul class="my-legende" aria-label="Les trois marques">
      <li>${htmlCaseMy("A", "b")}<span><strong>Bien placée</strong> : la lettre est à sa place.</span></li>
      <li>${htmlCaseMy("B", "m")}<span><strong>Ailleurs</strong> : elle est dans le mot, à une autre place.</span></li>
      <li>${htmlCaseMy("C", "a")}<span><strong>Absente</strong> : elle n'est pas dans le mot.</span></li></ul>
    <ul class="regles-defi"><li>Bloqué ? Un <strong>indice</strong> se débloque après ton ${MY.ESSAIS_AVANT_INDICE}e essai.</li>
      <li>Une fois le mot du jour joué, des <strong>mots libres</strong> t'attendent, autant que tu veux.</li>
      <li>À gagner : une série de jours et des trophées.</li></ul>`;
  function rendreMyAccueil() {
    const el = $("ecran-mystere"), prof = profilDefi(), iso = jourParis(), M = MY.motDuJour(iso), pj = MY.partieDuJour(prof, iso), e = MY.lire(prof), libre = MY.libreEnCours(prof);
    const serie = MY.serieActuelle(e, iso), fait = !!(pj && pj.fini), libLibre = libre && libre.essais.length ? "Reprendre mon mot libre" : "Jouer un mot libre";
    partieMy = null; barreBac(false);
    el.innerHTML = `<span class="mode-badge mystere">Le mot mystère</span><h2 class="titre-ecran" style="margin-top:4px">${fait ? "Le mot du jour est joué" : "Un mot à deviner chaque jour"}</h2>${boutonRegles("mystere")}
      ${fait ? `<div class="panel" style="margin-top:8px;text-align:center" id="my-jour-fait"><p class="my-sur">Mot du jour n° ${pj.numero}</p><p class="my-mot">${esc(MY.fiche(pj).affiche)}</p>
          <p style="margin:2px 0 0">${pj.gagne ? `Trouvé en <strong>${pluriel(pj.essais.length, "essai")}</strong>${pj.indiceVu ? ", avec l'indice" : ", sans indice"}.` : "Pas trouvé cette fois."}</p>
          ${htmlGrilleMy(pj, true)}
          <p class="small" style="margin:10px 0 0">Prochain mot du jour : demain, dès minuit.</p>
          <div class="actions-fin"><button class="btn primary btn-large" id="my-libre">${libLibre}</button><button class="btn btn-large" id="my-partager">Partager mon résultat</button></div>
          <p class="small lien-partage hidden" id="my-partage-ok"></p></div>
        <details class="panel my-regles"><summary>Les règles du jeu</summary>${htmlReglesMy(M)}</details>`
      : `<div class="panel" style="margin-top:8px">${htmlReglesMy(M)}
          <div class="actions-fin"><button class="btn primary btn-large" id="my-jour">${pj && pj.essais.length ? `Reprendre le mot du jour (essai ${pj.essais.length + 1}/${MY.ESSAIS})` : "Trouver le mot du jour"}</button>
            <button class="btn btn-large" id="my-libre">${libLibre}</button></div></div>`}
      <div class="carte-xp" id="my-bilan"><div class="ligne"><div class="niv">${serie ? `${serie} <small>jour${serie > 1 ? "s" : ""} de suite</small>` : "– <small>pas de série en cours</small>"}</div><div class="xp-txt">Série</div></div>
        <div class="sous">${e.joues ? `${e.trouves}/${e.joues} mot${e.joues > 1 ? "s" : ""} du jour trouvé${e.trouves > 1 ? "s" : ""} · record : ${pluriel(e.record, "jour")} de suite` : "Aucun mot du jour joué pour l'instant"}${e.libresJoues ? ` · mots libres : ${e.libresTrouves}/${e.libresJoues}` : ""}</div></div>
      ${fait ? `<div class="continuer hidden" id="my-continuer"></div>` : ""}`;
    if (fait) blocContinuer($("my-continuer"), "Continue à jouer", "", false, ["mystere"]);
    if ($("my-jour")) $("my-jour").addEventListener("click", () => lancerMy("jour"));
    $("my-libre").addEventListener("click", () => lancerMy("libre"));
    if ($("my-partager")) $("my-partager").addEventListener("click", () => partagerMy(pj));
    brancherNav(el);
  }
  async function partagerMy(P) {
    const m = await partagerScore(MY.textePartage(P), $("my-partage-ok"));
    journalMini("mystere", "partage", { methode: m, type: P.type });
  }
  // Lance ou reprend une partie. Rien n'est gardé ni tracé avant le premier essai accepté.
  function lancerMy(type) {
    if (!mystereActif()) return;
    const prof = profilDefi(), iso = jourParis();
    let P = type === "jour" ? MY.partieDuJour(prof, iso) : MY.libreEnCours(prof);
    if (P && P.fini) { rendreMyAccueil(); return; }
    if (P) P.debut += Math.max(0, Date.now() - (P.maj || Date.now())); // la pause ne compte pas dans le temps de jeu
    else { const m = type === "jour" ? MY.motDuJour(iso) : MY.tirerLibre(MY.lire(prof).vus, graineMy()); if (!m) { rendreMyAccueil(); return; } P = MY.nouvellePartie(type, m, type === "jour" ? iso : null); }
    partieMy = P; saisieMy = ""; myVerrou = false;
    if (ecranCourant !== "mystere") afficherEcran("mystere");
    rendreMyPartie();
    chargerMotsMy().catch(() => { if (partieMy === P) messageMy("Dictionnaire injoignable : vérifie ta connexion.", true); });
    window.scrollTo(0, 0);
  }
  function rendreMyPartie(revele) {
    const P = partieMy, el = $("ecran-mystere"), etats = MY.clavier(P.essais, P.mot); barreBac(true);
    const touche = (c) => c === "↵" ? `<button type="button" class="my-touche large valider" data-touche="entree" aria-label="Valider le mot">OK</button>`
      : c === "⌫" ? `<button type="button" class="my-touche large" data-touche="efface" aria-label="Effacer la dernière lettre">⌫</button>`
      : `<button type="button" class="my-touche${etats[c] ? " my-" + etats[c] : ""}" data-touche="${c}"${etats[c] ? ` aria-label="${c} : ${LIB_MARQUE_MY[etats[c]]}"` : ""}>${c}</button>`;
    el.innerHTML = `<div class="my-jeu" id="my-jeu"><div class="ch-entete"><span class="mode-badge mystere">${P.type === "jour" ? `Mot du jour · n° ${P.numero}` : "Mot libre"}</span>
        <span class="ch-entete-actions"><span class="my-compte${P.essais.length === MY.ESSAIS - 1 ? " dernier" : ""}" id="my-compte">${P.essais.length === MY.ESSAIS - 1 ? "Dernier essai" : `Essai ${Math.min(P.essais.length + 1, MY.ESSAIS)}<small>/${MY.ESSAIS}</small>`}</span><button class="btn-rouge" data-ecran="accueil">Quitter</button></span></div>
      <div class="my-zone">${htmlGrilleMy(P, false, revele)}</div>
      <div class="my-bas"><div class="my-indice" id="my-indice"></div><p class="my-message" id="my-message" role="status" aria-live="polite"></p></div>
      <div class="my-clavier" id="my-clavier" role="group" aria-label="Clavier">${RANGS_MY.map(r => `<div class="my-touches">${[...r].map(touche).join("")}</div>`).join("")}</div></div>`;
    el.querySelectorAll("[data-touche]").forEach(b => b.addEventListener("click", () => { toucheMy(b.dataset.touche); b.blur(); }));
    majIndiceMy(); brancherNav(el); caleMy();
  }
  // Donne à l'écran de jeu la hauteur qui reste sous l'en-tête du site : le clavier se pose alors au bas de l'écran et la
  // grille se centre dans la place libre. La mesure ne dépend ni de l'animation d'entrée ni du défilement.
  function caleMy() {
    const j = $("my-jeu"); if (!j) return;
    let haut = 0; for (let n = j; n; n = n.offsetParent) haut += n.offsetTop;
    j.style.setProperty("--haut", haut + "px");
  }
  window.addEventListener("resize", caleMy);
  function messageMy(texte, alerte) { const m = $("my-message"); if (!m) return; m.textContent = texte || ""; m.classList.toggle("alerte", !!alerte); }
  function majIndiceMy() {
    const P = partieMy, z = $("my-indice"); if (!z || !P) return;
    const f = MY.fiche(P);
    if (!f.indice || P.fini) { z.innerHTML = ""; return; }
    if (P.indiceVu) { z.innerHTML = `<p class="my-indice-texte" id="my-indice-texte"><span aria-hidden="true">💡</span> <b>Indice :</b> ${esc(f.indice)}</p>`; return; }
    if (!MY.indiceOuvert(P)) { z.innerHTML = `<p class="my-indice-attente">💡 Un indice se débloque après ${MY.ESSAIS_AVANT_INDICE} essais</p>`; return; }
    z.innerHTML = `<button type="button" class="btn" id="my-voir-indice">💡 Voir l'indice</button>`;
    $("my-voir-indice").addEventListener("click", () => {
      if (partieMy !== P || P.fini) return;
      P.indiceVu = true; MY.garder(profilDefi(), P);
      journalMini("mystere", "indice", { type: P.type, numero: P.numero, essais: P.essais.length });
      majIndiceMy();
    });
  }
  // Une touche du clavier à l'écran ou du vrai clavier : une lettre, « efface » ou « entree ».
  function toucheMy(t) {
    const P = partieMy; if (!P || P.fini || myVerrou || ecranCourant !== "mystere") return;
    if (t === "entree") { validerMy(); return; }
    if (t === "efface") { if (!saisieMy) return; saisieMy = saisieMy.slice(0, -1); }
    else if (/^[A-Z]$/.test(t)) { if (saisieMy.length >= P.mot.length) return; saisieMy += t; vibrer(6); }
    else return;
    messageMy("");
    const r = $("my-courant"); if (r) [...r.children].forEach((c, i) => { c.textContent = saisieMy[i] || ""; c.classList.toggle("saisie", !!saisieMy[i]); });
  }
  function validerMy() {
    const P = partieMy, prof = profilDefi(); if (!P || P.fini || myVerrou) return;
    const r = MY.proposer(P, saisieMy);
    if (!r.ok && r.raison === "dico") { // dictionnaire pas encore arrivé : on l'attend, puis on juge
      myVerrou = true; messageMy("Chargement du dictionnaire…");
      chargerMotsMy().then(() => { myVerrou = false; if (partieMy === P && ecranCourant === "mystere") { messageMy(""); validerMy(); } },
        () => { myVerrou = false; if (partieMy === P) messageMy("Dictionnaire injoignable : vérifie ta connexion, puis réessaie.", true); });
      return;
    }
    if (!r.ok) {
      messageMy({ court: `Il faut ${P.mot.length} lettres.`, long: `Il faut ${P.mot.length} lettres.`, inconnu: "Ce mot n'est pas dans notre dictionnaire.", deja: "Tu as déjà proposé ce mot." }[r.raison] || "", true);
      const rg = $("my-courant"); if (rg) { rg.classList.remove("refus"); void rg.offsetWidth; rg.classList.add("refus"); }
      vibrer([40, 30, 40]); SON.jouer("faux"); return;
    }
    const k = P.essais.length - 1; saisieMy = "";
    if (k === 0) journalMini("mystere", "debut", { type: P.type, numero: P.numero, lettres: P.mot.length });
    if (!r.fini) {
      MY.garder(prof, P); vibrer(10); rendreMyPartie(k);
      return;
    }
    // Partie finie : le résultat est enregistré tout de suite (quitter pendant l'animation ne perd rien), l'écran de fin suit.
    const res = MY.terminer(prof, P);
    if (P.type === "jour") P.idXp = P.iso;
    res.xp = xpSeul(P.type === "jour" ? "mystere" : "mystere-libre", P, P.gagne);
    journalMini("mystere", "fin", { type: P.type, numero: P.numero, lettres: P.mot.length, gagne: P.gagne, essais: P.essais.length, indice: !!P.indiceVu, duree_s: P.duree_s, serie: P.type === "jour" ? res.serie : null });
    vibrer(P.gagne ? 25 : [40, 30, 40]); SON.jouer(P.gagne ? "victoire" : "defaite");
    myVerrou = true; rendreMyPartie(k);
    setTimeout(() => { myVerrou = false; if (partieMy === P && ecranCourant === "mystere") rendreMyFin(P, res); }, 500 + 90 * P.mot.length);
  }
  function rendreMyFin(P, res) {
    const el = $("ecran-mystere"), f = MY.fiche(P), jour = P.type === "jour", e = res.etat, n = P.essais.length, serie = jour ? MY.serieActuelle(e, P.iso) : 0, max = Math.max(1, ...e.repartition);
    // Un seul bouton vert : si la grille du jour reste à jouer, c'est elle que « Continue à jouer » met en avant, juste dessous.
    const grilleAttend = !!grilleDuJourAJouer();
    barreBac(false);
    el.innerHTML = `<span class="mode-badge mystere">${jour ? `Mot du jour · n° ${P.numero}` : "Mot libre"}</span>
      <div class="panel" style="text-align:center" id="my-fin"><h2 class="titre-victoire ${P.gagne ? "gagne" : ""}" style="margin:4px 0">${P.gagne ? BRAVO_MY[n - 1] : "Raté !"}</h2>
        <p class="my-sur">Le mot ${jour ? "du jour " : ""}était</p><p class="my-mot" id="my-mot">${esc(f.affiche)}</p>
        <p style="margin:2px 0">${P.gagne ? `Trouvé en <strong>${pluriel(n, "essai")}</strong> sur ${MY.ESSAIS}${P.indiceVu ? ", avec l'indice" : ", sans indice"}.` : `${MY.ESSAIS} essais n'ont pas suffi. ${jour ? "Un nouveau mot t'attend demain." : "Le prochain sera le bon !"}`}</p>
        ${f.indice ? `<p class="small" style="margin:6px 0 0"><span aria-hidden="true">💡</span> ${esc(f.indice)}</p>` : ""}
        ${htmlGrilleMy(P, true)}
        ${jour && P.gagne && serie > 1 ? `<p class="my-serie">Série : <strong>${serie} jours de suite</strong>${serie === e.record ? " · ton record" : ""}</p>` : ""}
        ${res.badges.length ? `<ul class="my-trophees">${res.badges.map(b => `<li><span aria-hidden="true">${b.icone}</span> Trophée : <strong>${esc(b.nom)}</strong></li>`).join("")}</ul>` : ""}
        ${jour ? `<p class="small" style="margin:10px 0 0">Prochain mot du jour : demain, dès minuit.</p>` : ""}
        ${res.xp || ""}<div class="actions-fin"><button class="btn${grilleAttend ? "" : " primary"} btn-large" id="my-libre">${jour ? "Jouer un mot libre" : "Mot libre suivant"}</button>${rangFin("my-partager", "Partager")}</div>
        <p class="small lien-partage hidden" id="my-partage-ok"></p></div>
      <div class="continuer hidden" id="my-continuer"></div>
      ${jour ? `<div class="panel" id="my-stats"><h2>Tes mots du jour</h2>
        <div class="my-chiffres"><div><b>${e.joues}</b><span>joué${e.joues > 1 ? "s" : ""}</span></div><div><b>${Math.round(100 * e.trouves / Math.max(1, e.joues))} %</b><span>trouvés</span></div><div><b>${serie}</b><span>série</span></div><div><b>${e.record}</b><span>record</span></div></div>
        <div class="my-repartition" role="img" aria-label="Mots trouvés selon le nombre d'essais : ${e.repartition.map((v, i) => `${i + 1} : ${v}`).join(", ")}">${e.repartition.map((v, i) => `<div class="my-barre${P.gagne && i === n - 1 ? " ici" : ""}"><span>${i + 1}</span><i style="width:${Math.max(9, Math.round(100 * v / max))}%">${v}</i></div>`).join("")}</div></div>` : ""}`;
    if (P.gagne) confettis();
    $("my-libre").addEventListener("click", () => lancerMy("libre"));
    $("my-partager").addEventListener("click", () => partagerMy(P));
    brancherNav(el);
    // La suite, sans repasser par l'accueil : la grille du jour si elle reste à jouer, puis les autres jeux.
    blocContinuer($("my-continuer"), "Continue à jouer", "", false, ["mystere"]);
    window.scrollTo(0, 0);
  }
  // Vrai clavier (ordinateur) : lettres, Retour arrière, Entrée. É compte pour E.
  document.addEventListener("keydown", (ev) => {
    if (ecranCourant !== "mystere" || !partieMy || partieMy.fini || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector("dialog[open]")) return;
    const c = ev.target; if (c && /^(INPUT|TEXTAREA|SELECT)$/.test(c.tagName)) return;
    const l = ev.key.length === 1 ? MY.normaliser(ev.key) : "";
    const t = ev.key === "Enter" ? "entree" : ev.key === "Backspace" ? "efface" : l.length === 1 ? l : null;
    if (!t) return;
    if (t === "entree" && c && c.tagName === "BUTTON" && !c.classList.contains("my-touche")) return; // Entrée sur « Quitter » ou « Voir l'indice » : le bouton fait son travail
    ev.preventDefault(); toucheMy(t);
  });
