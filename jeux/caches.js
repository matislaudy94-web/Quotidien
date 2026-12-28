// Mots cachés : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const rangMc = (n) => n === 1 ? "1<sup>re</sup>" : `${n}<sup>e</sup>`;
  function ouvrirCaches() {
    if (!cachesActif()) { ouvrirAccueil(); return; }
    quitterJeuPrincipal(); revenirJour();
    if (!cachesOuvertTrace) { cachesOuvertTrace = true; journalMini("caches", "ouverture"); }
    partieCaches = null; grilleMc = null; rendreCachesAccueil(); afficherEcran("caches");
  }
  // Ce que le joueur a choisi la dernière fois : le jeu (« mot » : le mot dans le mot, « grille »), le thème de la grille (null :
  // au hasard) et s'il joue sans la liste des mots, avec des indices.
  const cleChoixMc = () => "quotidien_caches_choix_" + profilDefi();
  function choixMc(neuf) {
    const e = store.get(cleChoixMc()) || {}, c = { jeu: e.jeu === "grille" || (!e.jeu && miniEnCours("cachesgrille") && !miniEnCours("caches")) ? "grille" : "mot", theme: MC.THEMES_GRILLE.some(t => t.id === e.theme) ? e.theme : null, indices: e.indices === true };
    if (neuf) { Object.assign(c, neuf); store.set(cleChoixMc(), c); }
    return c;
  }
  function rendreCachesAccueil() {
    const e = MC.lire(profilDefi()), T = MC.TAILLE_SERIE, C = choixMc(), grille = C.jeu === "grille", enCours = { mot: miniEnCours("caches"), grille: miniEnCours("cachesgrille") };
    const carte = (id, nom, dessin, info) => `<button type="button" class="mc-jeu${C.jeu === id ? " on" : ""}" id="mc-jeu-${id}" aria-pressed="${C.jeu === id}">${dessin}<b>${nom}</b><small>${enCours[id] ? "Partie en cours" : info}</small></button>`;
    const mini = (lettres, sel, n) => `<span class="mc-mini" style="--n:${n}" aria-hidden="true">${lettres.split("").map((l, k) => `<i class="${sel.includes(k) ? "s" : ""}">${l}</i>`).join("")}</span>`;
    const pilule = (attr, v, courant, lib) => `<button type="button" data-${attr}="${v}" class="${courant ? "on" : ""}" aria-pressed="${courant}">${lib}</button>`;
    const panneauMot = () => `<div class="panel" id="mc-panneau"><h2 style="margin-top:0">Le mot dans le mot</h2>
        <div class="mc-mot mc-ex" style="--n:9" aria-hidden="true">${"CHATAIGNE".split("").map((l, k) => `<span class="mc-l ${k < 4 ? "sel" : ""}">${l}</span>`).join("")}</div>
        <p class="small" style="text-align:center;margin:0 0 12px">Dans CHÂTAIGNE se cache un animal : le <strong>CHAT</strong>.</p>
        <div class="actions-fin">${enCours.mot ? `<button class="btn primary btn-large" id="mc-reprendre">Reprendre ma série</button><button class="btn btn-large" id="mc-go">Nouvelle série</button>` : `<button class="btn primary btn-large" id="mc-go">Commencer la série</button>`}</div>
        <ul class="regles-defi" style="margin-top:14px">
        <li>Un mot court se cache dans un mot plus long : un <strong>animal</strong>, une <strong>couleur</strong>, une <strong>ville</strong>… La question te dit quoi chercher.</li>
        <li>Touche sa <strong>première lettre</strong>, puis sa <strong>dernière</strong> (ou glisse le doigt de l'une à l'autre), et valide. <strong>Un seul essai</strong> par mot.</li>
        <li>Le mot caché se lit lettre par lettre, d'un seul tenant. <strong>Les accents ne comptent pas</strong> : É = E, Ç = C.</li>
        <li>Une série = <strong>${T} mots</strong>, de plus en plus difficiles. Pas de chrono : un score sur ${T}, ton record et des trophées.</li></ul></div>`;
    const panneauGrille = () => `<div class="panel" id="mc-panneau"><h2 style="margin-top:0">La grille</h2>
        <p class="mc-titre" id="mg-t-mots">Pour trouver les ${MC.MOTS_GRILLE} mots</p>
        <div class="bac-themes" id="mg-indices" role="group" aria-labelledby="mg-t-mots">${pilule("indices", 0, !C.indices, "La liste des mots")}${pilule("indices", 1, C.indices, "Des indices seulement")}</div>
        <p class="small" id="mg-explique" style="margin:4px 0 12px">${C.indices ? "Les mots ne sont pas donnés. « Le roi de la savane » : à toi de penser à LION, puis de le trouver. Bloqué ? Touche un indice : il donne la première lettre." : "Les mots à trouver sont écrits au-dessus de la grille."}</p>
        <p class="mc-titre" id="mg-t-theme">Le thème</p>
        <div class="bac-themes" id="mg-themes" role="group" aria-labelledby="mg-t-theme">${pilule("theme", "", !C.theme, "🎲 Au hasard")}${MC.THEMES_GRILLE.map(t => pilule("theme", t.id, C.theme === t.id, `<i aria-hidden="true">${t.icone}</i> ${esc(t.nom)}`)).join("")}</div>
        <div class="actions-fin" style="margin-top:14px">${enCours.grille ? `<button class="btn primary btn-large" id="mg-reprendre">Reprendre ma grille</button><button class="btn btn-large" id="mg-go">Nouvelle grille</button>` : `<button class="btn primary btn-large" id="mg-go">Jouer une grille</button>`}</div>
        <ul class="regles-defi" style="margin-top:14px">
        <li>Un carré de lettres <strong>bien mélangées</strong> : <strong>${MC.MOTS_GRILLE} mots d'un même thème</strong> s'y cachent.</li>
        <li>Ils se lisent de gauche à droite, de haut en bas ou en diagonale, <strong>jamais à l'envers</strong>.</li>
        <li>Entoure-les un par un : touche la première et la dernière lettre, ou glisse le doigt. Aucun essai n'est compté ; ton <strong>temps</strong> est donné à la fin.</li></ul></div>`;
    $("ecran-caches").innerHTML = `<span class="mode-badge caches">Mots cachés</span><h2 class="titre-ecran" style="margin-top:4px">À quoi veux-tu jouer ?</h2>${boutonRegles("caches")}
      <div class="mc-jeux" role="group" aria-label="Choisis ton jeu">${carte("mot", "Le mot dans le mot", mini("CHATAIGNE", [0, 1, 2, 3], 9), `${T} mots à débusquer`)}${carte("grille", "La grille", mini("LUNEIKAOSRTN", [0, 4, 8], 4), `${MC.MOTS_GRILLE} mots mêlés`)}</div>
      ${grille ? panneauGrille() : panneauMot()}
      <div class="carte-xp"><div class="ligne"><div class="niv">${e.meilleur != null ? `${e.meilleur}<small>/${T}</small>` : "– <small>pas encore de score</small>"}</div><div class="xp-txt">Meilleur score</div></div>
        <div class="sous">${e.series} série${e.series > 1 ? "s" : ""} jouée${e.series > 1 ? "s" : ""}${e.repondues ? ` · ${Math.round(100 * e.bonnes / e.repondues)} % de mots trouvés` : ""} · ${MC.BANQUE.questions.length} mots dans la banque<br>${e.grilles ? `${e.grilles} grille${e.grilles > 1 ? "s" : ""} finie${e.grilles > 1 ? "s" : ""} · record : ${MC.duree(e.meilleurTemps)}` : "Aucune grille finie pour l'instant"}</div></div>`;
    const clic = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    // Changer un choix redessine l'écran sans le faire bouger, et rend la main au bouton touché.
    const choisir = (neuf, sel) => { const y = window.scrollY; choixMc(neuf); rendreCachesAccueil(); window.scrollTo(0, y); const b = document.querySelector("#ecran-caches " + sel); if (b) b.focus({ preventScroll: true }); };
    ["mot", "grille"].forEach(j => clic("mc-jeu-" + j, () => choisir({ jeu: j }, "#mc-jeu-" + j)));
    document.querySelectorAll("#mg-indices [data-indices]").forEach(b => b.addEventListener("click", () => choisir({ indices: b.dataset.indices === "1" }, `[data-indices="${b.dataset.indices}"]`)));
    document.querySelectorAll("#mg-themes [data-theme]").forEach(b => b.addEventListener("click", () => choisir({ theme: b.dataset.theme || null }, `[data-theme="${b.dataset.theme}"]`)));
    clic("mc-go", lancerCaches); clic("mc-reprendre", () => reprendreMini("caches"));
    clic("mg-go", lancerGrilleMc); clic("mg-reprendre", reprendreGrilleMc);
    brancherNav($("ecran-caches"));
  }
  function lancerCaches() {
    const e = MC.lire(profilDefi());
    partieCaches = { serie: MC.tirerSerie(e.vues), i: 0, reponses: [], indices: [], debut: Date.now() };
    garderMini("caches", partieCaches);
    journalMini("caches", "debut", { questions: partieCaches.serie.map(q => q.id) });
    rendreCachesQuestion();
  }
  function rendreCachesQuestion() {
    const P = partieCaches, q = P.serie[P.i]; P.sel = null; glisseMc = null; grilleMc = null;
    if (!Array.isArray(P.indices)) P.indices = [];
    $("ecran-caches").innerHTML = `<div class="defi-tete"><div><span class="mode-badge caches">Mots cachés</span><div class="palier">Mot ${P.i + 1} <small>/ ${P.serie.length}</small></div></div>
        <span class="tag ${q.difficulte === "facile" ? "facile" : q.difficulte === "moyen" ? "intermediaire" : "difficile"}">${LIB_NIV_INTRUS[q.difficulte]}</span></div>
      ${pastillesIntrus(P)}
      <p class="intrus-consigne"><span aria-hidden="true">${q.icone}</span> ${esc(q.question)}</p>
      <div class="mc-mot ${q.lettres.length > 9 ? "long" : ""}" id="mc-mot" style="--n:${q.lettres.length}" role="group" aria-label="Les ${q.lettres.length} lettres du mot">${q.lettres.split("").map((l, k) => `<button class="mc-l" data-k="${k}" aria-label="Lettre ${k + 1} : ${l}" aria-pressed="false">${l}</button>`).join("")}</div>
      <p class="mc-choix" id="mc-choix" aria-live="polite"></p>
      <div class="mc-boutons" id="mc-boutons"><button class="btn" id="mc-effacer">Effacer</button><button class="btn primary" id="mc-valider">Valider</button></div>
      <div class="mc-indice" id="mc-indice"></div>
      <div id="mc-retour" aria-live="polite"></div>
      <div class="actions" style="margin-top:14px"><button class="btn-rouge" data-ecran="accueil">Quitter</button></div>`;
    // Un toucher choisit une lettre ; un glissé du doigt (ou de la souris, bouton enfoncé) étend la sélection de la lettre de départ à celle survolée.
    const zone = $("mc-mot");
    const rang = (el) => { const b = el && el.closest ? el.closest(".mc-l") : null; return b && zone.contains(b) ? +b.dataset.k : -1; };
    zone.addEventListener("pointerdown", (e) => { const k = rang(e.target); glisseMc = k < 0 ? null : { depart: k, bouge: false }; });
    zone.addEventListener("pointermove", (e) => {
      if (!glisseMc || P.reponses[P.i]) return;
      if (e.pointerType === "mouse" && !e.buttons) { glisseMc = null; return; }
      const k = rang(document.elementFromPoint(e.clientX, e.clientY));
      if (k < 0 || (k === glisseMc.depart && !glisseMc.bouge)) return;
      glisseMc.bouge = true; choisirMc({ a: glisseMc.depart, b: k });
    });
    const finGlisse = () => { const g = glisseMc; setTimeout(() => { if (glisseMc === g) glisseMc = null; }, 0); }; // après le « click » qui suit le lever du doigt, sans toucher au geste suivant
    zone.addEventListener("pointerup", finGlisse); zone.addEventListener("pointercancel", finGlisse);
    zone.addEventListener("click", (e) => { const k = rang(e.target); if (k < 0 || (glisseMc && glisseMc.bouge)) return; toucherMc(k); });
    $("mc-effacer").addEventListener("click", () => choisirMc(null));
    $("mc-valider").addEventListener("click", validerMc);
    choisirMc(null); rendreIndiceMc();
    brancherNav($("ecran-caches"));
    window.scrollTo(0, 0);
  }
  // Première lettre touchée : le début. Deuxième : la fin (dans un sens ou dans l'autre). Troisième : on recommence à cette lettre.
  function toucherMc(k) {
    const P = partieCaches; if (!P || P.reponses[P.i]) return;
    const s = P.sel;
    choisirMc(!s ? { a: k, b: k } : s.a === s.b ? (k === s.a ? null : { a: s.a, b: k }) : { a: k, b: k });
    vibrer(8);
  }
  function choisirMc(sel) {
    const P = partieCaches, q = P.serie[P.i]; if (P.reponses[P.i]) return;
    P.sel = sel;
    const d = sel ? Math.min(sel.a, sel.b) : -1, f = sel ? Math.max(sel.a, sel.b) : -1, n = sel ? f - d + 1 : 0, lu = sel ? q.lettres.slice(d, f + 1) : "";
    document.querySelectorAll("#mc-mot .mc-l").forEach((b, k) => { const on = k >= d && k <= f; b.classList.toggle("sel", on); b.setAttribute("aria-pressed", String(on)); });
    const entier = n === q.lettres.length;
    $("mc-choix").innerHTML = !sel ? "Touche la première lettre du mot caché, puis la dernière."
      : n === 1 ? `<b>${lu}</b>… touche maintenant sa dernière lettre.`
      : n < MC.MIN_LETTRES ? `<b>${lu}</b> · trop court : au moins ${MC.MIN_LETTRES} lettres.`
      : entier ? `C'est le mot entier : le mot caché est plus court.`
      : `<b>${lu}</b> · ${n} lettres`;
    $("mc-valider").disabled = n < MC.MIN_LETTRES || entier; $("mc-effacer").disabled = !sel;
  }
  // L'indice (facultatif, sans pénalité sur le score) : le nombre de lettres du mot caché. Il compte pour le trophée « Sans filet ».
  function rendreIndiceMc() {
    const P = partieCaches, q = P.serie[P.i], n = q.fin - q.debut + 1;
    $("mc-indice").innerHTML = P.indices[P.i] ? `<p class="dit">💡 Le mot caché fait ${n} lettres.</p>` : `<button id="mc-indice-btn">💡 Un indice : combien de lettres ?</button>`;
    if ($("mc-indice-btn")) $("mc-indice-btn").addEventListener("click", () => {
      if (P.reponses[P.i] || P.indices[P.i]) return;
      P.indices[P.i] = true; garderMini("caches", P); journalMini("caches", "indice", { question: q.id }); rendreIndiceMc(); });
  }
  function validerMc() {
    const P = partieCaches; if (!P || P.reponses[P.i] || !P.sel) return;
    const q = P.serie[P.i], r = MC.juger(q, P.sel.a, P.sel.b);
    P.reponses[P.i] = { id: q.id, choix: r.choix, juste: r.juste, indice: !!P.indices[P.i] }; P.sel = null; garderMini("caches", P);
    vibrer(r.juste ? 25 : [40, 30, 40]); SON.jouer(r.juste ? "bon" : "faux");
    // Les lettres du mot caché se relèvent en vert ; une mauvaise sélection reste marquée en rouge pointillé.
    document.querySelectorAll("#mc-mot .mc-l").forEach((b, k) => {
      b.disabled = true; b.classList.remove("sel"); b.removeAttribute("aria-pressed");
      b.classList.add(k >= q.debut && k <= q.fin ? "juste" : k >= r.debut && k <= r.fin ? "faux" : "eteint");
    });
    $("mc-choix").remove(); $("mc-boutons").remove(); $("mc-indice").remove();
    const d = MC.decouper(q), derniere = P.i === P.serie.length - 1;
    $("mc-retour").innerHTML = `<div class="panel retour-intrus ${r.juste ? "bon" : "rate"}">
      <p class="verdict">${r.juste ? `✅ Bien vu : <b>${esc(q.cache)}</b> !` : `❌ Raté : c'était <b>${esc(q.cache)}</b>.`}</p>
      <p class="mc-ecrit">${esc(d.avant)}<b>${esc(d.dedans)}</b>${esc(d.apres)}</p>
      <p class="small" style="margin:0">De la ${rangMc(q.debut + 1)} à la ${rangMc(q.fin + 1)} lettre.${d.dedans !== q.cache ? " Les accents ne comptent pas." : ""}${r.juste ? "" : ` Ta sélection : ${esc(r.choix)}.`}</p>
      ${q.note ? `<p class="small" style="margin:6px 0 0">${esc(q.note)}</p>` : ""}
      <button class="btn primary btn-large" id="mc-suite" style="margin-top:12px">${derniere ? "Voir mon résultat" : "Mot suivant →"}</button></div>`;
    document.querySelector("#ecran-caches .pastilles").outerHTML = pastillesIntrus(P);
    const bs = $("mc-suite"); bs.addEventListener("click", () => { if (derniere) finCaches(); else { P.i++; garderMini("caches", P); rendreCachesQuestion(); } });
    setTimeout(() => { bs.scrollIntoView({ behavior: "smooth", block: "nearest" }); bs.focus({ preventScroll: true }); }, 120);
  }
  function finCaches() {
    const P = partieCaches; if (!P || P.fini) return; P.fini = true; grilleMc = null; oublierMini("caches");
    const score = P.reponses.filter(r => r.juste).length, total = P.serie.length, indices = (P.indices || []).filter(Boolean).length;
    const res = MC.enregistrerSerie(profilDefi(), { score, total, indices, ids: P.serie.map(q => q.id) });
    journalMini("caches", "fin", { score, total, indices, questions: P.reponses.map(r => ({ id: r.id, juste: r.juste, indice: r.indice })), duree_s: Math.round((Date.now() - P.debut) / 1000) });
    const msg = score === total ? "Parfait, aucun mot ne t'a échappé !" : score >= total - 1 ? "Très bien joué !" : score >= Math.ceil(total / 2) ? "Pas mal ! Regarde où se cachaient les autres." : "Pas facile ! Regarde où ils se cachaient : la prochaine série sera différente.";
    $("ecran-caches").innerHTML = `<span class="mode-badge caches">Mots cachés</span>
      <div class="panel" style="text-align:center"><h2 class="titre-victoire ${score >= Math.ceil(total / 2) ? "gagne" : ""}" style="margin:4px 0">${score}/${total}</h2>
        <p>${msg}</p>${pastillesIntrus(P)}
        ${res.nouveauRecord ? `<p style="font-family:var(--title);font-weight:700;font-size:20px;color:var(--c3e);margin:8px 0 0">Nouveau record !</p>` : ""}
        ${res.badges.length ? `<div class="recompenses" style="margin-top:10px"><ul>${res.badges.map(b => `<li><span class="ico">${b.icone}</span>Trophée : ${b.nom}</li>`).join("")}</ul></div>` : ""}
        ${xpSeul("caches", P, score === total || res.nouveauRecord)}<div class="actions-fin"><button class="btn primary btn-large" id="mc-rejouer">Rejouer (${total} nouveaux mots)</button>
          <div class="rang"><button class="btn" id="mc-partager">Partager mon score</button><button class="btn autres" data-ecran="accueil">Autres jeux</button></div></div>
        <p class="small lien-partage hidden" id="mc-partage-ok"></p></div>
      <div class="panel"><h2>Où ils se cachaient</h2>${P.serie.map((q, k) => { const r = P.reponses[k], d = MC.decouper(q);
        return `<div class="expl-intrus mc ${r.juste ? "juste" : "faux"}"><p class="t">${r.juste ? "✓" : "✗"} ${esc(d.avant)}<b>${esc(d.dedans)}</b>${esc(d.apres)} → ${esc(q.cache)}${r.indice ? " 💡" : ""}</p>
          <p class="small" style="margin:2px 0">${esc(q.themeNom)}${r.juste ? "" : ` · ta sélection : ${esc(r.choix)}`}</p>${q.note ? `<p class="small" style="margin:2px 0">${esc(q.note)}</p>` : ""}</div>`; }).join("")}</div>`;
    if (score === total) confettis();
    $("mc-rejouer").addEventListener("click", lancerCaches);
    $("mc-partager").addEventListener("click", async () => {
      const m = await partagerScore(MC.textePartage(P.reponses, total), $("mc-partage-ok"));
      journalMini("caches", "partage", { methode: m }); });
    brancherNav($("ecran-caches"));
    window.scrollTo(0, 0);
  }
  function lancerGrilleMc() {
    const e = MC.lire(profilDefi()), C = choixMc(), theme = C.theme || MC.choisirTheme(e.themesGrille), G = theme && MC.creerGrille(theme);
    if (!G) { rendreCachesAccueil(); return; }
    grilleMc = { grille: G, serie: G.mots, i: 0, reponses: [], debut: Date.now(), indices: C.indices, lettres: [] };
    garderMini("cachesgrille", grilleMc);
    journalMini("caches", "grille_debut", C.indices ? { theme: G.theme, indices: true } : { theme: G.theme });
    rendreGrilleMc();
  }
  // Remet la grille gardée en route ; la pause ne compte pas dans le temps.
  function reprendreGrilleMc() {
    const s = miniEnCours("cachesgrille"), p = s && s.partie;
    if (!p || !p.grille || !Array.isArray(p.grille.mots) || String(p.grille.lettres).length !== MC.COTE * MC.COTE) { oublierMini("cachesgrille"); naviguer("caches"); return; }
    p.debut += Date.now() - s.maj; p.i = p.reponses.length;
    quitterJeuPrincipal(); revenirJour();
    grilleMc = p; afficherEcran("caches"); garderMini("cachesgrille", p); rendreGrilleMc();
  }
  const htmlCasesMg = (P, balise) => { const G = P.grille, teinte = {};
    P.reponses.forEach(k => MC.casesDuMot(G.mots[k]).forEach(c => { if (teinte[c] == null) teinte[c] = k; }));
    return G.lettres.split("").map((l, k) => balise === "span" ? `<span class="mg-c ${teinte[k] != null ? "trouve t" + teinte[k] : ""}">${l}</span>`
      : `<button class="mg-c ${teinte[k] != null ? "trouve t" + teinte[k] : ""}" data-k="${k}" aria-label="Ligne ${Math.floor(k / G.cote) + 1}, colonne ${k % G.cote + 1} : ${l}${teinte[k] != null ? ", déjà entourée" : ""}">${l}</button>`).join(""); };
  function rendreGrilleMc() {
    const P = grilleMc, G = P.grille; partieCaches = null; glisseMg = null; P.sel = null; if (!Array.isArray(P.lettres)) P.lettres = [];
    $("ecran-caches").innerHTML = `<div class="defi-tete"><div>${P.indices ? "" : `<span class="mode-badge caches">Mots cachés · la grille</span>`}<div class="palier"><span aria-hidden="true">${G.icone}</span> ${esc(G.themeNom)} <small id="mg-compte"></small></div></div></div>
      <ul class="mg-liste${P.indices ? " indices" : ""}" id="mg-liste" aria-label="${P.indices ? "Les indices : touche un indice pour voir la première lettre" : "Les mots à trouver"}"></ul>
      <div class="mg-grille${P.indices ? " avec-indices" : ""}" id="mg-grille" role="group" aria-label="Grille de ${G.cote} lettres sur ${G.cote}">${htmlCasesMg(P)}</div>
      <p class="mc-choix" id="mg-choix" aria-live="polite">Touche la première lettre d'un mot, puis la dernière. Ou glisse le doigt dessus.</p>
      <div class="actions" style="margin-top:6px"><button class="btn-rouge" data-ecran="accueil">Quitter</button></div>`;
    const zone = $("mg-grille");
    const rang = (el) => { const b = el && el.closest ? el.closest(".mg-c") : null; return b && zone.contains(b) ? +b.dataset.k : -1; };
    const lever = () => {
      if (glisseMg && glisseMg.bouge && P.sel && !P.fini) { const { a, b } = P.sel; if (a !== b) tenterMg(a, b); }
      const g = glisseMg; setTimeout(() => { if (glisseMg === g) glisseMg = null; }, 0); // après le « click » qui suit le lever du doigt
    };
    zone.addEventListener("pointerdown", (e) => { const k = rang(e.target); glisseMg = k < 0 ? null : { depart: k, bouge: false };
      if (glisseMg) { window.addEventListener("pointerup", lever, { once: true }); window.addEventListener("pointercancel", lever, { once: true }); } });
    zone.addEventListener("pointermove", (e) => {
      if (!glisseMg || P.fini) return;
      if (e.pointerType === "mouse" && !e.buttons) { glisseMg = null; return; }
      const k = rang(document.elementFromPoint(e.clientX, e.clientY));
      if (k < 0 || (k === glisseMg.depart && !glisseMg.bouge)) return;
      glisseMg.bouge = true; P.sel = { a: glisseMg.depart, b: MC.aimanter(glisseMg.depart, k) }; peindreGrilleMc();
    });
    zone.addEventListener("click", (e) => { const k = rang(e.target); if (k < 0 || (glisseMg && glisseMg.bouge)) return; toucherMg(k); });
    // Un indice touché montre la première lettre du mot (sans pénalité).
    $("mg-liste").addEventListener("click", (e) => { const b = e.target.closest("[data-mot]"); if (!b || P.fini) return; const k = Number(b.dataset.mot); if (P.lettres.includes(k)) return;
      P.lettres.push(k); garderMini("cachesgrille", P); vibrer(8); peindreGrilleMc(); const n = document.querySelector(`#mg-liste [data-mot="${k}"]`); if (n) n.focus({ preventScroll: true }); });
    peindreGrilleMc();
    brancherNav($("ecran-caches"));
    window.scrollTo(0, 0);
  }
  // Sans la liste : l'indice et le nombre de lettres ; touché, il montre aussi la première lettre.
  const htmlIndiceMg = (P, m, k) => { const vue = P.lettres.includes(k), n = m.lettres.length, t = MC.indiceGrille(P.grille.theme, m.mot);
    return `<li><button type="button" data-mot="${k}" aria-label="${esc(t)}, ${n} lettres${vue ? `, commence par ${m.lettres[0]}` : ""}">${esc(t)} <i aria-hidden="true">${vue ? `${m.lettres[0]}${"·".repeat(n - 1)}` : `(${n})`}</i></button></li>`; };
  // Met à jour les couleurs sans reconstruire la grille : mots entourés (une couleur par mot, la même dans la liste), sélection en cours.
  function peindreGrilleMc() {
    const P = grilleMc, G = P.grille, teinte = {}, sel = new Set(P.sel ? MC.chemin(P.sel.a, P.sel.b) || [P.sel.a] : []);
    P.reponses.forEach(k => MC.casesDuMot(G.mots[k]).forEach(c => { if (teinte[c] == null) teinte[c] = k; }));
    document.querySelectorAll("#mg-grille .mg-c").forEach((b, k) => { b.className = "mg-c" + (teinte[k] != null ? " trouve t" + teinte[k] : "") + (sel.has(k) ? " sel" : ""); });
    $("mg-liste").innerHTML = G.mots.map((m, k) => P.reponses.includes(k) ? `<li class="trouve t${k}" aria-label="${esc(m.mot)}, trouvé"><span aria-hidden="true">✓ </span>${esc(m.mot)}</li>` : P.indices ? htmlIndiceMg(P, m, k) : `<li>${esc(m.mot)}</li>`).join("");
    $("mg-compte").textContent = `${P.reponses.length} / ${G.mots.length}`;
  }
  // Première case touchée : le début. Deuxième, si elle est alignée avec la première : le trait est jugé. Sinon on repart de cette case.
  function toucherMg(k) {
    const P = grilleMc; if (!P || P.fini) return;
    const s = P.sel;
    if (s && s.a !== k && MC.chemin(s.a, k)) { tenterMg(s.a, k); return; }
    P.sel = s && s.a === k ? null : { a: k, b: k }; vibrer(8); peindreGrilleMc();
    $("mg-choix").textContent = P.sel ? "Touche maintenant la dernière lettre du mot." : "Touche la première lettre d'un mot, puis la dernière. Ou glisse le doigt dessus.";
  }
  function tenterMg(a, b) {
    const P = grilleMc, G = P.grille, r = MC.jugerGrille(G, a, b), deja = r.mot >= 0 && P.reponses.includes(r.mot);
    P.sel = null;
    if (r.mot >= 0 && !deja) {
      P.reponses.push(r.mot); P.i = P.reponses.length;
      vibrer(25); SON.jouer("bon"); peindreGrilleMc();
      const reste = G.mots.length - P.reponses.length;
      $("mg-choix").innerHTML = `✅ <b>${esc(G.mots[r.mot].mot)}</b> ! ${reste ? `Encore ${reste} mot${reste > 1 ? "s" : ""}.` : "C'était le dernier."}`;
      if (reste) garderMini("cachesgrille", P); else { P.termine = Date.now(); setTimeout(() => finGrilleMc(P), 700); }
      return;
    }
    vibrer([30, 30, 30]); SON.jouer("faux"); peindreGrilleMc();
    r.cases.forEach(c => { const el = document.querySelector(`#mg-grille [data-k="${c}"]`); if (el) { el.classList.add("rate"); setTimeout(() => el.classList.remove("rate"), 420); } });
    $("mg-choix").textContent = deja ? "Ce mot est déjà entouré." : P.indices ? "Ce n'est pas un des mots à trouver." : "Ce n'est pas un mot de la liste.";
  }
  function finGrilleMc(P) {
    if (!P || P.fini) return; P.fini = true; oublierMini("cachesgrille");
    const G = P.grille, duree_s = Math.max(1, Math.round(((P.termine || Date.now()) - P.debut) / 1000));
    const res = MC.enregistrerGrille(profilDefi(), { theme: G.theme, duree_s });
    const xp = xpSeul("caches", P, res.nouveauRecord);
    journalMini("caches", "grille_fin", Object.assign({ theme: G.theme, mots: G.mots.length, duree_s }, P.indices ? { indices: true, lettres: P.lettres.length } : {}));
    if (ecranCourant !== "caches" || grilleMc !== P) return; // quittée pendant la courte attente : le résultat est enregistré, l'écran n'est pas repris
    $("ecran-caches").innerHTML = `<span class="mode-badge caches">Mots cachés · la grille</span>
      <div class="panel" style="text-align:center"><h2 class="titre-victoire gagne" style="margin:4px 0">Grille finie !</h2>
        <p><span aria-hidden="true">${G.icone}</span> ${esc(G.themeNom)} : ${G.mots.length} mots débusqués en <strong>${MC.duree(duree_s)}</strong>${P.indices ? ", sans la liste" : ""}.</p>
        ${res.nouveauRecord ? `<p style="font-family:var(--title);font-weight:700;font-size:20px;color:var(--c3e);margin:8px 0 0">Nouveau record !</p>` : `<p class="small" style="margin:6px 0 0">Ton record : ${MC.duree(res.etat.meilleurTemps)}</p>`}
        ${res.badges.length ? `<div class="recompenses" style="margin-top:10px"><ul>${res.badges.map(b => `<li><span class="ico">${b.icone}</span>Trophée : ${b.nom}</li>`).join("")}</ul></div>` : ""}
        <div class="mg-grille mini" aria-hidden="true">${htmlCasesMg(P, "span")}</div>
        ${xp}<div class="actions-fin"><button class="btn primary btn-large" id="mg-rejouer">Nouvelle grille</button>
          <div class="rang"><button class="btn" id="mg-partager">Partager mon temps</button><button class="btn autres" data-ecran="accueil">Autres jeux</button></div></div>
        <p class="small lien-partage hidden" id="mg-partage-ok"></p></div>`;
    confettis(); SON.jouer("victoire");
    $("mg-rejouer").addEventListener("click", lancerGrilleMc);
    $("mg-partager").addEventListener("click", async () => {
      const m = await partagerScore(MC.textePartageGrille(G.themeNom, G.mots.length, duree_s, P.indices), $("mg-partage-ok"));
      journalMini("caches", "grille_partage", { methode: m }); });
    brancherNav($("ecran-caches"));
    window.scrollTo(0, 0);
  }
