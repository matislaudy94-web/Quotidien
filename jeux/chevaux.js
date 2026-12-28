// Petits chevaux : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienSalonCh = (code) => location.origin + location.pathname + "?chevaux=" + code;
  const mentionVisiteurCh = () => visiteurChevaux ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement aux petits chevaux.</p>` : "";
  const RYTHME_CH = CHX ? CHX.RYTHME : {};   // vitesse de la partie : tout se règle dans chevaux.js (et _ch_duree côté serveur)
  const partieSalonEnCours = () => !!(partieCh && partieCh.mode === "salon" && partieCh.cible.gagnant == null && partieCh.moi != null);
  function arreterChevaux() { clearTimeout(sondeCh); sondeCh = null; clearInterval(ticCh); ticCh = null; if (partieCh) clearTimeout(partieCh.minuterie); partieCh = null; salonCh = null; etatSalonCh = null; vueCh = null; if (tchatCh) clearTimeout(tchatCh.minuterie); tchatCh = null; }

  // depuisAmis : vrai ou faux quand on arrive d'un onglet ; sinon (retour d'un salon, d'une partie) l'onglet ne change pas.
  function ouvrirChevaux(depuisAmis) {
    if (typeof depuisAmis === "boolean") chevauxDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterChevaux();
    if (!chOuvertTrace) { chOuvertTrace = true; journalCh("ouverture", {}); }
    afficherEcran("chevaux"); rendreChevauxAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }

  function rendreChevauxAccueil() {
    const ec = CHX.lire(profilDefi()), el = $("ecran-chevaux");
    barreBac(false);
    const choix = (nom, valeurs, courant, lib) => `<div class="bac-themes" data-reglage="${nom}">${valeurs.map(v => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant ? "true" : "false"}">${lib(v)}</button>`).join("")}</div>`;
    el.innerHTML = `${mentionVisiteurCh()}
      <span class="mode-badge chevaux">Petits chevaux</span><h2 class="titre-ecran" style="margin-top:4px">Sors de l'écurie, rentre à la maison</h2>${boutonRegles("chevaux")}
      <div class="panel" style="margin-top:8px"><div class="actions-fin">${ec.solo ? `<button class="btn primary btn-large" id="ch-reprendre">Reprendre ma partie</button><button class="btn btn-large" id="ch-solo">Nouvelle partie rapide</button>` : `<button class="btn primary btn-large" id="ch-solo">Partie rapide</button>`}
        <div class="rang"><button class="btn" id="ch-creer">Créer un salon</button><button class="btn" id="ch-rejoindre">J'ai un code</button></div></div>
        <details style="margin-top:10px"><summary class="small pli">Partie rapide : ${pluriel(ec.adversaires, "adversaire")}, ${ec.nb} chevaux chacun</summary>
          <p class="bac-famille">Adversaires (des robots 🤖)</p>${choix("adversaires", [1, 2, 3], ec.adversaires, v => v)}
          <p class="bac-famille">Chevaux par joueur</p>${choix("nb", [2, 4], ec.nb, v => v === 2 ? "2 · partie courte" : "4 · partie longue")}</details>
        <p class="small" style="margin:8px 0 0">Partie rapide : toi contre des robots, tout de suite. Salon : jusqu'à 4 joueurs chacun sur son téléphone, des robots complètent la table.</p>
        <details class="regles-bref"${ec.solo || ec.parties || ec.salons.length ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="regles-defi">
        <li>Il faut un <strong>1</strong> ou un <strong>6</strong> pour sortir un cheval de l'écurie. Seul le 6 fait <strong>rejouer</strong> (trois 6 de suite : le tour passe).</li>
        <li>Tu <strong>touches le cheval</strong> que tu veux avancer. S'il n'y en a qu'un qui peut bouger, il avance tout seul.</li>
        <li>Arriver sur un cheval adverse le <strong>renvoie à son écurie</strong> : il lui faudra de nouveau un 1 ou un 6. Et tu rejoues.</li>
        <li>Les cases de départ et les cases <strong>étoilées</strong> protègent : pas de prise dessus.</li>
        <li>Après un tour de plateau, le cheval monte son couloir et entre à la maison avec le <strong>nombre exact</strong>.</li>
        <li>Le premier qui rentre <strong>tous ses chevaux</strong> gagne.</li></ul></details></div>
      <div id="ch-form"></div>
      ${amisActif() ? `<div class="panel" id="ch-amis" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes salons</h2>${ec.salons.slice(0, 6).map(x => `<div class="actions" style="justify-content:space-between;align-items:center;margin:6px 0;flex-wrap:nowrap"><span><strong>${esc(x.titre || x.code)}</strong> <span class="small">· ${esc(x.code)}</span></span><button class="btn" data-salon-ch="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="carte-xp"><div class="ligne"><div class="niv">${ec.parties ? `${ec.victoires} <small>victoire${ec.victoires > 1 ? "s" : ""}</small>` : "– <small>pas encore de partie</small>"}</div><div class="xp-txt">Parties rapides</div></div>
        <div class="sous">${ec.parties ? `sur ${pluriel(ec.parties, "partie")} terminée${ec.parties > 1 ? "s" : ""}` : "Un trophée ? Non : juste le plaisir de renvoyer les autres à l'écurie."}</div></div>`;
    $("ch-solo").addEventListener("click", () => lancerSoloCh(false));
    const rep = $("ch-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloCh(true));
    $("ch-creer").addEventListener("click", () => formulaireSalonCh("creer"));
    $("ch-rejoindre").addEventListener("click", () => formulaireSalonCh("rejoindre"));
    el.querySelectorAll("[data-reglage] button").forEach(b => b.addEventListener("click", () => { CHX.reglages(profilDefi(), { [b.parentNode.dataset.reglage]: Number(b.dataset.v) }); rendreChevauxAccueil(); $("ecran-chevaux").querySelector("details").open = true; }));
    el.querySelectorAll("[data-salon-ch]").forEach(b => b.addEventListener("click", () => ouvrirSalonCh(b.dataset.salonCh)));
    const za = $("ch-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  function formulaireSalonCh(type) {
    const zone = $("ch-form");
    zone.innerHTML = `<div class="panel"><h2>${type === "creer" ? "Créer un salon" : "Rejoindre un salon"}</h2>
      <form id="ch-form-salon">
        ${type === "creer" ? `<label class="small" for="ch-champ-nom">Nom du salon</label><input class="champ" id="ch-champ-nom" maxlength="16" placeholder="Ex. Les cousins" style="margin-bottom:10px">`
          : `<label class="small" for="ch-champ-code">Code du salon (6 caractères)</label><input class="champ" id="ch-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        <label class="small" for="ch-champ-pseudo">Ton pseudo (visible par les joueurs du salon)</label>
        <input class="champ" id="ch-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${type === "creer" ? "Créer le salon" : "Rejoindre"}</button></div>
        <p class="small" id="ch-err" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("ch-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const pseudo = pseudoPropre($("ch-champ-pseudo").value);
      if (!pseudo) { $("ch-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo);
      const bt = ev.target.querySelector("button"); bt.disabled = true; bt.textContent = "Un instant…";
      try {
        if (type === "creer") {
          const r = await API.rpc("c_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_nom: ($("ch-champ-nom").value || "").trim() });
          if (!r || !r.ok) throw new Error(RAISONS_CH[r && r.raison] || "Création impossible.");
          journalCh("salon_cree", {}); assurerProfilAmis(pseudo);
          return ouvrirSalonCh(r.code, true);
        }
        const code = ($("ch-champ-code").value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = await API.rpc("c_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_CH[r && r.raison] || "Impossible de rejoindre ce salon.");
        if (!r.deja) journalCh("salon_rejoint", {});
        assurerProfilAmis(pseudo);
        ouvrirSalonCh(code);
      } catch (e) { $("ch-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = type === "creer" ? "Créer le salon" : "Rejoindre"; }
    });
  }
  // Invitation d'un ami acceptée : on entre dans le salon avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonCh(code) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("c_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalCh("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    ouvrirSalonCh(code);
  }

  async function ouvrirSalonCh(code, vientDeCreer) {
    chevauxDepuisAmis = true;
    quitterJeuPrincipal(); arreterChevaux();
    afficherEcran("chevaux");
    salonCh = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, total: 4, nb: 2, voirAttente: 0 };
    tchatCh = { code: salonCh.code, messages: [], dernier: 0, pret: false, charge: false, envoi: false, brouillon: "", minuterie: null };
    $("ecran-chevaux").innerHTML = `<span class="mode-badge chevaux">Salon</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du salon…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirSalonCh();
    planifierSondeCh();
  }
  function planifierSondeCh() {
    clearTimeout(sondeCh); if (!salonCh) return;
    const enJeu = etatSalonCh && etatSalonCh.partie && !etatSalonCh.partie.finie;
    sondeCh = setTimeout(async () => { if (salonCh && ecranCourant === "chevaux" && !document.hidden) await rafraichirSalonCh(); planifierSondeCh(); }, rythmeSonde(enJeu));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && salonCh && ecranCourant === "chevaux") rafraichirSalonCh(); });

  async function rafraichirSalonCh() {
    if (!salonCh) return;
    const code = salonCh.code, el = $("ecran-chevaux");
    let g;
    try { g = await API.rpc("c_etat", { p_code: code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (!etatSalonCh) { el.innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="ch-reessayer">Réessayer</button></div></div>`; $("ch-reessayer").addEventListener("click", () => ouvrirSalonCh(code)); }
      return;
    }
    if (!salonCh || salonCh.code !== code || ecranCourant !== "chevaux") return;
    recevoirSalonCh(g);
  }
  function recevoirSalonCh(g) {
    const el = $("ecran-chevaux"), code = salonCh.code;
    if (!g || !g.existe) {
      arreterChevaux(); CHX.oublierSalon(profilDefi(), code); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Salon introuvable</h2><p>Ce lien ou ce code ne correspond à aucun salon. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="ch-retour">Retour aux petits chevaux</button></div></div>`;
      $("ch-retour").addEventListener("click", ouvrirChevaux); return;
    }
    decalageCh = Date.parse(g.maintenant) - Date.now();
    if (g.membre) CHX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom });
    etatSalonCh = g; publierAvatarSiBesoin(g); majRv("chevaux");
    if (g.membre && tchatCh && tchatActif()) { if (g.tchat > tchatCh.dernier) chargerTchatCh(g.tchat); else tchatCh.pret = true; }
    const p = g.partie;
    // Partie déjà finie que ce téléphone n'a pas vue se terminer (salon rouvert, joueur arrivé après) : salle d'attente.
    if (p && p.finie && salonCh.revoir !== p.numero && !(partieCh && partieCh.mode === "salon" && partieCh.numero === p.numero)) salonCh.voirAttente = p.numero;
    const surPlateau = g.membre && p && salonCh.voirAttente !== p.numero;
    if (!surPlateau) {
      if (partieCh) { clearTimeout(partieCh.minuterie); partieCh = null; clearInterval(ticCh); ticCh = null; }
      const actif = document.activeElement, saisie = actif && actif.tagName === "INPUT" && el.contains(actif) && actif.id !== "ch-tchat-champ";
      const sig = JSON.stringify([g.membres, g.membre, g.hote, g.ouvert, p && [p.numero, p.finie], g.revanche, salonCh.total, salonCh.nb]);
      if (sig !== vueCh && !saisie) { vueCh = sig; rendreAttenteCh(g); }
      return;
    }
    vueCh = null;
    if (!partieCh || partieCh.mode !== "salon" || partieCh.numero !== p.numero) {
      // Nouvelle partie (ou page rouverte en cours de partie) : on part de l'état du serveur, sans rejouer le passé.
      partieCh = { mode: "salon", numero: p.numero, direct: !p.finie, sieges: p.sieges, moi: p.mon_siege, etat: clone(p.etat), cible: p.etat, file: [], vu: p.etat.n, anim: false, attente: false, limite: p.limite_le, fini: false, de: null };
      monterPlateauCh(g.nom);
      viderFileCh();
      return;
    }
    const P = partieCh;
    if (p.etat.n < P.vu) return;                       // réponse plus ancienne que ce qui est déjà affiché
    P.sieges = p.sieges; P.limite = p.limite_le;
    p.sieges.forEach((s, j) => { if (s.reaction && !s.moi) montrerReactionCh(j, s.reaction.e, s.reaction.t); });
    if (p.etat.n > P.vu) {
      const neufs = p.journal.filter(e => e.n > P.vu);
      if (neufs.length && neufs[0].n === P.vu + 1) P.file.push(...neufs);
      else { P.file = []; P.etat = clone(p.etat); placerPionsCh(); } // trop de retard (onglet resté en arrière-plan) : on saute au présent
      P.vu = p.etat.n; P.cible = p.etat;
    }
    if (P.anim) return;
    if (P.file.length) viderFileCh(); else { rendreJoueursCh(); rendreControlesCh(); }
  }

  // ---------- Salle d'attente : joueurs, amis à inviter, réglages de l'hôte, lancement ----------
  function rendreAttenteCh(g) {
    const el = $("ecran-chevaux"), p = g.partie, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = () => ouvrirChevaux();
    barreBac(false);
    if (!g.membre) {
      el.innerHTML = `${mentionVisiteurCh()}<span class="mode-badge chevaux">Salon</span><h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
        <p class="sous-ecran">${g.membres.length}/${g.max_membres} joueurs. On joue aux petits chevaux, chacun sur son téléphone.</p>
        <div class="panel"><h2>${g.membres.length > 1 ? "Joueurs" : "Joueur"}</h2>${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert ? `<div class="panel"><p>Ce salon est fermé.</p></div>` : g.membres.length >= g.max_membres ? `<div class="panel"><p>Ce salon est complet (${g.max_membres} joueurs).</p></div>`
          : `<div class="panel"><h2>Rejoindre le salon</h2><form id="ch-form-rejoindre"><label class="small" for="ch-champ-pseudo">Ton pseudo (visible par les joueurs du salon)</label>
            <input class="champ" id="ch-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
            <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Rejoindre</button></div><p class="small" id="ch-err" style="color:#c0392b"></p></form></div>`}
        <div class="actions" style="margin-top:16px"><button class="lien-discret" id="ch-retour">Retour aux petits chevaux</button></div>`;
      const f = $("ch-form-rejoindre");
      if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("ch-champ-pseudo").value); if (!pseudo) return;
        store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("c_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo });
          if (!r || !r.ok) { $("ch-err").textContent = RAISONS_CH[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalCh("salon_rejoint", {}); assurerProfilAmis(pseudo); vueCh = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonCh();
        } catch (e) { $("ch-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("ch-retour", retour);
      return;
    }
    const humains = Math.min(4, g.membres.length), total = Math.max(2, humains, salonCh.total), robots = total - humains, hoteNom = (g.membres.find(x => x.hote) || {}).pseudo || "l'hôte";
    const enCours = p && !p.finie, medaille = (i) => ["🥇", "🥈", "🥉"][i] || i + 1;
    let derniere = "";
    if (p && p.finie) {
      const rangs = CHX.classement(p.etat);
      derniere = `<div class="panel"><h2>Partie ${p.numero} : ${esc(p.sieges[p.etat.gagnant].pseudo)} gagne</h2><table class="classement">${rangs.map((r, i) => { const s = p.sieges[r.j];
        return `<tr class="${s.moi ? "moi" : ""}"><td class="rang">${medaille(i)}</td><td>${htmlNomSiegeCh(s, r.j, s.moi)}</td><td class="num">${r.rentres}/${p.etat.nb} à la maison</td></tr>`; }).join("")}</table>
        <div class="actions" style="margin-top:10px"><button class="btn btn-large" id="ch-revoir">Revoir le podium</button></div></div>`;
    }
    const choix = (nom, valeurs, courant, lib) => `<div class="bac-themes" data-reglage="${nom}">${valeurs.map(v => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant ? "true" : "false"}">${lib(v)}</button>`).join("")}</div>`;
    const lancement = enCours ? `<p style="margin:0">Une partie est en cours.</p><div class="actions-fin"><button class="btn primary btn-large" id="ch-revoir">${p.mon_siege != null ? "Reprendre la partie" : "Voir la partie"}</button>${g.hote ? `<button type="button" class="btn-rouge" id="ch-supprimer">Supprimer la partie</button>` : ""}</div>`
      : g.hote ? `<p class="bac-famille" style="margin-top:0">Joueurs autour du plateau</p>${choix("total", [2, 3, 4].filter(v => v >= Math.max(2, humains)), total, v => v)}
          <p class="small" style="margin:6px 0 0" id="ch-compo">${pluriel(humains, "joueur")}${robots ? ` + ${pluriel(robots, "robot")} 🤖 pour compléter` : ", sans robot"}.</p>
          <p class="bac-famille">Chevaux par joueur</p>${choix("nb", [2, 4], salonCh.nb, v => v === 2 ? "2 · partie courte" : "4 · partie longue")}
          <div class="actions-fin"><button class="btn primary btn-large" id="ch-lancer">${p && g.membres.length > 1 ? "Proposer" : "Lancer"} la partie${p ? ` ${p.numero + 1}` : ""}</button></div>
          <p class="small" style="margin:6px 0 0">Tu peux lancer sans attendre : les robots tiennent les places libres. Un joueur arrivé après le lancement jouera la partie suivante.</p>`
        : `<p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> En attente : <strong>${esc(hoteNom)}</strong> ${p ? "peut changer les réglages, chacun peut proposer la partie suivante" : "lance la partie"}.</p><p class="small" style="margin:6px 0 0">${p ? "Elle part quand tous les joueurs présents ont accepté." : "Reste sur cet écran : la partie démarrera toute seule."}</p>`;
    // La discussion est posée une fois, hors de la zone redessinée : un joueur qui arrive ne ferme pas le clavier de celui qui écrit.
    let zone = $("ch-attente");
    if (!zone) {
      el.innerHTML = `<div id="ch-attente"></div>${htmlTchatCh(false)}${htmlSignalerCh()}<div class="actions" style="margin-top:16px"><button class="lien-discret" id="ch-retour">Retour aux petits chevaux</button></div>`;
      zone = $("ch-attente"); on("ch-retour", retour); on("ch-signaler", choisirJoueurCh); brancherTchatCh();
    }
    zone.innerHTML = `${mentionVisiteurCh()}<span class="mode-badge chevaux">Salon${g.hote ? " · tu es l'hôte" : ""}</span>
      <h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
      <p class="sous-ecran">Code <strong id="ch-code">${esc(g.code)}</strong> · ${g.membres.length}/${g.max_membres} joueurs</p>
      ${htmlAPrevenir(g.code)}${derniere}
      <div class="panel"><h2>${p && !enCours ? "Nouvelle partie" : "La partie"}</h2>${p && !enCours && g.ouvert && (!g.hote || (g.revanche && (g.revanche.moi || g.revanche.qui.length || g.revanche.refus))) ? `<div style="margin-bottom:12px">${zoneRv("chevaux", `Proposer la partie ${p.numero + 1}`)}</div>` : ""}${lancement}</div>
      <div class="panel"><h2>Joueurs</h2>
        <ul class="amis-liste">${g.membres.map((x, i) => `<li class="${x.en_ligne ? "" : "hors"}">${htmlPersoListe(x, i, x.en_ligne)}
          <span class="nom"><b>${esc(x.pseudo)}${x.moi ? " (toi)" : ""}</b><small>${x.hote ? "hôte · " : ""}${x.en_ligne ? "dans le salon" : "absent"}${x.parties ? ` · ${pluriel(x.victoires, "victoire")}` : ""}</small></span>
          ${x.bloque ? `<span class="tag">Bloqué</span>` : x.moi || !amisActif() ? "" : x.lien === "ami" ? `<span class="tag">Ami ✓</span>` : x.lien === "envoyee" ? `<span class="tag">Demande envoyée</span>`
            : `<button class="btn" data-ami="${esc(x.pseudo)}">${x.lien === "recue" ? "Accepter en ami" : "+ Ami"}</button>`}${x.moi ? "" : btnOptions({ salon: g.code, pseudo: x.pseudo, bloque: !!x.bloque }, x.pseudo)}</li>`).join("")}</ul>
        ${g.membres.length < g.max_membres ? `<details ${salonCh.vientDeCreer || g.membres.length < 2 ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter par un lien (encore ${pluriel(g.max_membres - g.membres.length, "place")})</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienSalonCh(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="ch-partager">Partager l'invitation</button></div>
          <p class="small lien-partage hidden" id="ch-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : ""}</div>
      ${amisActif() && g.membres.length < g.max_membres ? `<div class="panel" id="ch-amis" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}`;
    on("ch-supprimer", () => confirmerDlg("Supprimer cette partie ?", "Elle s'arrête pour tous les joueurs du salon.", async () => {
      let r = null; try { r = await API.rpc("c_supprimer", { p_code: g.code, p_joueur: joueurDefi() }); } catch (e) {}
      toastNav(r && r.ok ? "Partie supprimée." : "Suppression impossible pour le moment."); if (salonCh && salonCh.code === g.code) { vueCh = null; rafraichirSalonCh(); }
    }));
    on("ch-revoir", () => { if (enCours && p.mon_siege != null) API.rpc("c_reprendre", { p_code: g.code, p_joueur: joueurDefi() }).catch(() => {}); salonCh.voirAttente = 0; salonCh.revoir = p.numero; vueCh = null; recevoirSalonCh(etatSalonCh); });
    const partager = async () => {
      const pseudo = (amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "Quelqu'un";
      const texte = `🐴 PETITS CHEVAUX — ${pseudo} t'invite dans le salon « ${g.nom} » : chacun sur son téléphone, jusqu'à 4 joueurs.\nCode : ${g.code}\n${lienSalonCh(g.code)}`;
      try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); }
      catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
      const c = $("ch-copie-ok"); if (c) c.classList.remove("hidden");
    };
    on("ch-partager", partager); brancherAPrevenir(partager);
    el.querySelectorAll("[data-reglage] button").forEach(b => b.addEventListener("click", () => { salonCh[b.parentNode.dataset.reglage] = Number(b.dataset.v); vueCh = null; recevoirSalonCh(etatSalonCh); }));
    el.querySelectorAll("[data-ami]").forEach(b => b.addEventListener("click", async () => {
      b.disabled = true;
      const moi = g.membres.find(x => x.moi);
      if (!(await assurerProfilAmis(moi && moi.pseudo))) { toastNav("Connexion impossible."); b.disabled = false; return; }
      try { const r = await API.rpc("am_demander", { p_joueur: joueurDefi(), p_salon: g.code, p_pseudo: b.dataset.ami });
        if (r && r.ok) { if (!r.deja) journalAmis(r.amis ? "ajout" : "demande", { par: "salon" }); toastNav(r.amis ? `${b.dataset.ami} et toi êtes maintenant amis.` : `Demande envoyée à ${b.dataset.ami}.`); }
        else toastNav(r && r.raison === "sans_profil" ? `${b.dataset.ami} n'a pas encore de liste d'amis.` : r && r.raison === "trop" ? "Trop de demandes en attente." : r && r.raison === "refuse" ? "Tu ne peux pas ajouter ce joueur." : "Demande impossible.");
      } catch (e) { toastNav("Connexion impossible."); }
      vueCh = null; rafraichirSalonCh();
    }));
    majRv("chevaux");
    on("ch-lancer", async () => {
      const b = $("ch-lancer"); b.disabled = true;
      const noms = [], pris = g.membres.map(x => x.pseudo); for (let i = 0; i < 3; i++) noms.push(CHX.nomRobot(Math.random, pris.concat(noms)));
      try { const r = await API.rpc("c_lancer", { p_code: g.code, p_joueur: joueurDefi(), p_total: total, p_nb: salonCh.nb, p_bots: noms });
        if (!r || !r.ok) toastNav({ en_cours: "Une partie est déjà en cours.", pas_hote: "Seul l'hôte lance les parties." }[r && r.raison] || "Lancement impossible.");
        else if (r.lancee === false) toastNav("Proposée : la partie part quand tout le monde a accepté."); else journalCh("partie_lancee", { numero: r.numero, joueurs: humains, robots, chevaux: salonCh.nb });
      } catch (e) { toastNav("Connexion impossible."); }
      if (!(p && p.finie)) salonCh.voirAttente = 0;   // sinon le numéro de la nouvelle partie suffit à y aller, dès qu'elle est acceptée
      vueCh = null; rafraichirSalonCh();
    });
    const za = $("ch-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el); brancherOptions(zone);
  }

  // ---------- Partie rapide (solo, contre des robots) ----------
  function lancerSoloCh(reprendre) {
    arreterChevaux();
    const ec = CHX.lire(profilDefi());
    let solo = reprendre ? ec.solo : null;
    if (!solo) {
      const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo")) || "Toi", noms = [];
      for (let i = 0; i < ec.adversaires; i++) noms.push(CHX.nomRobot(Math.random, [pseudo].concat(noms)));
      const etat = CHX.creer({ joueurs: ec.adversaires + 1, nb: ec.nb, premier: quiCommence("chevaux", ec.adversaires + 1, Math.floor(Math.random() * (ec.adversaires + 1))) });
      solo = { etat, sieges: etat.places.map((place, i) => i === 0 ? { place, pseudo, bot: false, moi: true } : { place, pseudo: noms[i - 1], bot: true, moi: false }), lancers: 0 };
      journalCh("solo_debut", { joueurs: ec.adversaires + 1, chevaux: ec.nb });
    }
    partieCh = { mode: "solo", sieges: solo.sieges, moi: 0, etat: clone(solo.etat), cible: solo.etat, file: [], vu: solo.etat.n, anim: false, attente: false, fini: false, de: null, lancers: solo.lancers | 0 };
    CHX.garderSolo(profilDefi(), { etat: partieCh.cible, sieges: partieCh.sieges, lancers: partieCh.lancers });
    monterPlateauCh("Partie rapide");
    viderFileCh();
  }
  // Une action en solo, comme _ch_agir côté serveur : le joueur lance le dé, puis choisit son cheval (un seul peut bouger : il avance d'office) ;
  // un robot (auto) fait les deux d'un coup.
  function actionSoloCh(pion, auto) {
    const P = partieCh; if (!P || P.mode !== "solo" || P.anim || P.cible.gagnant != null) return;
    let e = P.cible, p = pion; const evts = [];
    if (e.de == null) {
      const r = CHX.lancer(e, CHX.tirerDe()); e = r.etat; evts.push(r.evt); P.lancers++;
      p = auto && r.evt.suite === "choix" ? CHX.choisir(e) : r.evt.coups.length === 1 ? r.evt.coups[0] : null;
    } else if (auto) p = CHX.choisir(e);
    else if (p == null) return;
    if (p != null) { const r = CHX.jouer(e, p); if (!r) return; e = r.etat; evts.push(r.evt); }
    P.cible = e; P.vu = e.n; P.file.push(...evts);
    CHX.garderSolo(profilDefi(), { etat: e, sieges: P.sieges, lancers: P.lancers });
    viderFileCh();
  }

  // ---------- Plateau : dessin, pions, dé ----------
  function svgPlateauCh(quarts) {
    const cellule = (x, y, cl) => `<rect x="${x + 0.05}" y="${y + 0.05}" width="0.9" height="0.9" rx="0.16" class="${cl}"/>`;
    const etoile = (x, y) => { const c = x + 0.5, d = y + 0.5; return `<path class="etoile" d="M${c} ${d - 0.34}L${c + 0.1} ${d - 0.1}L${c + 0.34} ${d}L${c + 0.1} ${d + 0.1}L${c} ${d + 0.34}L${c - 0.1} ${d + 0.1}L${c - 0.34} ${d}L${c - 0.1} ${d - 0.1}Z"/>`; };
    let s = `<rect width="15" height="15" rx="0.7" class="fond"/>`;
    CHX.COINS.forEach(([x, y], p) => { s += `<rect x="${x + 0.25}" y="${y + 0.25}" width="5.5" height="5.5" rx="0.8" class="f${p}"/><rect x="${x + 0.95}" y="${y + 0.95}" width="4.1" height="4.1" rx="0.7" class="fond"/>`;
      CHX.BOXES.forEach(([bx, by]) => { s += `<circle cx="${x + bx}" cy="${y + by}" r="0.66" class="f${p} box"/>`; }); });
    CHX.PISTE.forEach(([x, y], i) => { const dep = CHX.DEPARTS.indexOf(i); s += cellule(x, y, dep >= 0 ? `f${dep}` : "case"); if (CHX.estSure(i)) s += etoile(x, y).replace('class="etoile"', dep >= 0 ? 'class="etoile dep"' : 'class="etoile"'); });
    CHX.COULOIRS.forEach((liste, p) => liste.forEach(([x, y]) => { s += cellule(x, y, `f${p}`); }));
    s += `<path d="M6 6L7.5 7.5L6 9Z" class="f0 tri"/><path d="M6 6L9 6L7.5 7.5Z" class="f1 tri"/><path d="M9 6L9 9L7.5 7.5Z" class="f2 tri"/><path d="M6 9L9 9L7.5 7.5Z" class="f3 tri"/>`;
    return `<svg viewBox="0 0 15 15" aria-hidden="true"><g transform="rotate(${90 * quarts} 7.5 7.5)">${s}</g></svg>`;
  }
  const htmlDeCh = (v) => { const pts = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[v] || [];
    return Array.from({ length: 9 }, (_, i) => `<i class="${pts.includes(i) ? "pt" : ""}"></i>`).join(""); };
  // Personnage d'un siège : le mien, celui du membre du salon qui l'occupe (les pseudos d'un salon sont tous différents), ou un robot.
  const persoSiegeCh = (s, taille, j) => { const m = !s.bot && etatSalonCh ? etatSalonCh.membres.find(x => x.pseudo === s.pseudo) : null;
    return htmlAvatarJoueur({ pseudo: s.pseudo, moi: s.moi, avatar: m && m.avatar }, taille, j); };
  // Ligne d'un classement : couleur du siège, personnage (pas pour un robot), nom.
  const htmlNomSiegeCh = (s, j, toi) => `<span class="nom-av"><span class="ch-puce p${s.place}"></span>${s.bot ? "" : persoSiegeCh(s, 26, j)}<span>${esc(s.pseudo)}${s.bot ? " 🤖" : ""}${toi ? " (toi)" : ""}</span></span>`;
  const nomCh = (j) => { const s = partieCh.sieges[j]; return s.moi ? "Tu" : s.pseudo; };

  function monterPlateauCh(titre) {
    const P = partieCh, el = $("ecran-chevaux");
    // La vue est tournée pour que le joueur ait son écurie en bas à gauche (un spectateur garde la vue de la place 0).
    P.quarts = CHX.quartsPour(P.moi != null ? P.etat.places[P.moi] : P.etat.places[0]);
    barreBac(true);
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge chevaux">${esc(titre)}${P.mode === "salon" ? ` · partie ${P.numero}` : ""}</span>
        <span class="ch-entete-actions"><button class="btn-rouge" id="ch-quitter">Quitter</button></span></div>
      <div class="ch-joueurs${P.sieges.length > 3 ? " serre" : ""}" id="ch-joueurs"></div>
      <div class="ch-plateau" id="ch-plateau">${svgPlateauCh(P.quarts)}<div id="ch-pions">${P.etat.pions.map((liste, j) => liste.map((_, i) =>
        `<button type="button" class="ch-pion p${P.etat.places[j]}" id="ch-p-${j}-${i}" data-j="${j}" data-i="${i}" disabled aria-label="Cheval ${i + 1} de ${esc(P.sieges[j].pseudo)}"><span aria-hidden="true">♞\uFE0E</span></button>`).join("")).join("")}</div><p class="ch-dit hidden" id="ch-dit"></p></div>
      <div class="ch-zone"><button type="button" class="ch-de" id="ch-de" disabled aria-label="Lancer le dé"></button>
        <div class="ch-info"><p id="ch-msg" role="status" aria-live="polite"></p><div class="ch-temps hidden" id="ch-temps"><i id="ch-jauge"></i></div></div></div>
      <div class="ch-choix" id="ch-choix"></div>
      ${P.mode === "salon" && P.moi != null ? `<div class="ch-reactions" id="ch-reactions" role="group" aria-label="Envoyer une réaction aux autres joueurs">${REACTIONS_CH.slice(1).map((e, i) => `<button type="button" data-reaction="${i + 1}" aria-label="Réaction ${e}">${e}</button>`).join("")}</div>` : ""}
      <div id="ch-fin"></div>${P.mode === "salon" ? htmlTchatCh(true) + (P.moi != null ? htmlSignalerCh() : "") : ""}`;
    $("ch-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : ouvrirChevaux)); brancherTchatCh(); if ($("ch-signaler")) $("ch-signaler").addEventListener("click", choisirJoueurCh);
    el.querySelectorAll("[data-reaction]").forEach(b => b.addEventListener("click", () => envoyerReactionCh(Number(b.dataset.reaction))));
    debloquerSonCh();
    $("ch-de").addEventListener("click", lancerDeCh);
    $("ch-plateau").addEventListener("click", toucherPlateauCh);
    placerPionsCh(); rendreJoueursCh(); majDeCh(P.cible.tour, P.cible.de); rendreControlesCh();
    clearInterval(ticCh); ticCh = P.mode === "salon" ? setInterval(majTempsCh, 250) : null;
    window.scrollTo(0, 0);
  }
  // Toucher le plateau : on prend le plus proche de mes chevaux, pour que des pions serrés sur un petit écran restent
  // faciles à viser. S'il ne peut pas bouger, on dit pourquoi au lieu d'en avancer un autre.
  function toucherPlateauCh(ev) {
    const P = partieCh; if (!P || P.anim || P.attente || P.moi == null || P.moi !== P.cible.tour || P.cible.de == null || P.cible.gagnant != null) return;
    const cible = ev.target.closest(".ch-pion");
    if (ev.detail === 0) { if (cible && Number(cible.dataset.j) === P.moi) choisirPionCh(Number(cible.dataset.i)); return; }   // clavier, lecteur d'écran
    const zone = $("ch-pions").getBoundingClientRect(); let pion = null, mini = Math.max(28, zone.width / 15 * 1.3);
    P.cible.pions[P.moi].forEach((p, i) => { if (p >= CHX.MAISON) return;
      const r = $(`ch-p-${P.moi}-${i}`).getBoundingClientRect(), d = Math.hypot(ev.clientX - r.left - r.width / 2, ev.clientY - r.top - r.height / 2);
      if (d < mini) { mini = d; pion = i; } });
    if (pion == null) return;
    if (CHX.coups(P.cible, P.cible.de).includes(pion)) return choisirPionCh(pion);
    msgCh(P.cible.pions[P.moi][pion] === -1 ? `Tu as fait ${P.cible.de} : il faut un 1 ou un 6 pour sortir ce cheval.` : `Ce cheval ne peut pas avancer de ${P.cible.de} : choisis-en un autre.`);
  }
  // Un pas du cheval en mouvement : il saute sur la case, s'y arrête, et laisse sa trace sur celle qu'il quitte.
  function pasCh(j, i, pos) {
    const P = partieCh, el = $(`ch-p-${j}-${i}`), avant = P.etat.pions[j][i];
    if (avant >= 0) { const [x, y] = CHX.tourner(...CHX.centre(P.etat.places[j], avant, i), P.quarts), t = document.createElement("i");
      t.className = `ch-trace p${P.etat.places[j]}`; t.style.left = (x / 15 * 100) + "%"; t.style.top = (y / 15 * 100) + "%"; $("ch-pions").prepend(t); }
    P.etat.pions[j][i] = pos; placerPionsCh();
    if (el && el.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const T = "translate(-50%, -50%)"; el.animate([{ transform: T }, { transform: `translate(-50%, -85%) scale(1.15)`, offset: .45 }, { transform: T }], { duration: 190, easing: "ease-in-out" }); }
  }
  function placerPionsCh() {
    const P = partieCh; if (!P) return;
    const pos = [], tas = {};
    P.etat.pions.forEach((liste, j) => liste.forEach((p, i) => { const [x, y] = CHX.tourner(...CHX.centre(P.etat.places[j], p, i), P.quarts), cle = Math.round(x * 4) + ":" + Math.round(y * 4);
      const hors = p === -1 || p >= CHX.MAISON || P.enMain === `${j}-${i}`;   // le cheval en mouvement passe au centre des cases
       if (!hors) (tas[cle] = tas[cle] || []).push(pos.length); pos.push({ j, i, x, y, hors, cle }); }));
    const DEC = [[-0.2, -0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2]];
    pos.forEach((o, n) => { const el = $(`ch-p-${o.j}-${o.i}`); if (!el) return;
      const groupe = !o.hors && tas[o.cle].length > 1 ? tas[o.cle] : null, k = groupe ? groupe.indexOf(n) : 0, d = groupe ? DEC[k % 4] : [0, 0];
      el.style.left = ((o.x + d[0]) / 15 * 100) + "%"; el.style.top = ((o.y + d[1]) / 15 * 100) + "%";
      el.classList.toggle("petit", !!groupe || P.etat.pions[o.j][o.i] >= CHX.MAISON); });
  }
  function rendreJoueursCh(jActif) {
    const P = partieCh; if (!P || !$("ch-joueurs")) return;
    P.jMontre = jActif != null ? jActif : null;
    const j0 = jActif != null ? jActif : P.cible.gagnant != null ? -1 : P.cible.tour, maintenant = Date.now();
    $("ch-joueurs").innerHTML = P.sieges.map((s, j) => { const rentres = P.etat.pions[j].filter(p => p === CHX.MAISON).length, r = P.reactions && P.reactions[j], bulle = r && maintenant < r.fin;
      const html = `<div class="ch-joueur p${s.place}${j === j0 ? " actif" : ""}${s.en_ligne === false ? " absent" : ""}">${s.bot ? `<span class="ch-perso ch-robot" role="img" title="Robot" aria-label="robot">🤖</span>` : `<span class="ch-perso" aria-hidden="true">${persoSiegeCh(s, 30, j)}</span>`}<div class="txt"><b>${esc(s.pseudo)}</b>
        <small>${s.moi ? "toi · " : ""}${s.auto && !s.bot ? "pilote auto · " : ""}${rentres}/${P.etat.nb} 🏠</small></div>${bulle ? `<span class="ch-bulle${r.neuf ? " neuf" : ""}" data-j="${j}" role="img" aria-label="${esc(s.pseudo)} réagit : ${REACTIONS_CH[r.e]}">${REACTIONS_CH[r.e]}</span>` : ""}</div>`;
      if (bulle) r.neuf = false; return html; }).join("");
  }
  // Affiche la réaction d'un joueur au-dessus de son nom pendant 2,6 secondes. t : date de la réaction (sert à ne la montrer qu'une fois).
  function montrerReactionCh(j, e, t) {
    const P = partieCh; if (!P || !REACTIONS_CH[e]) return;
    P.reactions = P.reactions || {};
    if (P.reactions[j] && P.reactions[j].t >= t) return;
    P.reactions[j] = { e, t, fin: Date.now() + 2600, neuf: true };
    rendreJoueursCh(P.jMontre); effetCh("reaction");
    setTimeout(() => { if (partieCh === P) rendreJoueursCh(P.jMontre); }, 2650);
  }
  function envoyerReactionCh(e) {
    const P = partieCh; if (!P || P.mode !== "salon" || P.moi == null) return;
    debloquerSonCh();
    const boutons = document.querySelectorAll("[data-reaction]"); boutons.forEach(b => { b.disabled = true; }); setTimeout(() => boutons.forEach(b => { b.disabled = false; }), 1100);
    montrerReactionCh(P.moi, e, Date.now());
    API.rpc("c_reagir", { p_code: salonCh.code, p_joueur: joueurDefi(), p_reaction: e }).catch(() => {});
  }
  function htmlTchatCh(enJeu) {
    if (!tchatCh || !tchatActif()) return "";
    return `<div class="${enJeu ? "" : "panel "}ch-tchat" id="ch-tchat">${enJeu ? "" : "<h2>Discussion</h2>"}
      <div class="ch-tchat-liste" id="ch-tchat-liste" role="log" aria-live="polite" aria-label="Discussion du salon" tabindex="0"></div>
      <form class="ch-tchat-form" id="ch-tchat-form"><input class="champ" id="ch-tchat-champ" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="Écrire aux joueurs…" aria-label="Ton message aux joueurs du salon"><button class="btn primary" type="submit">Envoyer</button></form>
      <p class="small ch-tchat-note" id="ch-tchat-note" role="status">${NOTE_TCHAT}</p></div>`;
  }
  function brancherTchatCh() {
    const f = $("ch-tchat-form"), T = tchatCh; if (!f || !T) return;
    const champ = $("ch-tchat-champ"); champ.value = T.brouillon;
    champ.addEventListener("input", () => { T.brouillon = champ.value; });
    f.addEventListener("submit", (ev) => { ev.preventDefault(); direCh(); });
    rendreTchatCh(true);
  }
  const siegeDeCh = (pseudo) => partieCh && partieCh.mode === "salon" ? partieCh.sieges.find(x => !x.bot && x.pseudo === pseudo) : null;
  function rendreTchatCh(enBas) {
    const l = $("ch-tchat-liste"), T = tchatCh; if (!l || !T) return;
    const colle = enBas || l.scrollHeight - l.scrollTop - l.clientHeight < 30;
    l.innerHTML = T.messages.length ? T.messages.map(m => { const sg = siegeDeCh(m.pseudo);
      return `<p>${sg ? `<span class="ch-puce p${sg.place}"></span> ` : ""}<b>${esc(m.pseudo)}${m.moi ? " (toi)" : ""}</b> ${esc(m.texte)}</p>`; }).join("") : `<p class="vide">Aucun message pour l'instant.</p>`;
    if (colle) l.scrollTop = l.scrollHeight;
  }
  function noteTchatCh(erreur) { const n = $("ch-tchat-note"); if (!n) return; n.textContent = erreur || NOTE_TCHAT; n.classList.toggle("err", !!erreur); }
  // jusqua : numéro du dernier message annoncé par le salon (ou celui qu'on vient d'envoyer).
  async function chargerTchatCh(jusqua) {
    const T = tchatCh; if (!T || T.charge) return;
    T.charge = true;
    try {
      const r = await API.rpc("c_messages", { p_code: T.code, p_joueur: joueurDefi(), p_apres: T.dernier });
      if (tchatCh !== T || !r || !r.ok) return;
      const neufs = r.messages.filter(m => m.id > T.dernier), premiere = !T.pret;
      T.messages = T.messages.concat(neufs).slice(-60); T.dernier = Math.max(T.dernier, jusqua || 0, ...neufs.map(m => m.id)); T.pret = true;
      if (neufs.length) rendreTchatCh(neufs.some(m => m.moi));
      const autres = neufs.filter(m => !m.moi);   // les messages déjà là à l'arrivée dans le salon ne sont pas annoncés
      if (!premiere && autres.length) { annoncerMessageCh(autres[autres.length - 1]); effetCh("reaction"); }
    } catch (e) {} finally { T.charge = false; }
  }
  // Pendant la partie, la discussion est sous le plateau : le dernier message reçu s'affiche 4,5 s en haut du plateau.
  function annoncerMessageCh(m) {
    const d = $("ch-dit"), T = tchatCh; if (!d || !T) return;
    const sg = siegeDeCh(m.pseudo);
    d.innerHTML = `${sg ? `<span class="ch-puce p${sg.place}"></span> ` : ""}<b>${esc(m.pseudo)}</b> ${esc(m.texte)}`;
    d.classList.remove("hidden", "neuf"); void d.offsetWidth; d.classList.add("neuf");
    clearTimeout(T.minuterie); T.minuterie = setTimeout(() => { const e = $("ch-dit"); if (e) e.classList.add("hidden"); }, 4500);
  }
  async function direCh() {
    const T = tchatCh, champ = $("ch-tchat-champ"); if (!T || !champ || T.envoi) return;
    const texte = champ.value.replace(/\s+/g, " ").trim(); if (!texte) return;
    const bouton = () => document.querySelector("#ch-tchat-form button");
    T.envoi = true; bouton().disabled = true; debloquerSonCh();
    try {
      const r = await API.rpc("c_dire", { p_code: T.code, p_joueur: joueurDefi(), p_texte: texte });
      if (tchatCh !== T) return;
      if (r && r.ok) { T.brouillon = ""; const c = $("ch-tchat-champ"); if (c) c.value = ""; noteTchatCh(""); await chargerTchatCh(r.id); }
      else noteTchatCh(RAISONS_TCHAT[r && r.raison] || "Message non envoyé.");
    } catch (e) { if (tchatCh === T) noteTchatCh("Connexion impossible : message non envoyé."); }
    finally { T.envoi = false; const b = bouton(); if (b) b.disabled = false; }
  }
  function majDeCh(j, v) {
    const de = $("ch-de"), P = partieCh; if (!de || !P) return;
    de.className = `ch-de p${P.etat.places[j]}`; de.innerHTML = v ? htmlDeCh(v) : `<span class="ch-de-txt">${P.moi === j && P.cible.gagnant == null ? "Lancer" : "…"}</span>`;
  }
  async function animerDeCh(j, v) {
    const de = $("ch-de"); if (!de) return;
    de.className = `ch-de p${partieCh.etat.places[j]} roule`;
    for (let k = 0; k < 6; k++) { de.innerHTML = htmlDeCh(1 + Math.floor(Math.random() * 6)); await pauseCh(RYTHME_CH.de / 6); if (!$("ch-de")) return; }
    de.classList.remove("roule"); de.innerHTML = htmlDeCh(v);
  }
  const msgCh = (t) => { const m = $("ch-msg"); if (m) m.textContent = t; };

  // Joue les événements en attente, dans l'ordre : dé, déplacement case par case, prises. Puis affiche l'état à jour.
  async function viderFileCh() {
    const P = partieCh; if (!P || P.anim) return;
    P.anim = true;
    const vivant = () => partieCh === P && ecranCourant === "chevaux";
    while (vivant() && P.file.length) {
      const evt = P.file.shift(), qui = nomCh(evt.j), moi = P.sieges[evt.j].moi;
      $("ch-de").disabled = true; $("ch-choix").innerHTML = ""; document.querySelectorAll(".ch-pion.jouable").forEach(b => { b.classList.remove("jouable"); b.disabled = true; });
      rendreJoueursCh(evt.j);
      if (evt.t === "de") {
        msgCh(moi ? "Tu lances le dé…" : `${qui} lance le dé…`); effetCh("de", moi ? 20 : 0);
        await animerDeCh(evt.j, evt.de); if (!vivant()) return;
        if (evt.suite === "passe") { msgCh(moi ? `${evt.de} : aucun cheval ne peut bouger.` : `${evt.de} : ${qui} ne peut pas bouger.`); await pauseCh(RYTHME_CH.passe); }
        else if (evt.suite === "trois_six") { msgCh(moi ? "Trois 6 de suite : ton tour passe." : `Trois 6 de suite : le tour de ${qui} passe.`); await pauseCh(RYTHME_CH.trois_six); }
        else { msgCh(moi ? `Tu as fait ${evt.de}.` : `${qui} a fait ${evt.de}.`); await pauseCh(RYTHME_CH.resultat); }
      } else {
        const etapes = evt.depuis === -1 ? [0] : Array.from({ length: evt.vers - evt.depuis }, (_, k) => evt.depuis + k + 1);
        const pion = $(`ch-p-${evt.j}-${evt.pion}`), sort = evt.depuis === -1; if (pion) pion.classList.add("bouge");
        P.enMain = `${evt.j}-${evt.pion}`;
        msgCh(sort ? (moi ? "Ton cheval sort de l'écurie." : `${qui} sort un cheval.`) : moi ? `Tu avances de ${evt.de}.` : `${qui} avance de ${evt.de}.`);
        for (const pos of etapes) { pasCh(evt.j, evt.pion, pos); effetCh(sort ? "sortie" : "pas"); await pauseCh(sort ? RYTHME_CH.sortie : RYTHME_CH.pas); if (!vivant()) return; }
        P.enMain = null; if (pion) pion.classList.remove("bouge"); placerPionsCh();
        document.querySelectorAll(".ch-trace").forEach(t => t.remove());
        if (evt.prises.length) {
          evt.prises.forEach(([k, q]) => { P.etat.pions[k][q] = -1; }); placerPionsCh();
          const victimes = [...new Set(evt.prises.map(([k]) => P.sieges[k].moi ? "toi" : P.sieges[k].pseudo))].join(", ");
          effetCh("prise", evt.prises.some(([k]) => P.sieges[k].moi) ? [70, 50, 140] : moi ? 40 : 0);
          msgCh(moi ? `Tu renvoies ${victimes === "toi" ? "ton propre cheval" : victimes} à l'écurie ! Tu rejoues.` : `${qui} renvoie ${victimes} à l'écurie !`); await pauseCh(RYTHME_CH.prise);
        } else if (evt.vers === CHX.MAISON && !evt.gagne) { effetCh("maison", moi ? 30 : 0); msgCh(moi ? "Un cheval à la maison ! Tu rejoues." : `${qui} rentre un cheval à la maison.`); await pauseCh(RYTHME_CH.maison); }
        rendreJoueursCh(evt.j);
      }
      P.dernierJ = evt.j;
      if (!vivant()) return;
    }
    P.anim = false;
    if (!vivant()) return;
    P.etat = clone(P.cible); placerPionsCh(); rendreJoueursCh(); rendreControlesCh();
    if (P.cible.gagnant != null) return finPartieCh();
    if (P.mode === "solo" && P.sieges[P.cible.tour].bot) { clearTimeout(P.minuterie); P.minuterie = setTimeout(() => { if (partieCh === P) actionSoloCh(null, true); }, RYTHME_CH.souffle); }
  }

  // Ce que le joueur peut faire maintenant : lancer le dé, choisir un cheval, ou regarder les autres jouer.
  function rendreControlesCh() {
    const P = partieCh; if (!P || P.anim) return;
    const e = P.cible, de = $("ch-de"), zone = $("ch-choix");
    zone.innerHTML = ""; document.querySelectorAll(".ch-pion").forEach(b => { b.classList.remove("jouable"); b.disabled = true; b.setAttribute("aria-label", `Cheval ${Number(b.dataset.i) + 1} de ${P.sieges[b.dataset.j].pseudo}`); });
    if (e.gagnant != null) { de.disabled = true; return; }
    const j = e.tour, aMoi = P.moi === j, siege = P.sieges[j];
    majDeCh(j, e.de);
    if (P.mode === "salon" && P.moi != null && P.sieges[P.moi].auto) {
      de.disabled = true; msgCh("Pilote automatique : un robot joue à ta place.");
      zone.innerHTML = `<button class="btn primary btn-large" id="ch-main">Reprendre la main</button>`;
      $("ch-main").addEventListener("click", async () => { try { await API.rpc("c_reprendre", { p_code: salonCh.code, p_joueur: joueurDefi() }); } catch (e2) {} rafraichirSalonCh(); });
      return;
    }
    if (!aMoi) { de.disabled = true; msgCh(`${siege.pseudo} ${e.de == null ? "va lancer le dé" : "choisit son cheval"}…`); return; }
    if (e.de == null) {
      // Le tour vient d'arriver chez moi (pas une relance après mon propre 6) : un petit signal, utile quand on regarde ailleurs.
      if (P.sonTour !== e.n) { P.sonTour = e.n; if (P.dernierJ !== j) effetCh("tour", 30); }
      de.disabled = !!P.attente; de.classList.add("a-toi"); msgCh(e.six ? "Encore à toi : relance le dé !" : "À toi : touche le dé pour le lancer."); return; }
    de.disabled = true;
    // Plusieurs chevaux peuvent bouger : ils sont entourés, le joueur touche celui qu'il veut, sans proposition du jeu.
    CHX.coups(e, e.de).forEach(i => { const b = $(`ch-p-${j}-${i}`); if (!b) return;
      b.classList.add("jouable"); b.disabled = !!P.attente; b.setAttribute("aria-label", `Cheval ${i + 1} : ${e.pions[j][i] === -1 ? "sortir de l'écurie" : `avancer de ${e.de}`}`); });
    msgCh(`Tu as fait ${e.de} : touche le cheval que tu veux ${e.pions[j].every(p => p === -1 || p >= CHX.MAISON) ? "sortir" : "jouer"}.`);
  }
  function majTempsCh() {
    const P = partieCh, z = $("ch-temps"); if (!P || !z || P.mode !== "salon") return;
    const aMoi = P.cible.gagnant == null && P.moi === P.cible.tour && !P.anim && !(P.moi != null && P.sieges[P.moi].auto);
    z.classList.toggle("hidden", !aMoi); if (!aMoi) return;
    const reste = Date.parse(P.limite) - (Date.now() + decalageCh);
    $("ch-jauge").style.width = Math.max(0, Math.min(100, reste / 300)) + "%"; z.classList.toggle("urgent", reste < 8000);
  }

  async function lancerDeCh() {
    debloquerSonCh();
    const P = partieCh; if (!P || P.anim || P.attente || P.cible.gagnant != null || P.moi !== P.cible.tour || P.cible.de != null) return;
    if (P.mode === "solo") return actionSoloCh(null, false);
    await actionSalonCh("c_de", {});
  }
  async function choisirPionCh(pion) {
    debloquerSonCh();
    const P = partieCh; if (!P || P.anim || P.attente || P.cible.gagnant != null || P.moi !== P.cible.tour || P.cible.de == null) return;
    if (!CHX.coups(P.cible, P.cible.de).includes(pion)) return;
    if (P.mode === "solo") return actionSoloCh(pion, false);
    await actionSalonCh("c_coup", { p_pion: pion });
  }
  async function actionSalonCh(nom, corps) {
    const P = partieCh; P.attente = true; rendreControlesCh();
    if (nom === "c_de") { const de = $("ch-de"); de.classList.add("roule"); }
    let r = null;
    try { r = await API.rpc(nom, Object.assign({ p_code: salonCh.code, p_joueur: joueurDefi() }, corps)); } catch (e) { toastNav("Connexion impossible : réessaie."); }
    if (partieCh !== P) return;
    P.attente = false; const de = $("ch-de"); if (de) de.classList.remove("roule");
    if (r && r.ok && r.salon) return recevoirSalonCh(r.salon);
    rendreControlesCh(); if (r && !r.ok) rafraichirSalonCh();
  }

  function finPartieCh() {
    const P = partieCh; if (!P || P.fini) return; P.fini = true;
    const e = P.cible, rangs = CHX.classement(e), gagnant = P.sieges[e.gagnant], gagne = P.moi === e.gagnant;
    msgCh(gagne ? "Tous tes chevaux sont rentrés : tu gagnes !" : `${gagnant.pseudo} a rentré tous ses chevaux.`);
    effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0);
    barreBac(false);
    if (P.mode === "solo") { CHX.enregistrerPartie(profilDefi(), gagne); journalCh("solo_fin", { gagne, lancers: P.lancers, joueurs: P.sieges.length, chevaux: e.nb }); }
    else if (P.moi != null) journalCh("partie_finie", { gagne, numero: P.numero });
    // Le dernier cheval vient d'arriver : on laisse voir le plateau un instant, puis la page du podium prend sa place.
    // L'XP est comptée tout de suite. Une partie rouverte après sa fin ne rapporte rien : un robot a tenu la place.
    P.xp = P.mode === "solo" ? xpSeul("chevaux", P, gagne) : P.moi != null && P.direct ? xpDirect("chevaux", etatSalonCh.code + "-" + P.numero, gagne, P.sieges.some(s => !s.bot && !s.moi)) : "";
    if (P.dernierJ == null) return montrerPodiumCh(rangs, gagne);
    setTimeout(() => { if (partieCh === P && ecranCourant === "chevaux") montrerPodiumCh(rangs, gagne); }, 1300);
  }
  // Page de fin : podium, classement général de la partie, puis (salon) le cumul des victoires depuis l'ouverture du salon.
  function montrerPodiumCh(rangs, gagne) {
    const P = partieCh, e = P.cible, solo = P.mode === "solo", gagnant = P.sieges[e.gagnant];
    const nom = (s) => `${esc(s.pseudo)}${s.bot ? " 🤖" : ""}`;
    const marche = (i) => { if (!rangs[i]) return ""; const s = P.sieges[rangs[i].j];
      return `<li class="marche m${i + 1} p${s.place}" id="ch-marche-${i + 1}"><span class="jeton${s.bot ? "" : " perso"}" aria-hidden="true">${s.bot ? "♞\uFE0E" : persoSiegeCh(s, i ? 40 : 56, rangs[i].j)}</span><b>${nom(s)}</b><small>${s.moi && s.pseudo !== "Toi" ? "toi · " : ""}${rangs[i].rentres}/${e.nb} 🏠</small><span class="bloc"><span aria-hidden="true">${["🥇", "🥈", "🥉"][i]}</span><span class="cache">${i + 1}${i ? "e" : "er"}</span></span></li>`; };
    const membres = !solo && etatSalonCh && etatSalonCh.membres.filter(m => m.parties) || [], cumul = membres.slice().sort((x, y) => y.victoires - x.victoires || x.parties - y.parties);
    const bilan = solo ? CHX.lire(profilDefi()) : null;
    $("ch-fin").innerHTML = `<div class="ch-page-fin"><h2 class="titre-ecran" id="ch-titre-fin" tabindex="-1">${gagne ? "🏆 Victoire !" : `${esc(gagnant.pseudo)} gagne la partie`}</h2>
      <ol class="ch-podium" aria-label="Podium">${marche(0)}${marche(1)}${marche(2)}</ol>
      ${P.xp || ""}<div class="actions-fin">${solo ? `<button class="btn primary btn-large" id="ch-rejouer">Rejouer</button>${rangFin("ch-vers-salon", "Jouer avec des amis")}`
        : `${etatSalonCh && etatSalonCh.ouvert ? zoneRv("chevaux") : ""}<button class="btn btn-large" id="ch-vers-attente">${etatSalonCh && etatSalonCh.hote ? "Changer les réglages" : "Retour au salon"}</button>${boutonAutresJeux()}`}</div>
      <div class="panel"><h2>Classement général</h2><table class="classement" id="ch-general">${rangs.map((r, i) => { const s = P.sieges[r.j]; return `<tr class="${s.moi ? "moi" : ""}"><td class="rang">${["🥇", "🥈", "🥉"][i] || i + 1}</td><td>${htmlNomSiegeCh(s, r.j, s.moi && s.pseudo !== "Toi")}</td><td class="num">${r.rentres}/${e.nb} à la maison</td></tr>`; }).join("")}</table>
        ${solo ? `<p class="small" style="margin:10px 0 0">Tes parties rapides : ${pluriel(bilan.victoires, "victoire")} sur ${pluriel(bilan.parties, "partie")}.</p>` : ""}</div>
      ${cumul.length > 1 ? `<div class="panel"><h2>Victoires dans ce salon</h2><table class="classement" id="ch-cumul">${cumul.map(m => `<tr class="${m.moi ? "moi" : ""}"><td class="rang">${1 + cumul.filter(x => x.victoires > m.victoires).length}</td><td>${htmlNomJoueur(etatSalonCh, m)}</td><td class="num">${m.victoires} sur ${pluriel(m.parties, "partie")}</td></tr>`).join("")}</table></div>` : ""}
      <div class="actions"><button class="lien-discret" id="ch-voir-plateau">Voir le plateau</button></div></div>`;
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const plateau = (visible) => ["ch-entete", "ch-joueurs", "ch-plateau", "ch-zone", "ch-choix", "ch-reactions"].forEach(c => { const z = document.querySelector(`#ecran-chevaux > .${c}`); if (z) z.classList.toggle("hidden", !visible); });
    on("ch-rejouer", () => lancerSoloCh(false));
    on("ch-vers-salon", ouvrirChevaux);
    on("ch-vers-attente", () => { salonCh.voirAttente = P.numero; vueCh = null; recevoirSalonCh(etatSalonCh); window.scrollTo(0, 0); });
    on("ch-voir-plateau", () => { const b = $("ch-voir-plateau"), montre = b.dataset.visible !== "1"; b.dataset.visible = montre ? "1" : ""; plateau(montre); b.textContent = montre ? "Cacher le plateau" : "Voir le plateau"; window.scrollTo(0, 0); });
    brancherNav($("ch-fin")); if (!solo) majRv("chevaux");
    plateau(false); window.scrollTo(0, 0); $("ch-titre-fin").focus({ preventScroll: true });
    if (gagne && P.dernierJ != null) confettis();
  }
  // Partie d'un salon : un robot prend la place, et le joueur retrouve la page du salon (« Reprendre la partie » lui rend la main).
  function quitterPartieCh() {
    API.rpc("c_quitter", { p_code: salonCh.code, p_joueur: joueurDefi() }).catch(() => {});
    salonCh.voirAttente = partieCh.numero; vueCh = null; recevoirSalonCh(etatSalonCh); window.scrollTo(0, 0);
  }
