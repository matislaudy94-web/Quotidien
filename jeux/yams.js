// Yams : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienTableYm = (code) => location.origin + location.pathname + "?yams=" + code;
  const mentionVisiteurYm = () => visiteurYams ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement au yams.</p>` : "";
  // Les tests posent window.QuotidienYamsAlea pour choisir les dés des parties contre le robot (et les jouer sans pauses).
  const aleaYm = () => (window.QuotidienYamsAlea || Math.random)();
  const pauseYm = (ms) => pauseCh(window.QuotidienYamsAlea && window.QuotidienYamsAlea.vite ? 15 : ms);
  const aucunYm = () => [false, false, false, false, false];
  function arreterYm() { clearTimeout(sondeYm); sondeYm = null; clearInterval(ticYm); ticYm = null; tableYm = null; etatTableYm = null; vueYm = null; partieYm = null; }

  // depuisAmis : même règle que pour le puissance 4 (onglet allumé).
  function ouvrirYams(depuisAmis) {
    if (typeof depuisAmis === "boolean") ymDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterYm();
    if (!ymOuvertTrace) { ymOuvertTrace = true; journalYm("ouverture", {}); }
    afficherEcran("yams"); rendreYmAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  const bilanYm = (b) => b.parties ? `${pluriel(b.victoires, "victoire")} sur ${b.parties}${b.nuls ? ` · ${b.nuls} égalité${b.nuls > 1 ? "s" : ""}` : ""}` : "pas encore joué";

  function rendreYmAccueil() {
    const ec = YMX.memoire(profilDefi()), el = $("ecran-yams"), desc = { facile: "Il relance peu et note au plus simple.", moyen: "Il vise les belles combinaisons, sans voir loin.", difficile: "Il calcule ses chances à chaque lancer. Bon courage." };
    barreBac(false);
    el.innerHTML = `${mentionVisiteurYm()}
      <span class="mode-badge yams">Yams</span><h2 class="titre-ecran" style="margin-top:4px">Cinq dés, treize cases à remplir</h2>
      <p class="sous-ecran">Trois lancers par tour : garde les dés que tu veux, puis note ton résultat dans une case.${ec.record ? ` Ton record : <strong id="ym-record">${ec.record}</strong> points.` : ""}</p>${boutonRegles("yams")}
      <div class="panel"><h2>Seul, contre le robot</h2>
        ${ec.solo ? `<div class="actions-fin" style="margin:6px 0 14px"><button class="btn primary btn-large" id="ym-reprendre">Reprendre ma partie · ${nomNiveauYm(ec.solo.niveau)}</button></div>` : ""}
        <div class="p4-niveaux">${YMX.NIVEAUX.map((n, i) => `<button type="button" data-niveau="${n.id}"><span class="barres" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${k <= i ? "on" : ""}"></i>`).join("")}</span><span class="txt"><b>${n.nom}</b><small>${desc[n.id]}</small></span><small class="bilan">${bilanYm(ec.bilans[n.id])}</small></button>`).join("")}</div></div>
      <div class="panel"><h2>Entre amis</h2>
        <p class="small" style="margin:0">De 2 à 4 joueurs, chacun sur son téléphone : c'est le serveur qui lance les dés. Partie tranquille (chacun joue quand il veut) ou en direct, 60 ou 30 secondes par tour.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="ym-creer">Créer une table</button><button class="btn" id="ym-rejoindre">J'ai un code</button></div></div></div>
      <div id="ym-form"></div>
      ${amisActif() ? `<div class="panel" id="ym-amis" data-jeu="yams" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes tables</h2>${ec.salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-table="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel"><details><summary class="pli">Les règles en bref</summary>
        <ul class="bn-regles"><li>À ton tour, lance les cinq dés. Tu peux <strong>relancer deux fois</strong> ceux que tu veux : touche un dé pour le garder.</li>
          <li>Note ensuite tes dés dans <strong>une case vide</strong> de ta grille. S'ils n'y correspondent pas, la case vaut 0 : elle est barrée.</li>
          <li><strong>As à Six</strong> : la somme des dés de cette valeur. Avec 63 points ou plus sur ces six cases, bonus de 35.</li>
          <li><strong>Brelan</strong> (3 dés identiques) et <strong>Carré</strong> (4) : le total des cinq dés. <strong>Full</strong> (3 identiques + 2 identiques) : 25. <strong>Petite suite</strong> (4 dés qui se suivent) : 30. <strong>Grande suite</strong> (5) : 40. <strong>Yams</strong> (5 identiques) : 50. <strong>Chance</strong> : le total des dés.</li>
          <li>Après treize tours, le plus grand total gagne.</li></ul></details></div>`;
    const rep = $("ym-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloYm(null));
    el.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloYm(b.dataset.niveau)));
    $("ym-creer").addEventListener("click", () => amis.profil ? choisirTableYm(o => defierAmis([], "yams", null, o)) : formulaireYm("creer"));
    $("ym-rejoindre").addEventListener("click", () => formulaireYm("rejoindre"));
    el.querySelectorAll("[data-table]").forEach(b => b.addEventListener("click", () => ouvrirTableYm(b.dataset.table)));
    const za = $("ym-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  // Le nombre de joueurs et le rythme d'une table, choisis en deux gestes avant de la créer. « suite » reçoit
  // { delai, places }. places connu (les amis sont déjà choisis) : on ne demande que le rythme.
  function choisirTableYm(suite, places) {
    const annuler = ["Annuler", () => { fermerJoueur(); if (amis.choix !== null) { amis.choix = null; majVuesAmis(); } }];
    const rythme = (n) => vueJoueur("À quel rythme ?", `<p>Passé le délai d'un tour (3 jours en partie tranquille), le serveur le joue à la place du joueur : personne ne bloque la table.</p>`,
      RYTHMES_YM.map(([d, lib, detail], i) => [`${lib} · ${detail}`, async () => { $("joueur-corps").querySelectorAll("button").forEach(b => { b.disabled = true; }); await suite({ delai: d, places: n }); fermerJoueur(); }, i ? "" : "primary"]).concat([annuler]));
    if (places) return rythme(places);
    vueJoueur("Combien de joueurs ?", `<p>La partie commence dès que la table est pleine. Tu pourras aussi la lancer avant, dès que vous êtes deux.</p>`,
      [2, 3, 4].map((n, i) => [`${n} joueurs`, () => rythme(n), i ? "" : "primary"]).concat([annuler]));
  }

  const champPseudoYm = () => `<label class="small" for="ym-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="ym-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireYm(type) {
    const zone = $("ym-form"), creer = type === "creer"; let delai = RYTHMES_YM[0][0], places = 2;
    const choix = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer une table" : "Rejoindre une table"}</h2><form id="ym-form-table">
        ${creer ? `<p class="small" style="margin:0">Nombre de joueurs</p>${choix("ym-places", [[2, "2 joueurs"], [3, "3 joueurs"], [4, "4 joueurs"]], places)}<p class="small" style="margin:8px 0 0">Rythme</p>${choix("ym-rythme", RYTHMES_YM, delai)}`
          : `<label class="small" for="ym-champ-code">Code de la table (6 caractères)</label><input class="champ" id="ym-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoYm()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer la table" : "Rejoindre"}</button></div><p class="small" id="ym-err" role="alert" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    const brancher = (id, f) => zone.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => { f(Number(b.dataset.v)); zone.querySelectorAll(`#${id} button`).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); }));
    brancher("ym-places", v => { places = v; }); brancher("ym-rythme", v => { delai = v; });
    $("ym-form-table").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("ym-champ-pseudo").value); if (!pseudo) { $("ym-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const bt = ev.target.querySelector("[type=submit]"), lib = bt.textContent; bt.disabled = true; bt.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("ym-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("ym_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_delai: delai, p_places: places }) : await API.rpc("ym_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_YM[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre cette table."));
        if (creer) journalYm("salon_cree", { places, rythme: delai }); else if (!r.deja) journalYm("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirTableYm(creer ? r.code : code, creer);
      } catch (e) { $("ym-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = lib; }
    });
  }

  // ---------- Table : salle d'attente et mises à jour ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreTableYm(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("ym_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalYm("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirTableYm(code, false, conv);
  }
  async function ouvrirTableYm(code, vientDeCreer, conv) {
    ymDepuisAmis = true; quitterJeuPrincipal(); arreterYm();
    const D = tableYm = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null };
    afficherEcran("yams"); barreBac(false);
    $("ecran-yams").innerHTML = `<span class="mode-badge yams">Yams</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement de la table…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirTableYm(); if (tableYm === D) planifierSondeYm();
  }
  function planifierSondeYm() {
    clearTimeout(sondeYm); if (!tableYm) return; const D = tableYm;
    sondeYm = setTimeout(async () => { if (ecranCourant === "yams" && !document.hidden) await rafraichirTableYm(); if (tableYm === D) planifierSondeYm(); }, rythmeSonde(tableYmEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tableYm && ecranCourant === "yams") rafraichirTableYm(); });
  async function rafraichirTableYm() {
    const D = tableYm; if (!D || D.charge) return; D.charge = true; let g;
    try { g = await API.rpc("ym_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (tableYm !== D) return;
      if (!etatTableYm) { $("ecran-yams").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="ym-reessayer">Réessayer</button></div></div>`; $("ym-reessayer").addEventListener("click", () => ouvrirTableYm(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    if (tableYm === D && ecranCourant === "yams") recevoirTableYm(g);
  }
  // sur : réponse à un lancer, à une case notée, à un abandon ou à une revanche ; elle fait foi, même si le téléphone affichait autre chose.
  function recevoirTableYm(g, sur) {
    const el = $("ecran-yams");
    if (!g || !g.existe) {
      YMX.oublierSalon(profilDefi(), tableYm.code); arreterYm(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Table introuvable</h2><p>Ce lien ou ce code ne correspond à aucune table. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="ym-retour">Retour au yams</button></div></div>`;
      $("ym-retour").addEventListener("click", () => ouvrirYams()); return;
    }
    const p = g.partie;
    if (!p) {   // salle d'attente, ou table dont on n'est pas joueur
      etatTableYm = g; if (g.membre) { YMX.memoriserSalon(profilDefi(), { code: g.code, titre: "Table en attente" }); publierAvatarSiBesoin(g); }
      const a = document.activeElement, saisie = a && a.tagName === "INPUT" && el.contains(a), sig = JSON.stringify([g.membres.map(m => [m.pseudo, m.en_ligne]), g.membre, g.ouvert, g.en_cours]);
      if (sig !== vueYm && !saisie) { vueYm = sig; partieYm = null; clearInterval(ticYm); ticYm = null; rendreAttenteYm(g); }
      return;
    }
    const P = partieYm, meme = P && P.mode === "table" && P.numero === p.numero;
    // Réponse partie avant ma dernière action, ou action encore en route : on garde ce qui est à l'écran.
    if (!sur && P && P.mode === "table" && (P.envoi || p.numero < P.numero || (meme && p.coup < P.coup))) return;
    etatTableYm = g; vueYm = null; publierAvatarSiBesoin(g);
    const J = g.membres.filter(m => m.joue), rang = (siege) => siege == null ? null : J.findIndex(m => m.siege === siege);
    const suivi = { numero: p.numero, coup: p.coup, joueurs: J, tour: p.tour == null || rang(p.tour) < 0 ? null : rang(p.tour), moi: J.findIndex(m => m.moi), des: p.des, lancers: p.lancers,
      gagnant: p.gagnant == null ? null : p.gagnant < 0 ? -1 : rang(p.gagnant), fin: p.fin, delai: g.delai, reste: p.reste_ms || 0, recu: performance.now(), ouvert: g.ouvert, attente: g.membres.filter(m => !m.joue).map(m => m.pseudo) };
    if (!meme) {
      YMX.memoriserSalon(profilDefi(), { code: g.code, titre: "Avec " + (g.membres.filter(m => !m.moi).map(m => m.pseudo).join(", ") || "des amis") });
      partieYm = Object.assign({ mode: "table", envoi: false, direct: p.gagnant == null, garde: aucunYm(), choix: null, dernier: null, relance: null }, suivi);
      if (p.gagnant == null && partieYm.moi >= 0) suivreXp("yams", g.code + "-" + p.numero);
      monterYm(); if (P && P.mode === "table") effetCh("tour");
      return;
    }
    const av = { coup: P.coup, tour: P.tour, des: P.des, lancers: P.lancers, grilles: P.joueurs.map(x => x.grille) };
    Object.assign(P, suivi);
    if (P.coup !== av.coup) {
      P.choix = null;
      // Une case vient d'être remplie : on la montre. Des dés viennent d'être lancés : ceux qui ont roulé s'animent.
      J.forEach((x, i) => { const k = av.grilles[i] ? x.grille.findIndex((v, n) => v >= 0 && av.grilles[i][n] < 0) : -1; if (k >= 0) P.dernier = { j: i, k }; });
      if (P.tour !== av.tour || !P.lancers) P.garde = aucunYm();
      if (P.lancers && (P.lancers !== av.lancers || P.tour !== av.tour)) { roulerYm(P.relance || (P.lancers === 1 ? [true, true, true, true, true] : P.des.map((d, i) => d !== av.des[i]))); effetCh("jeton"); }
      else if (P.gagnant == null && P.tour === P.moi && av.tour !== P.moi) effetCh("tour", 25);
    }
    P.relance = null; rendreYm();
  }

  function rendreAttenteYm(g) {
    const el = $("ecran-yams"), hote = g.membres.find(m => m.hote) || g.membres[0], nb = g.membres.length, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="ym-retour">${tableYm.conv ? "Retour à la conversation" : "Retour au yams"}</button></div>`;
    barreBac(false);
    if (!g.membre) {
      const raison = !g.ouvert ? "ferme" : nb >= g.max_membres ? "complet" : g.en_cours ? "en_cours" : null;
      el.innerHTML = `${mentionVisiteurYm()}<span class="mode-badge yams">Yams</span><h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à sa table</h2>
        <p class="sous-ecran">Une partie de yams à ${g.max_membres} · ${libRythmeYm(g.delai)}.</p><div class="panel">${htmlJoueurs(g.membres)}</div>
        ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_YM[raison]}</p></div>` : `<div class="panel"><h2>S'asseoir à la table</h2><form id="ym-form-rejoindre">${champPseudoYm()}
          <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="small" id="ym-err" role="alert" style="color:#c0392b"></p></form></div>`}${retour}`;
      const f = $("ym-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("ym-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("ym_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("ym-err").textContent = RAISONS_YM[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalYm("salon_rejoint", {}); assurerProfilAmis(pseudo); vueYm = null; if (document.activeElement) document.activeElement.blur(); rafraichirTableYm();
        } catch (e) { $("ym-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("ym-retour", quitterTableYm); return;
    }
    el.innerHTML = `${mentionVisiteurYm()}<span class="mode-badge yams">Yams</span><h2 class="titre-ecran" style="margin-top:4px">${g.ouvert ? `En attente des joueurs (${nb}/${g.max_membres})` : "Cette table est fermée"}</h2>
      <p class="sous-ecran">Code <strong id="ym-code">${esc(g.code)}</strong> · ${libRythmeYm(g.delai)}</p>
      <div class="panel">${htmlJoueurs(g.membres)}${g.ouvert && g.hote && nb >= 2 ? `<div class="actions-fin"><button class="btn primary btn-large" id="ym-demarrer">Commencer à ${nb}</button></div>` : ""}</div>
      ${g.ouvert ? `${htmlAPrevenir(g.code)}<div class="panel"><p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> ${nb >= 2 && !g.hote ? `La partie commence quand la table est pleine, ou quand ${esc(hote.pseudo)} la lance.` : tableYm.conv ? "La table est dans la conversation : la partie commence dès qu'elle est pleine." : "La partie commence dès que la table est pleine."}</p>
        <p class="small" style="margin:6px 0 0">${g.delai > 3600 ? "Tu peux quitter cet écran : la table t'attend." : "Reste sur cet écran : en direct, la partie démarre dès que la table est pleine."}</p>${g.delai > 3600 ? htmlNotifAttente() : ""}
        <details ${tableYm.conv ? "" : "open"} style="margin-top:10px"><summary class="small pli">Inviter par un lien</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienTableYm(g.code)}" aria-label="Lien de la table"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="ym-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="ym-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details></div>
      ${amisActif() && !tableYm.conv ? `<div class="panel" id="ym-amis" data-jeu="yams" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}` : ""}${retour}`;
    const partager = async () => {
      const texte = `🎲 YAMS — ${(g.membres.find(m => m.moi) || hote).pseudo} t'invite à sa table (${g.max_membres} joueurs, ${libRythmeYm(g.delai)}).\nCode : ${g.code}\n${lienTableYm(g.code)}`;
      try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
      const c = $("ym-copie-ok"); if (c) c.classList.remove("hidden");
    };
    on("ym-partager", partager); brancherAPrevenir(partager); on("ym-retour", quitterTableYm);
    on("ym-demarrer", () => { debloquerSonCh(); appelTableYm("ym_demarrer", $("ym-demarrer")); });
    const za = $("ym-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el);
  }

  // ---------- Seul, contre le robot ----------
  // niveau null : reprendre la partie gardée sur l'appareil. Joueur 0 : moi ; joueur 1 : le robot. On commence une partie sur deux.
  function lancerSoloYm(niveau) {
    arreterYm(); debloquerSonCh();
    const ec = YMX.memoire(profilDefi()); let solo = ec.solo;
    if (niveau) { const E = YMX.nouvelle(2, quiCommence("yams", 2)); solo = { niveau, grilles: E.grilles, tour: E.tour, des: E.des, lancers: E.lancers }; journalYm("solo_debut", { niveau }); }
    if (!solo) return rendreYmAccueil();
    partieYm = { mode: "solo", niveau: solo.niveau, E: { grilles: solo.grilles, tour: solo.tour, des: solo.des, lancers: solo.lancers }, moi: 0, gagnant: null, fin: null, direct: true, envoi: false, garde: aucunYm(), choix: null, dernier: null };
    suivreSoloYm(); garderSoloYm(); monterYm(); tourRobotYm();
  }
  // L'état du moteur, recopié sous la forme que l'écran dessine (la même que pour une table).
  function suivreSoloYm() {
    const P = partieYm, E = P.E;
    P.joueurs = [{ pseudo: "Toi", moi: true, en_ligne: true, grille: E.grilles[0] }, { pseudo: "Le robot", robot: true, en_ligne: true, grille: E.grilles[1], abandon: false }];
    P.tour = P.gagnant != null ? null : E.tour; P.des = E.des; P.lancers = E.lancers;
  }
  const garderSoloYm = () => { const P = partieYm, E = P.E; YMX.garderSolo(profilDefi(), { niveau: P.niveau, grilles: E.grilles, tour: E.tour, des: E.des, lancers: E.lancers }); };
  function apresLancerSoloYm(relance) { const P = partieYm; suivreSoloYm(); garderSoloYm(); effetCh("jeton"); roulerYm(relance); rendreYm(); }
  function apresCaseSoloYm() {
    const P = partieYm; P.garde = aucunYm(); P.choix = null;
    if (YMX.finie(P.E)) finirSoloYm(false); else { garderSoloYm(); effetCh("tour"); }
    suivreSoloYm(); rendreYm();
  }
  // Le robot joue son tour à vue : il lance, montre les dés qu'il garde, relance, puis note.
  async function tourRobotYm() {
    const P = partieYm; if (!P || P.mode !== "solo" || P.robot) return; P.robot = true;
    while (partieYm === P && P.gagnant == null && P.E.tour === 1) {
      await pauseYm(P.E.lancers ? 950 : 700); if (partieYm !== P || P.gagnant != null) return;
      if (!P.E.lancers) { P.garde = aucunYm(); YMX.lancer(P.E, null, aleaYm); apresLancerSoloYm([true, true, true, true, true]); continue; }
      const c = YMX.conseil(P.E.grilles[1], P.E.des, P.E.lancers, P.niveau);
      if (c && c.garder) {
        P.garde = c.garder.slice(); rendreYm(); await pauseYm(850); if (partieYm !== P || P.gagnant != null) return;
        YMX.lancer(P.E, c.garder, aleaYm); apresLancerSoloYm(c.garder.map(x => !x)); continue;
      }
      const k = c ? c.noter : P.E.grilles[1].findIndex(x => x < 0);
      P.dernier = { j: 1, k }; YMX.noter(P.E, k); apresCaseSoloYm();
    }
    P.robot = false;
  }
  // abandon : j'abandonne, le robot gagne. Sinon la partie est allée au bout : le plus grand total gagne.
  function finirSoloYm(abandon) {
    const P = partieYm, t = P.E.grilles.map(YMX.total), g = abandon ? 1 : YMX.gagnant(P.E), r = g < 0 ? "nul" : g === 0 ? "gagne" : "perdu";
    P.gagnant = g; P.fin = abandon ? "abandon" : "grille"; P.recordBattu = !abandon && t[0] > YMX.memoire(profilDefi()).record;
    YMX.enregistrerPartie(profilDefi(), P.niveau, r, abandon ? 0 : t[0]);
    journalYm("solo_fin", { niveau: P.niveau, gagne: r === "gagne", nul: r === "nul", score: t[0], adverse: t[1], fin: P.fin });
  }

  // ---------- La partie à l'écran ----------
  const PIPS_YM = [[], [[50, 50]], [[30, 30], [70, 70]], [[30, 30], [50, 50], [70, 70]], [[30, 30], [70, 30], [30, 70], [70, 70]], [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]], [[30, 27], [70, 27], [30, 50], [70, 50], [30, 73], [70, 73]]];
  const svgDeYm = (v) => `<svg viewBox="0 0 100 100" aria-hidden="true"><rect class="f" x="5" y="5" width="90" height="90" rx="20"/>${v ? PIPS_YM[v].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9.5"/>`).join("") : `<text x="50" y="68" text-anchor="middle">?</text>`}</svg>`;
  // Ce que la feuille écrit sous le nom d'une case.
  const COURT_YM = ["les 1", "les 2", "les 3", "les 4", "les 5", "les 6", "3 identiques", "4 identiques", "3 + 2 · 25", "4 à la suite · 30", "5 à la suite · 40", "5 identiques · 50", "total des dés"];
  // Les dés qui viennent de rouler s'animent un instant.
  function roulerYm(masque) { const P = partieYm; P.roule = masque; P.nRoule = (P.nRoule | 0) + 1; const n = P.nRoule; setTimeout(() => { if (partieYm === P && P.nRoule === n) { P.roule = null; rendreYm(); } }, 520); }
  function monterYm() {
    const P = partieYm, el = $("ecran-yams"), solo = P.mode === "solo"; barreBac(true);
    Object.assign(P, { clos: false, sig: {}, roule: null });
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge yams">${solo ? `Robot · ${nomNiveauYm(P.niveau)}` : `Table · partie ${P.numero}`}</span><span class="ch-entete-actions"><button class="btn-rouge" id="ym-quitter">Quitter</button></span></div>
      <div id="ym-fin"></div>
      <div class="ym-joueurs n${P.joueurs.length}" id="ym-joueurs"></div>
      <div class="ym-feuilles${P.joueurs.length <= 2 ? " duo" : ""}" id="ym-feuille"></div>
      <div class="ym-main" id="ym-main"><div class="ym-ligne"><p class="ym-msg" id="ym-msg" role="status" aria-live="polite"></p><span class="ym-chrono hidden" id="ym-chrono" aria-label="Temps restant pour ce tour"></span></div>
        <div class="ym-des" id="ym-des"></div><div class="ym-actions" id="ym-actions"></div></div>
      <div class="ec-outils" id="ym-outils"></div>`;
    $("ym-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : partieYm.mode === "table" ? quitterTableYm : () => ouvrirYams()));
    $("ym-des").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-i]"); if (b) toucherDeYm(Number(b.dataset.i)); });
    $("ym-feuille").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-k]"); if (b) choisirCaseYm(Number(b.dataset.k)); });
    $("ym-actions").addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (!b || b.disabled) return; if (b.id === "ym-lancer") lancerDesYm(); else if (b.id === "ym-noter") noterCaseYm(); });
    clearInterval(ticYm); ticYm = !solo && P.delai <= 3600 ? setInterval(chronoYm, 250) : null;
    rendreYm(); window.scrollTo(0, 0);
  }
  function chronoYm() {
    const P = partieYm, z = $("ym-chrono"); if (!P || P.mode !== "table" || !z) return;
    const montre = P.delai <= 3600 && P.gagnant == null && P.tour != null && P.ouvert; z.classList.toggle("hidden", !montre); if (!montre) return;
    const r = resteYm(), txt = tempsP4(r); if (z.textContent !== txt) z.textContent = txt; z.classList.toggle("urgent", r < 10000);
    // À zéro, c'est le serveur qui joue le tour : on lui demande tout de suite.
    if (!r && !P.envoi && Date.now() - (P.verifie || 0) > 900) { P.verifie = Date.now(); rafraichirTableYm(); }
  }
  // Change le contenu d'une zone seulement s'il a changé (l'écran est redessiné à chaque réponse du serveur).
  function majZoneYm(id, html) { const P = partieYm, z = $(id); if (!z || P.sig[id] === html) return false; P.sig[id] = html; z.innerHTML = html; return true; }
  function rendreYm() {
    const P = partieYm; if (!P || !$("ym-feuille")) return;
    const solo = P.mode === "solo", fini = P.gagnant != null, aMoi = monTourYm(), J = P.joueurs, actif = fini || P.tour == null ? null : J[P.tour], lance = P.lancers > 0 && P.des.length === 5, peutGarder = aMoi && lance && P.lancers < YMX.LANCERS;
    // Les joueurs, avec leur total : celui dont c'est le tour est allumé.
    majZoneYm("ym-joueurs", J.map((x, i) => `<div class="ym-joueur${i === P.tour && !fini ? " actif" : ""}${x.abandon ? " parti" : ""}${fini && P.gagnant === i ? " gagnant" : ""}" data-joueur="${i}"><span class="ym-av">${x.robot ? `<span class="ch-robot" aria-hidden="true">🤖</span>` : htmlAvatarJoueur(x, 26, i)}</span><span class="ym-nom">${x.moi ? "Toi" : esc(x.robot ? "Robot" : x.pseudo)}${x.abandon ? " 🏳" : ""}</span><b class="ym-total" data-total="${i}" aria-label="${pluriel(YMX.total(x.grille), "point")}">${YMX.total(x.grille)}</b></div>`).join(""));
    // La feuille de marque : une colonne par joueur ; dans la mienne, à mon tour, chaque case vide montre ce que valent les dés.
    // À deux, elle tient en deux moitiés côte à côte (As à Six et bonus ; Brelan à Chance) : tout se voit sans défiler.
    const tete = `<thead><tr><td></td>${J.map((x, i) => `<th scope="col" class="${i === P.tour && !fini ? "actif" : ""}">${x.moi ? "Toi" : esc(x.robot ? "Robot" : x.pseudo)}</th>`).join("")}</tr></thead>`;
    const ligne = (k) => `<tr><th scope="row"><b>${YMX.CASES[k].nom}</b><small>${COURT_YM[k]}</small></th>${J.map((x, i) => {
      const v = x.grille[k];
      if (v >= 0) return `<td class="${v ? "rempli" : "ym-barre"}${P.dernier && P.dernier.j === i && P.dernier.k === k ? " ym-vient" : ""}" data-case="${i}-${k}">${v}</td>`;
      if (i === P.moi && aMoi && lance) { const pts = YMX.points(P.des, k); return `<td><button type="button" class="ym-case${P.choix === k ? " choisie" : ""}${pts ? "" : " zero"}" data-k="${k}" aria-pressed="${P.choix === k}" aria-label="${YMX.CASES[k].nom} : ${pluriel(pts, "point")}">${pts}</button></td>`; }
      return `<td data-case="${i}-${k}"></td>`; }).join("")}</tr>`;
    const bonus = `<tr class="ym-bonus"><th scope="row"><b>Bonus</b><small>63 ou plus : +35</small></th>${J.map((x, i) => { const st = YMX.sousTotal(x.grille); return `<td data-bonus="${i}"${st >= YMX.SEUIL ? ` class="acquis"` : ""}>${st >= YMX.SEUIL ? "+35" : `${st}<small>/63</small>`}</td>`; }).join("")}</tr>`;
    const table = (lignes) => `<table class="ym-feuille">${tete}<tbody>${lignes}</tbody></table>`, haut = [0, 1, 2, 3, 4, 5].map(ligne).join("") + bonus, bas = [6, 7, 8, 9, 10, 11, 12].map(ligne).join("");
    majZoneYm("ym-feuille", J.length <= 2 ? table(haut) + table(bas) : table(haut + bas));
    // Les dés : à mon tour, après un lancer, on les touche pour les garder.
    const des = lance ? P.des : [0, 0, 0, 0, 0];
    majZoneYm("ym-des", des.map((v, i) => { const g = lance && P.garde[i];
      return `<button type="button" class="ym-de${g ? " garde" : ""}${P.roule && P.roule[i] && v ? " roule" : ""}${v ? "" : " ym-vide"}" data-i="${i}" ${peutGarder ? `aria-pressed="${!!g}"` : "disabled"} aria-label="${v ? `Dé ${i + 1} : ${v}${g ? ", gardé" : ""}` : `Dé ${i + 1}, pas encore lancé`}">${svgDeYm(v)}</button>`; }).join(""));
    let actions = "";
    if (!fini && aMoi) {
      const reste = YMX.LANCERS - P.lancers, nb = P.garde.filter(x => !x).length;
      const bLancer = !lance ? `<button class="btn primary btn-large" id="ym-lancer">🎲 Lancer les dés</button>`
        : reste > 0 ? `<button class="btn${P.choix == null ? " primary" : ""}" id="ym-lancer"${nb ? "" : " disabled"}>${nb === 5 ? "Tout relancer" : nb ? `Relancer ${pluriel(nb, "dé")}` : "Tout est gardé"} <small>· encore ${reste}</small></button>` : "";
      const bNoter = !lance ? "" : P.choix != null ? `<button class="btn primary" id="ym-noter">Noter ${YMX.points(P.des, P.choix)} · ${YMX.CASES[P.choix].nom}</button>` : `<button class="btn" id="ym-noter" disabled>Choisis une case</button>`;
      actions = lance ? `<div class="rang">${bLancer}${bNoter}</div>` : bLancer;
    }
    majZoneYm("ym-actions", actions);
    const nom = actif ? (actif.robot ? "Le robot" : actif.pseudo) : "";
    const msg = fini ? "" : !solo && !P.ouvert ? "Cette table est fermée." : P.envoi ? "Un instant…"
      : aMoi ? (!lance ? "À toi ! Lance les dés." : P.lancers >= YMX.LANCERS ? "Plus de lancer : choisis une case de ta grille." : P.choix != null ? "Valide ta case, ou relance encore." : "Touche les dés à garder, puis relance. Ou note tes dés dans une case.")
      : !actif ? "" : actif.robot ? (lance ? "Le robot réfléchit…" : "Au robot de jouer…")
      : P.moi >= 0 && J[P.moi].abandon ? `Tu as abandonné cette partie. À ${nom} de jouer.` : actif.en_ligne ? `À ${nom} de jouer…` : P.delai > 3600 ? `À ${nom} de jouer. Tu peux quitter : la partie t'attend.` : `${nom} est absent : à la fin du délai, le serveur joue son tour.`;
    const zm = $("ym-msg"); if (zm.textContent !== msg) zm.textContent = msg;
    chronoYm();
    // Abandonner : tant que je joue cette partie.
    const peutAbandonner = !fini && P.moi >= 0 && !J[P.moi].abandon && (solo || P.ouvert);
    if (majZoneYm("ym-outils", peutAbandonner ? `<button type="button" class="ec-outil" id="ym-abandon">🏳 Abandonner</button>` : "")) {
      const ab = $("ym-abandon");
      if (ab) ab.addEventListener("click", () => { const reste = partieYm.joueurs.filter((x, i) => i !== partieYm.moi && !x.abandon);
        confirmerDlg("Abandonner la partie ?", solo ? "Le robot la gagne." : reste.length > 1 ? "Elle continue sans toi, entre les autres joueurs." : `${reste[0] ? reste[0].pseudo : "Ton ami"} la gagne.`,
          () => { if (partieYm !== P || P.gagnant != null) return; if (solo) { finirSoloYm(true); suivreSoloYm(); rendreYm(); } else appelTableYm("ym_abandonner", $("ym-abandon")); }); });
    }
    $("ym-main").classList.toggle("hidden", fini);
    if (fini) finYm();
  }
  // Toucher un dé : le garder, ou le remettre en jeu.
  function toucherDeYm(i) { const P = partieYm; if (!monTourYm() || !P.lancers || P.lancers >= YMX.LANCERS) return; debloquerSonCh(); P.garde[i] = !P.garde[i]; rendreYm(); }
  // Toucher une case vide de ma grille : la choisir ; la toucher encore (ou le bouton « Noter ») : la valider.
  function choisirCaseYm(k) { const P = partieYm; if (!monTourYm() || !P.lancers || P.joueurs[P.moi].grille[k] >= 0) return; debloquerSonCh(); if (P.choix === k) return noterCaseYm(); P.choix = k; rendreYm(); }
  async function lancerDesYm() {
    const P = partieYm; if (!monTourYm() || P.lancers >= YMX.LANCERS || (P.lancers && P.garde.every(Boolean))) return; debloquerSonCh();
    const relance = P.lancers ? P.garde.map(x => !x) : [true, true, true, true, true]; P.choix = null;
    if (P.mode === "solo") { YMX.lancer(P.E, P.garde, aleaYm); apresLancerSoloYm(relance); return; }
    P.relance = relance; await envoyerYm("ym_lancer", { p_coup: P.coup, p_garder: P.lancers ? P.garde.map(x => x ? "1" : "0").join("") : "" });
  }
  async function noterCaseYm() {
    const P = partieYm, k = P && P.choix; if (!monTourYm() || k == null) return; debloquerSonCh();
    const pts = YMX.points(P.des, k); if (pts === 50 && k === 11) confettis();
    if (P.mode === "solo") { P.dernier = { j: 0, k }; YMX.noter(P.E, k); apresCaseSoloYm(); tourRobotYm(); return; }
    await envoyerYm("ym_noter", { p_coup: P.coup, p_case: k });
  }
  // Un lancer ou une case, envoyés au serveur (trois essais si la connexion flanche). Sa réponse fait foi.
  async function envoyerYm(nom, plus) {
    const P = partieYm; P.envoi = true; rendreYm(); let r = null;
    for (let essai = 0; essai < 3 && !r && partieYm === P; essai++) { if (essai) await pauseCh(700 * essai); try { r = await API.rpc(nom, Object.assign({ p_code: tableYm.code, p_joueur: joueurDefi(), p_partie: P.numero }, plus)); } catch (e) {} }
    if (partieYm !== P) return; P.envoi = false;
    // « retard » après un nouvel essai : le premier envoi était bien arrivé.
    if (r && r.salon) { if (!r.ok && r.raison !== "retard" && r.raison !== "pas_de_partie") toastNav(RAISONS_YM[r.raison] || "Action refusée."); return recevoirTableYm(r.salon, true); }
    P.relance = null; rendreYm(); toastNav("Connexion impossible : rien n'est parti."); rafraichirTableYm();
  }
  // Lancer la partie, la revanche, abandonner.
  async function appelTableYm(nom, b) {
    const P = partieYm, D = tableYm; if (b) b.disabled = true;
    try { const r = await API.rpc(nom, { p_code: D.code, p_joueur: joueurDefi(), p_partie: P ? P.numero : 0 }); if (tableYm !== D) return; if (r && r.salon) recevoirTableYm(r.salon, true); if (!r || !r.ok) toastNav(RAISONS_YM[r && r.raison] || "Action impossible."); }
    catch (e) { toastNav("Connexion impossible."); }
    if (b) b.disabled = false;
  }

  // Fin de partie : la feuille reste affichée ; le résultat vient au-dessus.
  function finYm() {
    const P = partieYm, z = $("ym-fin"), solo = P.mode === "solo", J = P.joueurs, nul = P.gagnant < 0, gagne = !nul && P.gagnant === P.moi, G = nul ? null : J[P.gagnant];
    const comment = P.fin === "abandon" ? " par abandon" : "", titre = nul ? "Égalité !" : gagne ? `🏆 Tu gagnes${comment} !` : `${esc(G.robot ? "Le robot" : G.pseudo)} gagne${comment}`;
    const scores = J.map(x => ({ x, t: YMX.total(x.grille) })).sort((a, b) => b.t - a.t).map(r => `${r.x.moi ? "Toi" : esc(r.x.robot ? "Robot" : r.x.pseudo)} ${r.t}${r.x.abandon ? " (abandon)" : ""}`).join(" · ");
    const i = YMX.NIVEAUX.findIndex(n => n.id === P.niveau), suivant = solo ? YMX.NIVEAUX[i + 1] : null;
    let sous = "";
    if (solo) { const m = YMX.memoire(profilDefi()); sous = `${P.recordBattu ? `Nouveau record : ${m.record} points ! ` : m.record ? `Ton record : ${m.record} points. ` : ""}Niveau ${nomNiveauYm(P.niveau).toLowerCase()} : ${bilanYm(m.bilans[P.niveau])}`; }
    else sous = `Victoires : ${etatTableYm.membres.map(m => `${m.moi ? "toi" : esc(m.pseudo)} ${m.victoires}`).join(" · ")}${P.attente.length ? `<br>${P.attente.map(esc).join(", ")} ${P.attente.length > 1 ? "attendent" : "attend"} la prochaine partie.` : ""}`;
    const xp = solo ? xpSeul("yams", P, gagne || P.recordBattu, P.fin === "abandon" && !gagne) : P.moi >= 0 ? xpAmi("yams", etatTableYm.code + "-" + P.numero, gagne, J[P.moi].abandon) : "";
    const html = `<div class="panel p4-resultat"><h2 id="ym-titre-fin" tabindex="-1">${titre}</h2>${scoreFinal(J.map((x, k) => ({ nom: x.moi ? "Toi" : x.robot ? "Robot" : x.pseudo, v: YMX.total(x.grille), gagne: k === P.gagnant })).sort((a, b) => b.v - a.v))}<p><span class="cache-txt">${scores}</span>${sous}</p>${xp}
      <div class="actions-fin">${solo ? `${boutonsNiveauFin(gagne, `<button class="btn btn-large" data-niveau="${P.niveau}">Rejouer</button>`, suivant ? `<button class="btn btn-large" data-niveau="${suivant.id}">${gagne ? "Passer au" : "Essayer le"} niveau ${suivant.nom.toLowerCase()}</button>` : "")}${rangFin("ym-accueil", visiteurDefi ? "Changer de niveau ou inviter des amis" : "Niveaux et amis")}`
        : `${P.ouvert ? zoneRv("yams", P.moi >= 0 ? "" : "Nouvelle partie") : `<p class="small" style="margin:0">Cette table est fermée.</p>`}<button class="btn btn-large" id="ym-accueil">${tableYm.conv ? "Retour à la conversation" : "Retour au yams"}</button>${boutonAutresJeux()}`}</div></div>`;
    if (z.dataset.sig === html) return majRv("yams"); z.dataset.sig = html; z.innerHTML = html; brancherNav(z);
    z.querySelectorAll("[data-niveau]").forEach(b => b.addEventListener("click", () => lancerSoloYm(b.dataset.niveau)));
    majRv("yams"); $("ym-accueil").addEventListener("click", () => solo ? ouvrirYams() : quitterTableYm());
    if (P.clos) return; P.clos = true; fermerConfirmation(); barreBac(false); clearInterval(ticYm); ticYm = null;
    if (!P.direct) return;   // table rouverte après la fin : ni bruit ni trace
    if (!solo && P.moi >= 0) journalYm("partie_finie", { gagne, nul, joueurs: J.length, rythme: P.delai, fin: P.fin || "grille" });
    effetCh(gagne ? "victoire" : nul ? "tour" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0); if (gagne) confettis();
    setTimeout(() => { if (partieYm !== P) return; const t = $("ym-titre-fin"); if (t) { t.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: "smooth" }); } }, 700);
  }
