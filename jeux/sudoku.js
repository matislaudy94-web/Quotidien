// Sudoku : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  // Une graine au hasard pour une grille libre. Un test peut l'imposer (window.QuotidienSudokuGraine).
  const graineSk = () => window.QuotidienSudokuGraine != null ? window.QuotidienSudokuGraine >>> 0 : Math.floor(Math.random() * 4294967296);
  const nomNiveauSk = (id) => SKX.niveau(id).nom.toLowerCase();
  const nomPartieSk = (P) => P.type === "jour" ? `Sudoku du jour · n° ${P.numero}` : `Sudoku ${nomNiveauSk(P.niveau)}`;
  const SVG_SK = {
    annuler: '<path d="M8 5 3.5 9.5 8 14"/><path d="M4 9.5h9a5 5 0 0 1 0 10H9"/>',
    notes: '<path d="m4 20 1-4.5L16 4.5l3.5 3.5L8.5 19z"/><path d="m13.5 7 3.5 3.5"/>',
    indice: '<path d="M9 18.5h6M10 21.5h4"/><path d="M12 2.5a6.5 6.5 0 0 0-4 11.6c.8.7 1 1.4 1 2.4h6c0-1 .2-1.7 1-2.4a6.5 6.5 0 0 0-4-11.6z"/>',
    verifier: '<path d="m4 12.5 5 5L20 6.5"/>',
  };
  const outilSk = (id, nom, plus) => `<button type="button" class="sk-outil" id="sk-${id}"${plus || ""}><svg viewBox="0 0 24 24" aria-hidden="true">${SVG_SK[id]}</svg><span>${nom}</span></button>`;
  let choisieSk = -1, notesSk = false, passeSk = [], fautesSk = new Set(), aideSk = null, minuterieSk = null, topSk = 0, gardeSk = 0, finSk = false;

  // ---------- L'accueil du jeu ----------
  function ouvrirSudoku() {
    if (!sudokuActif()) { ouvrirAccueil(); return; }
    quitterJeuPrincipal(); revenirJour();
    if (!skOuvertTrace) { skOuvertTrace = true; journalMini("sudoku", "ouverture"); }
    afficherEcran("sudoku"); rendreSkAccueil(); window.scrollTo(0, 0);
  }
  function rendreSkAccueil() {
    const el = $("ecran-sudoku"), prof = profilDefi(), iso = jourParis(), J = SKX.duJour(iso), pj = SKX.partieDuJour(prof, iso), libre = SKX.libreEnCours(prof), e = SKX.lire(prof), serie = SKX.serieActuelle(e, iso), fait = !!(pj && pj.fini);
    arreterSk(); partieSk = null; barreBac(false);
    const reste = (P) => `${pluriel(SKX.vides(P), "case")} à remplir`;
    el.innerHTML = `<span class="mode-badge sudoku">Sudoku</span><h2 class="titre-ecran" style="margin-top:4px">${fait ? "Le sudoku du jour est fait" : "Une grille chaque jour"}</h2>${boutonRegles("sudoku")}
      <div class="panel" style="margin-top:8px" id="sk-carte-jour"><p class="sk-sur">Sudoku du jour n° ${J.numero} · ${nomNiveauSk(J.niveau)}</p>
        ${fait ? `<p class="sk-gros">${SKX.duree(pj.duree_s)}</p><p style="margin:2px 0 0">Réussi, ${SKX.texteAide(pj)}.</p><p class="small" style="margin:10px 0 0">Prochain sudoku du jour : demain, dès minuit.</p>
          <div class="actions-fin"><button class="btn btn-large" id="sk-partager">Partager mon résultat</button></div><p class="small lien-partage hidden" id="sk-partage-ok"></p>`
        : `<p style="margin:2px 0 0">La même grille pour tout le monde, jusqu'à minuit.${pj ? ` Il te reste ${pluriel(SKX.vides(pj), "case")}.` : ""}</p>
          <div class="actions-fin"><button class="btn primary btn-large" id="sk-jour">${pj ? "Reprendre le sudoku du jour" : "Jouer le sudoku du jour"}</button></div>`}</div>
      <div class="panel" id="sk-carte-libre"><h2>Grilles libres</h2><p style="margin:2px 0 10px">Autant que tu veux, au niveau que tu veux.</p>
        ${libre ? `<button class="btn${fait ? " primary" : ""} btn-large" id="sk-reprendre">Reprendre ma grille</button><p class="small" style="margin:8px 0 14px">Niveau ${nomNiveauSk(libre.niveau)}, ${reste(libre)}. En commencer une autre l'efface.</p>` : ""}
        <div class="sk-niveaux">${SKX.NIVEAUX.map(n => { const x = e.niveaux[n.id]; return `<button type="button" class="sk-niveau" data-sk-niveau="${n.id}"><b>${n.nom}</b><span>${x.record ? `Record : ${SKX.duree(x.record)}` : x.finies ? pluriel(x.finies, "grille") + " " + (x.finies > 1 ? "finies" : "finie") : n.detail}</span></button>`; }).join("")}</div></div>
      <div class="carte-xp" id="sk-bilan"><div class="ligne"><div class="niv">${serie ? `${serie} <small>jour${serie > 1 ? "s" : ""} de suite</small>` : "– <small>pas de série en cours</small>"}</div><div class="xp-txt">Série</div></div>
        <div class="sous">${e.jours ? `${pluriel(e.jours, "sudoku")} du jour · record : ${pluriel(e.record, "jour")} de suite` : "Aucun sudoku du jour fini pour l'instant"}</div></div>
      ${fait ? `<div class="continuer hidden" id="sk-continuer"></div>` : ""}`;
    if ($("sk-jour")) $("sk-jour").addEventListener("click", () => lancerSk("jour"));
    if ($("sk-reprendre")) $("sk-reprendre").addEventListener("click", () => lancerSk("reprendre"));
    if ($("sk-partager")) $("sk-partager").addEventListener("click", () => partagerSk(pj));
    el.querySelectorAll("[data-sk-niveau]").forEach(b => b.addEventListener("click", () => lancerSk(b.dataset.skNiveau)));
    if (fait) blocContinuer($("sk-continuer"), "Continue à jouer", "", false, ["sudoku"]);
    brancherNav(el);
  }
  async function partagerSk(P) {
    const m = await partagerScore(SKX.textePartage(P), $("sk-partage-ok"));
    journalMini("sudoku", "partage", { methode: m, type: P.type });
  }

  // ---------- Une partie ----------
  // quoi : « jour », « reprendre » (la grille libre en cours) ou un niveau (nouvelle grille libre).
  // Rien n'est gardé ni tracé avant la première case touchée par un chiffre.
  function lancerSk(quoi) {
    if (!sudokuActif()) return;
    const prof = profilDefi(), iso = jourParis();
    if (ecranCourant !== "sudoku") afficherEcran("sudoku");
    const P = quoi === "jour" ? SKX.partieDuJour(prof, iso) : quoi === "reprendre" ? SKX.libreEnCours(prof) : null;
    if (P && P.fini) { rendreSkAccueil(); return; }
    if (P) { commencerSk(P); return; }
    if (quoi === "reprendre") { rendreSkAccueil(); return; } // gardée plus de 24 heures : elle n'est plus là
    // Fabriquer une grille difficile peut prendre une seconde sur un vieux téléphone : on le dit avant de commencer.
    $("ecran-sudoku").innerHTML = `<div class="vide" id="sk-attente" role="status"><div class="ico">${ICO_SUDOKU}</div>La grille se prépare…</div>`;
    setTimeout(() => {
      if (ecranCourant !== "sudoku" || !$("sk-attente")) return;
      commencerSk(quoi === "jour" ? SKX.nouvellePartie("jour", SKX.duJour(iso)) : SKX.nouvellePartie("libre", { niveau: quoi, graine: graineSk() }));
    }, 40);
  }
  function commencerSk(P) {
    partieSk = P; choisieSk = -1; notesSk = false; passeSk = []; fautesSk = new Set(); aideSk = null; finSk = false; topSk = Date.now(); gardeSk = 0;
    rendreSkPartie(); window.scrollTo(0, 0);
    clearInterval(minuterieSk); minuterieSk = setInterval(battreSk, 500);
  }
  // Le chrono n'avance que lorsque la grille est à l'écran : page cachée, téléphone en veille ou fenêtre ouverte (règles,
  // « Êtes-vous sûr de quitter ? ») ne comptent pas.
  function battreSk() {
    const P = partieSk, t = Date.now(), ecart = t - topSk; topSk = t;
    if (!P || P.fini || ecranCourant !== "sudoku" || !$("sk-jeu")) { clearInterval(minuterieSk); minuterieSk = null; return; }
    if (document.hidden || document.querySelector("dialog[open]") || ecart < 0 || ecart > 3000) return;
    P.temps += ecart; const c = $("sk-chrono"), x = SKX.chrono(P.temps); if (c && c.textContent !== x) c.textContent = x;
    if (P.maj && ++gardeSk % 10 === 0) SKX.garder(profilDefi(), P); // toutes les 5 secondes, pour ne presque rien perdre si la page se ferme
  }
  // Appelée en quittant l'écran (voir afficherEcran) : le temps joué est gardé, le chrono s'arrête.
  function arreterSk() {
    if (!minuterieSk) return;
    clearInterval(minuterieSk); minuterieSk = null;
    if (partieSk && !partieSk.fini && partieSk.maj) SKX.garder(profilDefi(), partieSk);
  }
  document.addEventListener("visibilitychange", () => { topSk = Date.now(); if (document.hidden && minuterieSk && partieSk && !partieSk.fini && partieSk.maj) SKX.garder(profilDefi(), partieSk); });

  function rendreSkPartie() {
    const P = partieSk, el = $("ecran-sudoku"); barreBac(true);
    const piste = (k) => k + 1 + Math.floor(k / 3); // un filet plus large sépare les carrés de 3 × 3
    el.innerHTML = `<div class="sk-jeu" id="sk-jeu"><div class="ch-entete"><span class="mode-badge sudoku">${nomPartieSk(P)}</span>
        <span class="ch-entete-actions"><span class="sk-chrono" id="sk-chrono" role="timer" aria-label="Temps de jeu">${SKX.chrono(P.temps)}</span><button class="btn-rouge" data-ecran="accueil">Quitter</button></span></div>
      <div class="sk-zone"><div class="sk-grille" id="sk-grille" role="group" aria-label="Grille de sudoku, 9 lignes de 9 cases">${Array.from({ length: 81 }, (_, i) => `<button type="button" class="sk-case" data-case="${i}" style="grid-area:${piste(Math.floor(i / 9))}/${piste(i % 9)}"></button>`).join("")}</div></div>
      <p class="sk-message" id="sk-message" role="status" aria-live="polite"></p>
      <div class="sk-outils" role="group" aria-label="Outils">${outilSk("annuler", "Annuler")}${outilSk("notes", "Notes", ' aria-pressed="false"')}${outilSk("indice", "Indice")}${outilSk("verifier", "Vérifier")}</div>
      <div class="sk-chiffres" id="sk-chiffres" role="group" aria-label="Chiffres">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button type="button" class="sk-chiffre" data-chiffre="${d}"><b>${d}</b><small></small></button>`).join("")}<button type="button" class="sk-chiffre efface" data-chiffre="0" aria-label="Effacer la case">Effacer</button></div></div>`;
    el.querySelectorAll("[data-case]").forEach(b => b.addEventListener("click", () => choisirSk(+b.dataset.case)));
    el.querySelectorAll("[data-chiffre]").forEach(b => b.addEventListener("click", () => chiffreSk(+b.dataset.chiffre)));
    $("sk-annuler").addEventListener("click", annulerSk); $("sk-notes").addEventListener("click", basculerNotesSk);
    $("sk-indice").addEventListener("click", indiceSk); $("sk-verifier").addEventListener("click", verifierSk);
    brancherNav(el); caleSk(); majSk(); messageSk();
  }
  // Donne à l'écran de jeu la hauteur qui reste sous l'en-tête du site (même calcul que le mot mystère).
  function caleSk() { const j = $("sk-jeu"); if (!j) return; let haut = 0; for (let n = j; n; n = n.offsetParent) haut += n.offsetTop; j.style.setProperty("--haut", haut + "px"); }
  window.addEventListener("resize", caleSk);
  // Le message a sa ligne à lui, entre la grille et les outils : il ne cache jamais une case.
  function messageSk(texte, alerte) {
    const m = $("sk-message"), P = partieSk; if (!m || !P) return;
    m.textContent = texte || (choisieSk < 0 ? "Touche une case, puis un chiffre." : `${pluriel(SKX.vides(P), "case")} à remplir`); m.classList.toggle("alerte", !!alerte);
  }
  // Remet à jour les 81 cases et le pavé, sans les recréer : le bouton touché garde sa place au clavier.
  function majSk() {
    const P = partieSk; if (!P || !$("sk-grille")) return;
    const conflits = SKX.conflits(P), vu = choisieSk >= 0 ? P.cases[choisieSk] : "0", voisines = new Set(choisieSk >= 0 ? SKX.VOISINES[choisieSk] : []);
    document.querySelectorAll("#sk-grille .sk-case").forEach((b, i) => {
      const c = P.cases[i], depart = SKX.donnee(P, i), n = P.notes[i], faute = fautesSk.has(i), double = conflits.has(i);
      const notes = []; if (c === "0" && n) for (let d = 1; d < 10; d++) if (n >> d & 1) notes.push(d);
      b.className = "sk-case" + (depart ? " depart" : "") + (i === choisieSk ? " choisie" : voisines.has(i) ? " voisine" : "") + (vu !== "0" && c === vu && i !== choisieSk ? " pareille" : "") + (double ? " double" : "") + (faute ? " faute" : "");
      const h = c !== "0" ? `${c}${faute || (double && !depart) ? `<i aria-hidden="true">${faute ? "✗" : "!"}</i>` : ""}` : notes.length ? `<span class="sk-notes" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<em class="${n >> d & 1 ? (String(d) === vu ? "vu" : "") : "non"}">${d}</em>`).join("")}</span>` : "";
      if (b.innerHTML !== h) b.innerHTML = h;
      b.tabIndex = i === (choisieSk < 0 ? 0 : choisieSk) ? 0 : -1; // une seule étape au clavier ; les flèches font le reste
      b.setAttribute("aria-label", `Ligne ${Math.floor(i / 9) + 1}, colonne ${i % 9 + 1} : ${c !== "0" ? c + (depart ? ", chiffre de départ" : "") : notes.length ? "vide, notes " + notes.join(", ") : "vide"}${faute ? ", erreur" : double ? ", chiffre en double" : ""}`);
      if (i === choisieSk) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
    document.querySelectorAll("#sk-chiffres [data-chiffre]").forEach(b => { const d = b.dataset.chiffre; if (d === "0") return;
      const reste = 9 - [...P.cases].filter(c => c === d).length, plein = reste <= 0;
      b.classList.toggle("plein", plein); b.querySelector("small").textContent = plein ? "✓" : reste; b.setAttribute("aria-label", `${notesSk ? "Note " : ""}${d}, ${plein ? "tous placés" : `encore ${reste}`}`); });
    $("sk-chiffres").classList.toggle("en-notes", notesSk);
    const bn = $("sk-notes"); bn.setAttribute("aria-pressed", String(notesSk)); bn.querySelector("span").textContent = notesSk ? "Notes : oui" : "Notes";
    $("sk-annuler").disabled = !passeSk.length;
  }
  function choisirSk(i) {
    if (!partieSk || partieSk.fini || finSk) return;
    choisieSk = i; aideSk = null; majSk(); messageSk();
  }
  // Garde la partie après un coup ; la première fois, la partie commence vraiment.
  function apresCoupSk() {
    const P = partieSk, premiere = !P.maj;
    if (premiere) { journalMini("sudoku", "debut", { type: P.type, numero: P.numero, niveau: P.niveau }); if (P.type === "libre") SKX.choisir(profilDefi(), P.niveau); }
    battreSk(); SKX.garder(profilDefi(), P); majSk();
  }
  const photoSk = (P) => ({ cases: P.cases, notes: P.notes.slice(), fautes: new Set(fautesSk) });
  function chiffreSk(d) {
    const P = partieSk; if (!P || P.fini || finSk) return; aideSk = null;
    if (choisieSk < 0) { messageSk("Touche d'abord une case de la grille.", true); return; }
    if (SKX.donnee(P, choisieSk)) { messageSk("Ce chiffre est là depuis le départ : il ne change pas.", true); return; }
    const avant = photoSk(P);
    if (notesSk && d && P.cases[choisieSk] !== "0") { messageSk("Efface d'abord le chiffre pour y écrire des notes.", true); return; }
    if (!(notesSk && d ? SKX.noter(P, choisieSk, d) : SKX.poser(P, choisieSk, d))) return;
    passeSk.push(avant); if (passeSk.length > 200) passeSk.shift();
    fautesSk.delete(choisieSk); apresCoupSk();
    if (P.cases === avant.cases) { vibrer(6); messageSk(); return; }
    if (SKX.reussie(P)) { finirSk(); return; }
    if (d && SKX.conflits(P).has(choisieSk)) { vibrer([40, 30, 40]); SON.jouer("faux"); messageSk(`Il y a déjà un ${d} dans la ligne, la colonne ou le carré.`, true); return; }
    vibrer(6);
    if (!SKX.vides(P)) messageSk("La grille est pleine, mais il reste une erreur. « Vérifier » la montre.", true); else messageSk();
  }
  function annulerSk() {
    const P = partieSk, a = passeSk.pop(); if (!P || P.fini || finSk || !a) return;
    P.cases = a.cases; P.notes = a.notes; fautesSk = a.fautes; aideSk = null; apresCoupSk(); messageSk();
  }
  function basculerNotesSk() {
    if (finSk) return; notesSk = !notesSk; aideSk = null; majSk();
    messageSk(notesSk ? "Mode notes : écris en petit les chiffres possibles." : "");
  }
  // La première aide demande un second toucher : une grille aidée ne compte pas pour le record du niveau.
  function aideConfirmeeSk(laquelle) {
    if (!SKX.sansAide(partieSk) || aideSk === laquelle) { aideSk = null; return true; }
    aideSk = laquelle; messageSk(`Avec une aide, pas de record de temps. Touche encore « ${laquelle} » pour continuer.`, true); return false;
  }
  function indiceSk() {
    const P = partieSk; if (!P || P.fini || finSk || !aideConfirmeeSk("Indice")) return;
    const avant = photoSk(P), i = SKX.indice(P, choisieSk); if (i < 0) return;
    passeSk.push(avant); choisieSk = i; fautesSk.delete(i); apresCoupSk(); vibrer(10);
    journalMini("sudoku", "indice", { type: P.type, niveau: P.niveau, rang: P.indices });
    if (SKX.reussie(P)) { finirSk(); return; }
    messageSk(`Un ${P.cases[i]} va ici, ligne ${Math.floor(i / 9) + 1}, colonne ${i % 9 + 1}.`);
  }
  function verifierSk() {
    const P = partieSk; if (!P || P.fini || finSk) return;
    if (P.cases === P.grille) { messageSk("Écris d'abord un chiffre : il n'y a encore rien à vérifier."); return; }
    if (!aideConfirmeeSk("Vérifier")) return;
    P.verifs++; fautesSk = new Set(SKX.erreurs(P)); apresCoupSk();
    const n = fautesSk.size; if (n) { SON.jouer("faux"); vibrer([40, 30, 40]); }
    messageSk(n ? `${pluriel(n, "erreur")}, marquée${n > 1 ? "s" : ""} d'une croix.` : "Aucune erreur : tout est juste jusqu'ici.", n > 0);
  }
  // Grille réussie : le résultat est enregistré tout de suite, l'écran de fin suit après un court instant sur la grille pleine.
  function finirSk() {
    const P = partieSk; finSk = true; clearInterval(minuterieSk); minuterieSk = null;
    const res = SKX.terminer(profilDefi(), P);
    journalMini("sudoku", "fin", { type: P.type, numero: P.numero, niveau: P.niveau, duree_s: P.duree_s, indices: P.indices, verifs: P.verifs, record: res.nouveauRecord, serie: P.type === "jour" ? res.etat.serie : null });
    choisieSk = -1; majSk(); $("sk-grille").classList.add("gagnee"); messageSk("Grille réussie !"); vibrer(25); SON.jouer("victoire");
    setTimeout(() => { if (partieSk === P && ecranCourant === "sudoku") rendreSkFin(P, res); }, 900);
  }
  function rendreSkFin(P, res) {
    const el = $("ecran-sudoku"), jour = P.type === "jour", e = res.etat, x = e.niveaux[P.niveau], serie = jour ? SKX.serieActuelle(e, P.iso) : 0, N = SKX.NIVEAUX, k = N.findIndex(n => n.id === P.niveau), dessus = N[k + 1];
    const grilleAttend = !!grilleDuJourAJouer(); // un seul bouton vert : la grille du jour, si elle reste à jouer, est mise en avant juste dessous
    barreBac(false);
    const record = res.nouveauRecord ? (res.ancien ? `Nouveau record en ${nomNiveauSk(P.niveau)} ! L'ancien : ${SKX.duree(res.ancien)}.` : `Premier record en ${nomNiveauSk(P.niveau)}.`)
      : !SKX.sansAide(P) ? "Avec une aide, le temps ne compte pas pour le record." : `Record en ${nomNiveauSk(P.niveau)} : ${SKX.duree(x.record)}.`;
    el.innerHTML = `<span class="mode-badge sudoku">${nomPartieSk(P)}</span>
      <div class="panel" style="text-align:center" id="sk-fin"><h2 class="titre-victoire gagne" style="margin:4px 0">Grille réussie !</h2>
        <p class="sk-gros">${SKX.duree(P.duree_s)}</p><p style="margin:2px 0">Niveau ${nomNiveauSk(P.niveau)}, ${SKX.texteAide(P)}.</p><p id="sk-record" style="margin:2px 0;font-weight:800">${record}</p>
        ${serie > 1 ? `<p class="my-serie">Série : <strong>${serie} jours de suite</strong>${serie === e.record ? " · ton record" : ""}</p>` : ""}
        ${jour ? `<p class="small" style="margin:10px 0 0">Prochain sudoku du jour : demain, dès minuit.</p>` : ""}
        <div class="actions-fin"><button class="btn${grilleAttend ? "" : " primary"} btn-large" data-sk-niveau="${jour ? e.choix : P.niveau}">${jour ? `Jouer une grille libre (${nomNiveauSk(e.choix)})` : "Une autre grille"}</button>
          ${!jour && dessus ? `<button class="btn btn-large" data-sk-niveau="${dessus.id}">Passer en ${dessus.nom.toLowerCase()}</button>` : ""}${rangFin("sk-partager", "Partager")}</div>
        <p class="small lien-partage hidden" id="sk-partage-ok"></p></div>
      <div class="continuer hidden" id="sk-continuer"></div>`;
    confettis();
    el.querySelectorAll("[data-sk-niveau]").forEach(b => b.addEventListener("click", () => lancerSk(b.dataset.skNiveau)));
    $("sk-partager").addEventListener("click", () => partagerSk(P));
    brancherNav(el); blocContinuer($("sk-continuer"), "Continue à jouer", "", false, ["sudoku"]);
    window.scrollTo(0, 0);
  }

  // Vrai clavier : flèches, chiffres (rangée du haut d'un clavier français comprise), Retour arrière ou Suppr, N pour les notes, Ctrl + Z.
  document.addEventListener("keydown", (ev) => {
    if (ecranCourant !== "sudoku" || !partieSk || partieSk.fini || !$("sk-grille") || ev.altKey || document.querySelector("dialog[open]")) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") { ev.preventDefault(); annulerSk(); return; }
    if (ev.ctrlKey || ev.metaKey) return;
    const pas = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (pas) {
      ev.preventDefault(); const i = choisieSk < 0 ? 40 : choisieSk, bord = pas === -1 ? i % 9 === 0 : pas === 1 ? i % 9 === 8 : i + pas < 0 || i + pas > 80;
      choisirSk(choisieSk < 0 ? 40 : bord ? i : i + pas); document.querySelector(`#sk-grille [data-case="${choisieSk}"]`).focus({ preventScroll: true }); return;
    }
    const m = /^(?:Digit|Numpad)([0-9])$/.exec(ev.code || ""), d = /^[0-9]$/.test(ev.key) ? +ev.key : m ? +m[1] : ev.key === "Backspace" || ev.key === "Delete" ? 0 : null;
    if (d != null) { ev.preventDefault(); chiffreSk(d); } else if (ev.key.toLowerCase() === "n") { ev.preventDefault(); basculerNotesSk(); }
  });
