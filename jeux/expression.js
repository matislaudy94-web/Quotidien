// Expression mystère : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const LIB_NIV_EXPR = { facile: "Facile", intermediaire: "Moyen", difficile: "Difficile" };
  const TAG_NIV_EXPR = { facile: "facile", intermediaire: "intermediaire", difficile: "difficile" };
  function ouvrirExpression() {
    quitterJeuPrincipal(); revenirJour();
    if (!exprOuvertTrace) { exprOuvertTrace = true; journalMini("expression", "ouverture"); }
    partieExpr = null; rendreExprAccueil(); afficherEcran("expression");
  }
  function rendreExprAccueil() {
    const ex = EX.lire(profilDefi()), el = $("ecran-expression");
    if (!EX.partiePossible()) { el.innerHTML = `<div class="vide"><div class="ico">💬</div>Pas assez d'expressions vérifiées pour composer une partie.</div>`; return; }
    el.innerHTML = `<span class="mode-badge expr">Expression mystère</span><h2 class="titre-ecran" style="margin-top:4px">Retrouve le mot qui manque</h2>${boutonRegles("expression")}
      <div class="panel" style="margin-top:8px">
        <p class="expr-demo">« Avoir la tête dans les <span class="trou">______</span> »</p>
        <div class="actions-fin">${miniEnCours("expression") ? `<button class="btn primary btn-large" id="expr-reprendre">Reprendre ma partie</button><button class="btn btn-large" id="expr-go">Nouvelle partie</button>` : `<button class="btn primary btn-large" id="expr-go">Jouer</button>`}</div>
        <details class="regles-bref"${ex.parties || miniEnCours("expression") ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="regles-defi">
          <li>Une expression française, un mot manquant, un <strong>indice</strong> sur son sens et <strong>4 propositions</strong>.</li>
          <li>Touche une proposition (tu peux changer d'avis), puis <strong>Valider</strong>. Tu découvres le sens et un exemple.</li>
          <li><strong>${EX.TAILLE} expressions</strong> par partie, de plus en plus difficiles · environ 2 à 4 minutes.</li>
          <li><strong>+${PROG.BAREME.expression} XP</strong> pour chaque expression trouvée pour la première fois.</li></ul></details></div>
      ${ex.parties ? `<div class="carte-xp"><div class="ligne"><div class="niv">${ex.meilleur}<small>/${EX.TAILLE}</small></div><div class="xp-txt">Meilleur score</div></div>
        <div class="sous">${ex.parties} partie${ex.parties > 1 ? "s" : ""} · ${Math.round(100 * ex.bonnes / Math.max(1, ex.repondues))} % de bonnes réponses · ${ex.trouvees.length}/${EX.BANQUE.expressions.length} expressions trouvées</div></div>` : ""}`;
    $("expr-go").addEventListener("click", lancerExpression); if ($("expr-reprendre")) $("expr-reprendre").addEventListener("click", () => reprendreMini("expression"));
    brancherNav(el);
  }
  function lancerExpression() {
    const ex = EX.lire(profilDefi());
    const q = EX.tirerPartie(ex.vues); if (!q) return rendreExprAccueil();
    partieExpr = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), q, i: 0, choix: null, reponses: [], debut: Date.now(), fini: false };
    garderMini("expression", partieExpr);
    journalMini("expression", "debut", { expressions: q.map(x => x.id) });
    rendreExprQuestion();
  }
  function htmlTexteExpr(x, mot, classe) {
    const [avant, apres] = x.texte.split("___");
    const trou = `<span class="trou ${classe || ""}">${mot ? esc(mot.toLowerCase()) : "______"}</span>`;
    // Le guillemet fermant reste collé au dernier mot (jamais seul sur une ligne) ; espaces insécables comme en typographie française.
    const m = apres.match(/^(.*?)(\S*)$/);
    return apres.trim()
      ? `«&nbsp;${esc(avant)}${trou}${esc(m[1])}<span class="insecable">${esc(m[2])}&nbsp;»</span>`
      : `«&nbsp;${esc(avant)}<span class="insecable">${trou}&nbsp;»</span>`;
  }
  function rendreExprQuestion() {
    const P = partieExpr, x = P.q[P.i];
    P.choix = null;
    $("ecran-expression").innerHTML = `<div class="defi-tete"><div><span class="mode-badge expr">Expression mystère</span><div class="palier">Expression ${P.i + 1} <small>/ ${P.q.length}</small></div></div>
        <span class="tag ${TAG_NIV_EXPR[x.difficulte]}">${LIB_NIV_EXPR[x.difficulte]}</span></div>
      <div class="barre-expr" role="progressbar" aria-label="Avancement de la partie" aria-valuemin="0" aria-valuemax="${P.q.length}" aria-valuenow="${P.i}"><i style="width:${100 * P.i / P.q.length}%"></i></div>
      <div class="carte-expr"><p class="expr-texte" id="expr-texte">${htmlTexteExpr(x)}</p><p class="expr-indice"><span aria-hidden="true">💡</span> <b>Indice :</b> ${esc(x.indice)}</p></div>
      <div class="expr-props" role="radiogroup" aria-label="Propositions">${x.propositions.map(m => `<button class="tile ep" role="radio" aria-checked="false" data-prop="${esc(m)}"><span>${esc(m)}</span></button>`).join("")}</div>
      <button class="btn primary btn-large" id="expr-valider" disabled style="margin-top:14px">Valider</button>
      <div id="expr-retour" aria-live="polite"></div>
      <div class="actions" style="margin-top:12px"><button class="btn-rouge" data-ecran="accueil">Quitter</button></div>`;
    const el = $("ecran-expression");
    el.querySelectorAll("[data-prop]").forEach(b => b.addEventListener("click", () => choisirExpr(b.dataset.prop)));
    $("expr-valider").addEventListener("click", validerExpr);
    brancherNav(el);
    window.scrollTo(0, 0);
  }
  function choisirExpr(m) {
    const P = partieExpr; if (!P || P.reponses[P.i]) return;
    P.choix = m; vibrer(8);
    $("ecran-expression").querySelectorAll("[data-prop]").forEach(b => { const on = b.dataset.prop === m; b.classList.toggle("sel", on); b.setAttribute("aria-checked", on); });
    $("expr-texte").innerHTML = htmlTexteExpr(P.q[P.i], m, "rempli");
    $("expr-valider").disabled = false;
  }
  function validerExpr() {
    const P = partieExpr; if (!P || !P.choix || P.reponses[P.i]) return; // un seul enregistrement, même en cas de clics répétés
    const x = P.q[P.i], juste = P.choix === x.mot;
    P.reponses[P.i] = { id: x.id, choix: P.choix, juste }; garderMini("expression", P);
    vibrer(juste ? 25 : [40, 30, 40]); SON.jouer(juste ? "bon" : "faux");
    $("expr-valider").disabled = true; $("expr-valider").classList.add("hidden");
    $("ecran-expression").querySelectorAll("[data-prop]").forEach(b => {
      b.disabled = true; const m = b.dataset.prop;
      if (m === x.mot) { b.classList.remove("sel"); b.classList.add("juste"); b.querySelector("span").textContent = "✓ " + m; }
      else if (m === P.choix) { b.classList.remove("sel"); b.classList.add("faux"); b.querySelector("span").textContent = "✗ " + m; }
      else b.classList.add("eteint");
    });
    $("expr-texte").innerHTML = htmlTexteExpr(x, x.mot, juste ? "juste" : "corrige");
    document.querySelector("#ecran-expression .barre-expr i").style.width = `${100 * (P.i + 1) / P.q.length}%`;
    const derniere = P.i === P.q.length - 1;
    $("expr-retour").innerHTML = `<div class="panel retour-intrus ${juste ? "bon" : "rate"}">
      <p class="verdict">${juste ? "✅ Bonne réponse !" : `❌ Raté : la bonne réponse était <b>${esc(x.mot)}</b>.`}</p>
      <p class="expr-complete">« ${esc(x.complete)} »</p>
      <p style="margin:6px 0 0"><strong>Sens :</strong> ${esc(x.sens)}</p>
      <p class="small" style="margin:6px 0 0"><strong>Exemple :</strong> ${esc(x.exemple)}</p>
      <button class="btn primary btn-large" id="expr-suite" style="margin-top:12px">${derniere ? "Voir mon résultat" : "Expression suivante →"}</button></div>`;
    const bs = $("expr-suite");
    bs.addEventListener("click", () => { bs.disabled = true; if (derniere) finExpression(); else { P.i++; rendreExprQuestion(); } });
    setTimeout(() => { bs.scrollIntoView({ behavior: "smooth", block: "nearest" }); bs.focus({ preventScroll: true }); }, 120);
  }
  function finExpression() {
    const P = partieExpr; if (!P || P.fini) return; P.fini = true; oublierMini("expression");
    const score = P.reponses.filter(r => r.juste).length, total = P.q.length, duree_s = Math.round((Date.now() - P.debut) / 1000);
    const trouvees = P.reponses.filter(r => r.juste).map(r => r.id);
    const res = EX.enregistrerPartie(profilDefi(), { id: P.id, score, total, vues: P.q.map(x => x.id), trouvees, duree_s });
    const xp = PROG.enregistrerExpression(profil(), { id: P.id, trouvees, score, total, duree_s, jour: jourParis() }, jourParis());
    journalMini("expression", "fin", { score, total, duree_s, nouvelles: xp.nouvelles.length, xp: xp.gains ? xp.gains.xp : 0, expressions: P.reponses.map(r => ({ id: r.id, juste: r.juste })) });
    const g = xp.gains;
    const lignes = g ? [g.nouvelles ? `<li><span class="ico">💬</span>${g.nouvelles} expression${g.nouvelles > 1 ? "s" : ""} trouvée${g.nouvelles > 1 ? "s" : ""} pour la première fois<span class="plus">+${g.xpPartie} XP</span></li>` : ""]
      .concat(g.objectifs.map(o => `<li><span class="ico">🎯</span>Objectif : ${o.titre}<span class="plus">+${o.xp} XP</span></li>`))
      .concat(g.badges.map(b => `<li><span class="ico">${b.icone}</span>Badge : ${b.nom}<span class="plus">+${PROG.BAREME.badge} XP</span></li>`)).filter(Boolean) : [];
    const recompense = g && g.xp > 0 ? `<div class="recompenses" id="bloc-recompenses"><div class="gain-xp">+${g.xp} <small>XP</small></div>
        ${g.montee ? `<div class="montee">Niveau supérieur ! <b>${g.niveauApres.n} — ${g.niveauApres.nom}</b></div>` : ""}<ul>${lignes.join("")}</ul></div>`
      : `<p class="small" style="margin:10px 0 0">${score ? "Aucune XP cette fois : ces expressions avaient déjà été trouvées." : "Aucune XP cette fois : il faut trouver une expression pour en gagner."}</p>`;
    const msg = score === total ? "Parfait, tu connais tes expressions !" : score >= total - 1 ? "Très bien joué !" : score >= Math.ceil(total / 2) ? "Pas mal ! Relis les expressions ratées." : "Pas facile ! Chaque partie t'en fait découvrir de nouvelles.";
    $("ecran-expression").innerHTML = `<span class="mode-badge expr">Expression mystère</span>
      <div class="panel" style="text-align:center"><h2 class="titre-victoire ${score >= Math.ceil(total / 2) ? "gagne" : ""}" style="margin:4px 0">${score}/${total}</h2>
        <p style="margin:2px 0">${msg}</p>
        <p class="small" style="margin:4px 0">${Math.round(100 * score / total)} % de bonnes réponses · temps : ${fmtDuree(duree_s * 1000)}</p>
        <ol class="pastilles" aria-label="Résultats">${P.reponses.map((r, k) => `<li class="${r.juste ? "juste" : "faux"}" aria-label="Expression ${k + 1} : ${r.juste ? "trouvée" : "ratée"}">${r.juste ? "✓" : "✗"}</li>`).join("")}</ol>
        ${res.nouveauRecord ? `<p style="font-family:var(--title);font-weight:700;font-size:20px;color:var(--c3e);margin:8px 0 0">Nouveau record !</p>` : ""}
        ${recompense}
        <div class="actions-fin"><button class="btn primary btn-large" id="expr-rejouer">Rejouer</button>
          <div class="rang"><button class="btn" id="expr-revoir">Revoir les expressions</button><button class="btn autres" data-ecran="accueil">Autres jeux</button></div></div></div>
      <div class="panel" id="expr-revue"><h2>Les expressions de la partie</h2>${P.q.map((x, k) => { const r = P.reponses[k];
        return `<div class="expl-intrus ${r.juste ? "juste" : "faux"}"><p class="t">${r.juste ? "✓" : "✗"} ${htmlTexteExpr(x, x.mot, "fin")}</p>
          ${r.juste ? "" : `<p class="small" style="margin:2px 0">Ta réponse : ${esc(r.choix)}</p>`}
          <p class="small" style="margin:2px 0"><strong>Sens :</strong> ${esc(x.sens)}</p><p class="small" style="margin:2px 0"><strong>Exemple :</strong> ${esc(x.exemple)}</p></div>`; }).join("")}</div>`;
    if (score === total) confettis();
    $("expr-rejouer").addEventListener("click", lancerExpression);
    $("expr-revoir").addEventListener("click", () => $("expr-revue").scrollIntoView({ behavior: "smooth", block: "start" }));
    if (g && g.xp > 0) requestAnimationFrame(() => vibrer(20));
    brancherNav($("ecran-expression"));
    window.scrollTo(0, 0);
  }
