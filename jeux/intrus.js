// Le mot intrus : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  function ouvrirIntrus() {
    quitterJeuPrincipal(); revenirJour();
    if (!intrusOuvertTrace) { intrusOuvertTrace = true; journalMini("intrus", "ouverture"); }
    partieIntrus = null; rendreIntrusAccueil(); afficherEcran("intrus");
  }
  function rendreIntrusAccueil() {
    const ei = IN.lire(profilDefi());
    $("ecran-intrus").innerHTML = `<span class="mode-badge intrus">Le mot intrus</span><h2 class="titre-ecran" style="margin-top:4px">Trouve le mot qui ne va pas</h2>${boutonRegles("intrus")}
      <div class="panel" style="margin-top:8px"><div class="actions-fin">${miniEnCours("intrus") ? `<button class="btn primary btn-large" id="intrus-reprendre">Reprendre ma série</button><button class="btn btn-large" id="intrus-go">Nouvelle série</button>` : `<button class="btn primary btn-large" id="intrus-go">Commencer la série</button>`}</div>
        <details class="regles-bref"${ei.series || miniEnCours("intrus") ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="regles-defi">
        <li>Chaque question montre <strong>4 mots</strong> : trois partagent un point commun, le quatrième est l'<strong>intrus</strong>.</li>
        <li>Touche l'intrus. Tu vois tout de suite si c'est juste, avec l'explication.</li>
        <li>Une série = <strong>${IN.TAILLE_SERIE} questions</strong>, de plus en plus difficiles. Pas de chrono.</li>
        <li>À la fin : un score sur ${IN.TAILLE_SERIE}, ton record et des trophées.</li></ul></details></div>
      <div class="carte-xp"><div class="ligne"><div class="niv">${ei.meilleur != null ? `${ei.meilleur}<small>/${IN.TAILLE_SERIE}</small>` : "– <small>pas encore de score</small>"}</div><div class="xp-txt">Meilleur score</div></div>
        <div class="sous">${ei.series} série${ei.series > 1 ? "s" : ""} jouée${ei.series > 1 ? "s" : ""}${ei.repondues ? ` · ${Math.round(100 * ei.bonnes / ei.repondues)} % de bonnes réponses` : ""} · ${IN.BANQUE.questions.length} questions dans la banque</div></div>`;
    $("intrus-go").addEventListener("click", lancerIntrus); if ($("intrus-reprendre")) $("intrus-reprendre").addEventListener("click", () => reprendreMini("intrus"));
    brancherNav($("ecran-intrus"));
  }
  function lancerIntrus() {
    const ei = IN.lire(profilDefi());
    partieIntrus = { serie: IN.tirerSerie(ei.vues), i: 0, reponses: [], debut: Date.now() };
    garderMini("intrus", partieIntrus);
    journalMini("intrus", "debut", { questions: partieIntrus.serie.map(q => q.id) });
    rendreIntrusQuestion();
  }
  function rendreIntrusQuestion() {
    const P = partieIntrus, q = P.serie[P.i];
    $("ecran-intrus").innerHTML = `<div class="defi-tete"><div><span class="mode-badge intrus">Le mot intrus</span><div class="palier">Question ${P.i + 1} <small>/ ${P.serie.length}</small></div></div>
        <span class="tag ${q.difficulte === "facile" ? "facile" : q.difficulte === "moyen" ? "intermediaire" : "difficile"}">${LIB_NIV_INTRUS[q.difficulte]}</span></div>
      ${pastillesIntrus(P)}
      <p class="intrus-consigne">${esc(q.consigne)}</p>
      <div class="intrus-mots" role="group" aria-label="Les 4 mots">${q.ordre.map(m => `<button class="tile im ${m.length > 11 ? "l2" : ""}" data-mot="${esc(m)}"><span>${esc(m)}</span></button>`).join("")}</div>
      <div id="intrus-retour" aria-live="polite"></div>
      <div class="actions" style="margin-top:14px"><button class="btn-rouge" data-ecran="accueil">Quitter</button></div>`;
    $("ecran-intrus").querySelectorAll("[data-mot]").forEach(b => b.addEventListener("click", () => repondreIntrus(b.dataset.mot)));
    brancherNav($("ecran-intrus"));
    window.scrollTo(0, 0);
  }
  function repondreIntrus(mot) {
    const P = partieIntrus; if (!P || P.reponses[P.i]) return;
    const q = P.serie[P.i], juste = mot === q.intrus;
    P.reponses[P.i] = { id: q.id, choix: mot, juste }; garderMini("intrus", P);
    vibrer(juste ? 25 : [40, 30, 40]); SON.jouer(juste ? "bon" : "faux");
    $("ecran-intrus").querySelectorAll("[data-mot]").forEach(b => {
      b.disabled = true; const m = b.dataset.mot;
      if (m === q.intrus) { b.classList.add("juste"); b.querySelector("span").textContent = "✓ " + m; }
      else if (m === mot) { b.classList.add("faux"); b.querySelector("span").textContent = "✗ " + m; }
      else b.classList.add("eteint");
    });
    const derniere = P.i === P.serie.length - 1;
    $("intrus-retour").innerHTML = `<div class="panel retour-intrus ${juste ? "bon" : "rate"}">
      <p class="verdict">${juste ? "✅ Bien vu !" : `❌ Pas tout à fait : l'intrus était <b>${esc(q.intrus)}</b>.`}</p>
      <p class="critere">${esc(q.critere)}</p><p class="small" style="margin:0">${esc(q.explication)}</p>
      <button class="btn primary btn-large" id="intrus-suite" style="margin-top:12px">${derniere ? "Voir mon résultat" : "Question suivante →"}</button></div>`;
    document.querySelector("#ecran-intrus .pastilles").outerHTML = pastillesIntrus(P);
    const bs = $("intrus-suite"); bs.addEventListener("click", () => { if (derniere) finIntrus(); else { P.i++; rendreIntrusQuestion(); } });
    setTimeout(() => { bs.scrollIntoView({ behavior: "smooth", block: "nearest" }); bs.focus({ preventScroll: true }); }, 120);
  }
  function finIntrus() {
    const P = partieIntrus; if (!P || P.fini) return; P.fini = true; oublierMini("intrus");
    const score = P.reponses.filter(r => r.juste).length, total = P.serie.length;
    const res = IN.enregistrerSerie(profilDefi(), { score, total, ids: P.serie.map(q => q.id) });
    journalMini("intrus", "fin", { score, total, questions: P.reponses.map(r => ({ id: r.id, juste: r.juste })), duree_s: Math.round((Date.now() - P.debut) / 1000) });
    const msg = score === total ? "Parfait, aucun intrus ne t'a échappé !" : score >= total - 1 ? "Très bien joué !" : score >= Math.ceil(total / 2) ? "Pas mal ! Les explications t'aideront pour la suite." : "Pas facile ! Relis les explications : la prochaine série sera différente.";
    $("ecran-intrus").innerHTML = `<span class="mode-badge intrus">Le mot intrus</span>
      <div class="panel" style="text-align:center"><h2 class="titre-victoire ${score >= Math.ceil(total / 2) ? "gagne" : ""}" style="margin:4px 0">${score}/${total}</h2>
        <p>${msg}</p>${pastillesIntrus(P)}
        ${res.nouveauRecord && P ? `<p style="font-family:var(--title);font-weight:700;font-size:20px;color:var(--c3e);margin:8px 0 0">Nouveau record !</p>` : ""}
        ${res.badges.length ? `<div class="recompenses" style="margin-top:10px"><ul>${res.badges.map(b => `<li><span class="ico">${b.icone}</span>Trophée : ${b.nom}</li>`).join("")}</ul></div>` : ""}
        ${xpSeul("intrus", P, score === total || res.nouveauRecord)}<div class="actions-fin"><button class="btn primary btn-large" id="intrus-rejouer">Rejouer (${total} nouvelles questions)</button>
          <div class="rang"><button class="btn" id="intrus-partager">Partager mon score</button><button class="btn autres" data-ecran="accueil">Autres jeux</button></div></div>
        <p class="small lien-partage hidden" id="intrus-partage-ok"></p></div>
      <div class="panel"><h2>Les explications</h2>${P.serie.map((q, k) => { const r = P.reponses[k];
        return `<div class="expl-intrus ${r.juste ? "juste" : "faux"}"><p class="t">${r.juste ? "✓" : "✗"} ${q.ordre.map(m => m === q.intrus ? `<b>${esc(m)}</b>` : esc(m)).join(" · ")}</p>
          ${r.juste ? "" : `<p class="small" style="margin:2px 0">Ta réponse : ${esc(r.choix)}</p>`}<p class="small" style="margin:2px 0"><strong>${esc(q.critere)}</strong> ${esc(q.explication)}</p></div>`; }).join("")}</div>`;
    if (score === total) confettis();
    $("intrus-rejouer").addEventListener("click", lancerIntrus);
    $("intrus-partager").addEventListener("click", async () => {
      const m = await partagerScore(`QUOTIDIEN · Le mot intrus : ${score}/${total}\n${P.reponses.map(r => r.juste ? "✅" : "❌").join("")}`, $("intrus-partage-ok"));
      journalMini("intrus", "partage", { methode: m }); });
    brancherNav($("ecran-intrus"));
    window.scrollTo(0, 0);
  }
