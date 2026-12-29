// Sudoku : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const nomNiveauSk = (id) => SKX.niveau(id).nom.toLowerCase();
  const nomPartieSk = (P) => P.type === "jour" ? `Sudoku du jour · n° ${P.numero}` : `${SKX.niveau(P.niveau).nom} · n° ${P.numero}`;
  const SVG_SK = {
    annuler: '<path d="M8 5 3.5 9.5 8 14"/><path d="M4 9.5h9a5 5 0 0 1 0 10H9"/>',
    notes: '<path d="m4 20 1-4.5L16 4.5l3.5 3.5L8.5 19z"/><path d="m13.5 7 3.5 3.5"/>',
    indice: '<path d="M9 18.5h6M10 21.5h4"/><path d="M12 2.5a6.5 6.5 0 0 0-4 11.6c.8.7 1 1.4 1 2.4h6c0-1 .2-1.7 1-2.4a6.5 6.5 0 0 0-4-11.6z"/>',
    effacer: '<path d="M9 5h11v14H9l-6-7z"/><path d="m12 9.5 5 5m0-5-5 5"/>',
  };
  const outilSk = (id, nom, plus) => `<button type="button" class="sk-outil" id="sk-${id}"${plus || ""}><svg viewBox="0 0 24 24" aria-hidden="true">${SVG_SK[id]}</svg><span>${nom}</span></button>`;
  let choisieSk = -1, notesSk = false, passeSk = [], aideSk = false, minuterieSk = null, topSk = 0, gardeSk = 0, finSk = false;

  // ---------- L'accueil du jeu ----------
  function ouvrirSudoku() {
    if (!sudokuActif()) { ouvrirAccueil(); return; }
    quitterJeuPrincipal(); revenirJour();
    if (!skOuvertTrace) { skOuvertTrace = true; journalMini("sudoku", "ouverture"); }
    afficherEcran("sudoku"); rendreSkAccueil(); window.scrollTo(0, 0);
  }
  // Un niveau : la grille à jouer (celle en cours, sinon la première pas encore finie) et l'avancement. Un seul geste pour jouer.
  function htmlNiveauSk(n, e, encours) {
    const total = SKX.nbGrilles(n.id), P = encours.find(p => p.niveau === n.id), k = P ? P.numero : SKX.prochain(e, n.id), faites = Math.min(e.niveaux[n.id].rang, total);
    return `<button type="button" class="sk-niveau" data-sk-niveau="${n.id}"><b>${n.nom}</b><span>${P ? "Reprendre la grille" : "Grille"} ${k} sur ${total}</span><i class="sk-barre" aria-hidden="true"><u style="width:${100 * faites / total}%"></u></i></button>`;
  }
  function rendreSkAccueil() {
    const el = $("ecran-sudoku"), prof = profilDefi(), iso = jourParis(), J = SKX.duJour(iso), pj = SKX.partieDuJour(prof, iso), encours = SKX.enCours(prof), e = SKX.lire(prof), serie = SKX.serieActuelle(e, iso), fait = !!(pj && pj.fini);
    arreterSk(); partieSk = null; barreBac(false);
    el.innerHTML = `<span class="mode-badge sudoku">Sudoku</span><h2 class="titre-ecran" style="margin-top:4px">Choisis ta grille</h2>${boutonRegles("sudoku")}
      <div class="panel" style="margin-top:8px" id="sk-carte-jour" data-iso="${iso}"><h2>Le sudoku du jour</h2>
        ${fait ? `<p style="margin:2px 0 0">Réussi en <strong>${SKX.duree(pj.duree_s)}</strong>, ${SKX.texteAide(pj)}. Le prochain arrive demain, dès minuit.</p>
          <div class="actions-fin"><button class="btn btn-large" id="sk-partager">Partager mon résultat</button></div><p class="small lien-partage hidden" id="sk-partage-ok"></p>`
        : `<p style="margin:2px 0 0">Niveau ${nomNiveauSk(J.niveau)}. ${pj ? `Il te reste ${pluriel(SKX.vides(pj), "case")}.` : "La même grille pour tout le monde."}</p>
          <div class="actions-fin"><button class="btn primary btn-large" id="sk-jour">${pj ? "Reprendre" : "Jouer"}</button></div>`}
        ${serie ? `<p class="my-serie" id="sk-serie">Série : <strong>${serie > 1 ? `${serie} jours de suite` : "1 jour"}</strong></p>` : ""}</div>
      <div class="panel" id="sk-carte-libre"><h2>${SKX.TOTAL.toLocaleString("fr-FR")} grilles</h2><p style="margin:2px 0 10px">De la plus facile à la plus dure.</p>
        <div class="sk-niveaux">${SKX.NIVEAUX.map(n => htmlNiveauSk(n, e, encours)).join("")}</div></div>`;
    if ($("sk-jour")) $("sk-jour").addEventListener("click", () => lancerSk("jour"));
    if ($("sk-partager")) $("sk-partager").addEventListener("click", () => partagerSk(pj));
    el.querySelectorAll("[data-sk-niveau]").forEach(b => b.addEventListener("click", () => lancerSk(b.dataset.skNiveau)));
    brancherNav(el);
  }
  async function partagerSk(P) {
    const m = await partagerScore(SKX.textePartage(P), $("sk-partage-ok"));
    journalMini("sudoku", "partage", { methode: m, type: P.type });
  }

  // ---------- Une partie ----------
  // quoi : « jour », ou un niveau (sa grille en cours, sinon la suivante).
  // Rien n'est gardé ni tracé avant la première case touchée par un chiffre.
  function lancerSk(quoi) {
    if (!sudokuActif()) return;
    const prof = profilDefi(), iso = jourParis();
    if (ecranCourant !== "sudoku") afficherEcran("sudoku");
    const P = quoi === "jour" ? SKX.partieDuJour(prof, iso) : SKX.enCours(prof).find(p => p.niveau === quoi);
    if (P && P.fini) { rendreSkAccueil(); return; }
    if (P) { commencerSk(P); return; }
    // Fabriquer une grille difficile peut prendre une seconde sur un vieux téléphone : on le dit avant de commencer.
    $("ecran-sudoku").innerHTML = `<div class="vide" id="sk-attente" role="status"><div class="ico">${ICO_SUDOKU}</div>La grille se prépare…</div>`;
    setTimeout(() => {
      if (ecranCourant !== "sudoku" || !$("sk-attente")) return;
      commencerSk(quoi === "jour" ? SKX.nouvellePartie("jour", SKX.duJour(iso)) : SKX.nouvellePartie("libre", SKX.libre(quoi, SKX.prochain(SKX.lire(prof), quoi))));
    }, 40);
  }
  function commencerSk(P) {
    partieSk = P; choisieSk = -1; notesSk = false; passeSk = []; aideSk = false; finSk = false; topSk = Date.now(); gardeSk = 0;
    rendreSkPartie(); window.scrollTo(0, 0);
    clearInterval(minuterieSk); minuterieSk = setInterval(battreSk, 500);
  }
  // Le chrono n'avance que lorsque la grille est à l'écran : page cachée, téléphone en veille ou fenêtre ouverte (règles,
  // « Tu veux vraiment quitter ? ») ne comptent pas.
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
  document.addEventListener("visibilitychange", () => { topSk = Date.now(); if (document.hidden && minuterieSk && partieSk && !partieSk.fini && partieSk.maj) SKX.garder(profilDefi(), partieSk); if (!document.hidden) jourSk(); });
  // L'accueil du jeu resté ouvert après minuit : il montre le nouveau sudoku du jour.
  function jourSk() { const c = $("sk-carte-jour"); if (c && ecranCourant === "sudoku" && c.dataset.iso !== jourParis()) rendreSkAccueil(); }
  window.addEventListener("pageshow", (e) => { if (e.persisted) jourSk(); });

  function rendreSkPartie() {
    const P = partieSk, el = $("ecran-sudoku"); barreBac(true);
    const piste = (k) => k + 1 + Math.floor(k / 3); // un filet plus large sépare les carrés de 3 × 3
    el.innerHTML = `<div class="sk-jeu" id="sk-jeu"><div class="ch-entete"><span class="mode-badge sudoku">${nomPartieSk(P)}</span>
        <span class="ch-entete-actions"><span class="sk-chrono" id="sk-chrono" role="timer" aria-label="Temps de jeu">${SKX.chrono(P.temps)}</span><button class="btn-rouge" data-ecran="accueil">Quitter</button></span></div>
      <div class="sk-zone"><div class="sk-grille" id="sk-grille" role="group" aria-label="Grille de sudoku, 9 lignes de 9 cases">${Array.from({ length: 81 }, (_, i) => `<button type="button" class="sk-case" data-case="${i}" style="grid-area:${piste(Math.floor(i / 9))}/${piste(i % 9)}"></button>`).join("")}</div></div>
      <p class="sk-message" id="sk-message" role="status" aria-live="polite"></p>
      <div class="sk-outils" role="group" aria-label="Outils">${outilSk("annuler", "Annuler")}${outilSk("effacer", "Effacer")}${outilSk("notes", "Notes", ' aria-pressed="false"')}${outilSk("indice", "Indice")}</div>
      <div class="sk-chiffres" id="sk-chiffres" role="group" aria-label="Chiffres">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button type="button" class="sk-chiffre" data-chiffre="${d}"><b>${d}</b><small></small></button>`).join("")}</div></div>`;
    el.querySelectorAll("[data-case]").forEach(b => b.addEventListener("click", () => choisirSk(+b.dataset.case)));
    el.querySelectorAll("[data-chiffre]").forEach(b => b.addEventListener("click", () => chiffreSk(+b.dataset.chiffre)));
    $("sk-annuler").addEventListener("click", annulerSk); $("sk-notes").addEventListener("click", basculerNotesSk);
    $("sk-indice").addEventListener("click", indiceSk); $("sk-effacer").addEventListener("click", () => chiffreSk(0));
    brancherNav(el); caleSk(); majSk(); messageSk();
  }
  // Donne à l'écran de jeu la hauteur qui reste sous l'en-tête du site (même calcul que le mot mystère).
  function caleSk() { const j = $("sk-jeu"); if (!j) return; let haut = 0; for (let n = j; n; n = n.offsetParent) haut += n.offsetTop; j.style.setProperty("--haut", haut + "px"); }
  window.addEventListener("resize", caleSk);
  // Le message a sa ligne à lui, entre la grille et les outils : il ne cache jamais une case.
  function messageSk(texte, alerte) {
    const m = $("sk-message"), P = partieSk; if (!m || !P) return;
    const rouges = !P.fini && !P.cases.includes("0"); // plus une case vide, mais la grille n'est pas juste
    m.textContent = texte || (rouges ? "Presque fini : corrige les cases rouges." : choisieSk < 0 ? "Touche une case, puis un chiffre." : `${pluriel(SKX.vides(P), "case")} à remplir`); m.classList.toggle("alerte", !!alerte || (!texte && rouges));
  }
  // Remet à jour les 81 cases et le pavé, sans les recréer : le bouton touché garde sa place au clavier.
  function majSk() {
    const P = partieSk; if (!P || !$("sk-grille")) return;
    const vu = choisieSk >= 0 ? P.cases[choisieSk] : "0", voisines = new Set(choisieSk >= 0 ? SKX.VOISINES[choisieSk] : []);
    document.querySelectorAll("#sk-grille .sk-case").forEach((b, i) => {
      const c = P.cases[i], depart = SKX.donnee(P, i), n = P.notes[i], faute = SKX.faux(P, i);
      const notes = []; if (c === "0" && n) for (let d = 1; d < 10; d++) if (n >> d & 1) notes.push(d);
      b.className = "sk-case" + (depart ? " depart" : "") + (i === choisieSk ? " choisie" : voisines.has(i) ? " voisine" : "") + (vu !== "0" && c === vu && i !== choisieSk ? " pareille" : "") + (faute ? " faute" : "");
      const h = c !== "0" ? `${c}${faute ? '<i aria-hidden="true">✗</i>' : ""}` : notes.length ? `<span class="sk-notes" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<em class="${n >> d & 1 ? (String(d) === vu ? "vu" : "") : "non"}">${d}</em>`).join("")}</span>` : "";
      if (b.innerHTML !== h) b.innerHTML = h;
      b.tabIndex = i === (choisieSk < 0 ? 0 : choisieSk) ? 0 : -1; // une seule étape au clavier ; les flèches font le reste
      b.setAttribute("aria-label", `Ligne ${Math.floor(i / 9) + 1}, colonne ${i % 9 + 1} : ${c !== "0" ? c + (depart ? ", chiffre de départ" : "") : notes.length ? "vide, notes " + notes.join(", ") : "vide"}${faute ? ", erreur" : ""}`);
      if (i === choisieSk) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
    document.querySelectorAll("#sk-chiffres [data-chiffre]").forEach(b => { const d = b.dataset.chiffre; const reste = SKX.reste(P, d), plein = !reste; // un mauvais chiffre ne compte pas comme placé
      b.classList.toggle("plein", plein); b.querySelector("small").textContent = plein ? "✓" : reste; b.setAttribute("aria-label", `${notesSk ? "Note " : ""}${d}, ${plein ? "tous placés" : `encore ${reste}`}`); });
    $("sk-chiffres").classList.toggle("en-notes", notesSk);
    const bn = $("sk-notes"); bn.setAttribute("aria-pressed", String(notesSk)); bn.querySelector("span").textContent = notesSk ? "Notes : oui" : "Notes";
    $("sk-annuler").disabled = !passeSk.length;
  }
  function choisirSk(i) {
    if (!partieSk || partieSk.fini || finSk) return;
    choisieSk = i; aideSk = false; majSk(); messageSk();
  }
  // Garde la partie après un coup ; la première fois, la partie commence vraiment.
  function apresCoupSk() {
    const P = partieSk, premiere = !P.maj;
    if (premiere) { journalMini("sudoku", "debut", { type: P.type, numero: P.numero, niveau: P.niveau }); if (P.type === "libre") SKX.choisir(profilDefi(), P.niveau); }
    battreSk(); SKX.garder(profilDefi(), P); majSk();
  }
  const photoSk = (P) => ({ cases: P.cases, notes: P.notes.slice() });
  function chiffreSk(d) { // 0 : effacer
    const P = partieSk; if (!P || P.fini || finSk) return; aideSk = false;
    if (choisieSk < 0) { messageSk("Touche d'abord une case de la grille.", true); return; }
    if (SKX.donnee(P, choisieSk)) { messageSk("Ce chiffre est là depuis le départ : il ne change pas.", true); return; }
    if (SKX.juste(P, choisieSk)) { messageSk("Ce chiffre est juste : il ne bouge plus.", true); return; }
    if (notesSk && d && P.cases[choisieSk] !== "0") { messageSk("Efface d'abord le chiffre pour y écrire des notes.", true); return; }
    const avant = photoSk(P); if (!(notesSk && d ? SKX.noter(P, choisieSk, d) : SKX.poser(P, choisieSk, d))) return;
    passeSk.push(avant); if (passeSk.length > 200) passeSk.shift();
    apresCoupSk();
    if (SKX.reussie(P)) { finirSk(); return; }
    // Une erreur se voit tout de suite, comme dans les applis de sudoku connues ; elle ne fait jamais perdre.
    if (SKX.faux(P, choisieSk)) { vibrer([40, 30, 40]); SON.jouer("faux"); messageSk(SKX.enDouble(P, choisieSk, d) ? `Il y a déjà un ${d} dans la ligne, la colonne ou le carré.` : "Ce n'est pas le bon chiffre. Essaie encore.", true); return; }
    vibrer(6);
    messageSk();
  }
  function annulerSk() {
    const P = partieSk, a = passeSk.pop(); if (!P || P.fini || finSk || !a) return;
    P.cases = a.cases; P.notes = a.notes; aideSk = false; apresCoupSk(); messageSk();
  }
  function basculerNotesSk() {
    if (finSk) return; notesSk = !notesSk; aideSk = false; majSk();
    messageSk(notesSk ? "Mode notes : écris en petit les chiffres possibles." : "");
  }
  function indiceSk() {
    const P = partieSk; if (!P || P.fini || finSk) return;
    // Le premier demande un second toucher : une grille finie avec un indice ne compte pas pour le record du niveau.
    if (SKX.sansAide(P) && !aideSk) { aideSk = true; messageSk("Avec un indice, pas de record de temps. Touche encore « Indice » pour le voir.", true); return; }
    aideSk = false;
    const avant = photoSk(P), i = SKX.indice(P, choisieSk); if (i < 0) return;
    passeSk.push(avant); choisieSk = i; apresCoupSk(); vibrer(10);
    journalMini("sudoku", "indice", { type: P.type, niveau: P.niveau, rang: P.indices });
    if (SKX.reussie(P)) { finirSk(); return; }
    messageSk(`Un ${P.cases[i]} va ici, ligne ${Math.floor(i / 9) + 1}, colonne ${i % 9 + 1}.`);
  }
  // Grille réussie : le résultat est enregistré tout de suite, l'écran de fin suit après un court instant sur la grille pleine.
  function finirSk() {
    const P = partieSk; finSk = true; clearInterval(minuterieSk); minuterieSk = null;
    const res = SKX.terminer(profilDefi(), P);
    if (P.type === "jour") P.idXp = P.iso;
    res.xp = xpSeul("sudoku", P, true);
    journalMini("sudoku", "fin", { type: P.type, numero: P.numero, niveau: P.niveau, duree_s: P.duree_s, indices: P.indices, erreurs: P.fautes, record: res.nouveauRecord, serie: P.type === "jour" ? res.etat.serie : null });
    choisieSk = -1; majSk(); $("sk-grille").classList.add("gagnee"); messageSk("Grille réussie !"); vibrer(25); SON.jouer("victoire");
    setTimeout(() => { if (partieSk === P && ecranCourant === "sudoku") rendreSkFin(P, res); }, 900);
  }
  function rendreSkFin(P, res) {
    const el = $("ecran-sudoku"), jour = P.type === "jour", e = res.etat, x = e.niveaux[P.niveau], serie = jour ? SKX.serieActuelle(e, P.iso) : 0, N = SKX.NIVEAUX, k = N.findIndex(n => n.id === P.niveau), dessus = N[k + 1];
    const grilleAttend = !!grilleDuJourAJouer(); // un seul bouton vert : la grille du jour, si elle reste à jouer, est mise en avant juste dessous
    barreBac(false);
    const record = res.nouveauRecord ? (res.ancien ? `Nouveau record en ${nomNiveauSk(P.niveau)} ! L'ancien : ${SKX.duree(res.ancien)}.` : `Premier record en ${nomNiveauSk(P.niveau)}.`)
      : !SKX.sansAide(P) ? "Avec un indice, le temps ne compte pas pour le record." : `Record en ${nomNiveauSk(P.niveau)} : ${SKX.duree(x.record)}.`;
    const suite = jour ? e.choix : P.niveau, k2 = SKX.prochain(e, suite), total = SKX.nbGrilles(suite);
    el.innerHTML = `<span class="mode-badge sudoku">${nomPartieSk(P)}</span>
      <div class="panel" style="text-align:center" id="sk-fin"><h2 class="titre-victoire gagne" style="margin:4px 0">Grille réussie !</h2>
        <p class="sk-gros">${SKX.duree(P.duree_s)}</p><p style="margin:2px 0">${jour ? `Niveau ${nomNiveauSk(P.niveau)}. ` : ""}${SKX.texteAide(P).replace(/^./, c => c.toUpperCase())}.</p><p id="sk-record" style="margin:2px 0;font-weight:800">${record}</p>
        ${serie > 1 ? `<p class="my-serie">Série : <strong>${serie} jours de suite</strong>${serie === e.record ? " · ton record" : ""}</p>` : ""}
        ${jour ? `<p class="small" style="margin:10px 0 0">${P.iso === jourParis() ? "Prochain sudoku du jour : demain, dès minuit." : "Il est passé minuit : le nouveau sudoku du jour est arrivé."}</p>` : ""}
        ${res.xp || ""}<div class="actions-fin"><button class="btn${grilleAttend ? "" : " primary"} btn-large" data-sk-niveau="${suite}">${jour ? `Jouer la grille ${k2} (${nomNiveauSk(suite)})` : `Grille suivante : ${k2} sur ${total}`}</button>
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
