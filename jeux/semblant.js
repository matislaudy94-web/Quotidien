// Faux-semblant : le code du jeu, chargé quand on l'ouvre (voir « Jeux chargés à la demande » dans index.html).
// Entre amis seulement, de 3 à 10 joueurs. Le serveur tient tout : les mots, les rôles, l'ordre, les votes, les points et
// les chronos. Ce téléphone ne reçoit que le mot de son joueur ; il affiche l'état et envoie des gestes, avec le « pas »
// de la partie (un geste arrivé trop tard est refusé, jamais appliqué à l'étape suivante).
  let ticFx = null, vueFx = null, vuFx = null, minuterieMotFx = null, secFx = 0, forceFx = 0, podiumFx = null;
  const lienFx = (code) => location.origin + location.pathname + "?semblant=" + code;
  const mentionVisiteurFx = () => visiteurSemblant ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement à Faux-semblant.</p>` : "";
  const ptsFx = (n) => pluriel(n | 0, "point");
  const htmlRoleFx = (r) => `<span class="fx-role r${r}">${FXX.ROLES[r].nom}</span>`;
  const listeFx = (l) => l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l[l.length - 1] : l[0] || "";
  const medailleFx = (i) => ["🥇", "🥈", "🥉"][i] || i + 1;
  const nomFx = (m) => m ? (m.moi ? "Toi" : esc(m.pseudo)) : "?";
  const parSiegeFx = (g, k) => g.membres.find(x => x.siege === k);
  const dessinFx = (g, m, taille) => htmlAvatarJoueur(m, taille, Math.max(0, g.membres.indexOf(m)));
  const repFx = (r) => listeFx([0, 1, 2].filter(i => r[i]).map(i => `${r[i]} ${r[i] > 1 ? FXX.ROLES[i].pluriel : FXX.ROLES[i].nom}`));
  function arreterFx() { clearTimeout(sondeFx); clearInterval(ticFx); clearTimeout(minuterieMotFx); sondeFx = ticFx = minuterieMotFx = null; salonFx = null; etatSalonFx = null; vueFx = vuFx = null; podiumFx = null; }

  // ---------- L'accueil du jeu ----------
  function ouvrirSemblant(depuisAmis) {
    if (typeof depuisAmis === "boolean") fxDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterFx();
    if (!fxOuvertTrace) { fxOuvertTrace = true; journalFx("ouverture", {}); }
    afficherEcran("semblant"); rendreFxAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }
  function rendreFxAccueil() {
    const el = $("ecran-semblant"), salons = FXX.memoire(profilDefi()).salons;
    barreBac(false);
    el.innerHTML = `${mentionVisiteurFx()}<span class="mode-badge semblant">Faux-semblant</span><h2 class="titre-ecran" style="margin-top:4px">Un mot pour tous… ou presque</h2>
      <div class="fx-bulles" aria-hidden="true"><span>Sable</span><span>Vagues</span><span class="faux">Chlore ?</span></div>
      <p class="sous-ecran">Donne un indice sur ton mot sans en dire trop, écoute les autres, puis vote contre celui qui fait semblant.</p>${boutonRegles("semblant")}
      <div class="panel"><h2>Jouer entre amis</h2>
        <p class="small" style="margin:0">De ${FXX.MIN} à ${FXX.MAX} joueurs, chacun sur son téléphone, à distance ou autour de la même table.</p>
        <div class="actions-fin"><div class="rang"><button class="btn btn-jaune" id="fx-creer">Créer un salon</button><button class="btn" id="fx-rejoindre">J'ai un code</button></div></div></div>
      <div id="fx-form"></div>
      ${amisActif() ? `<div class="panel" id="fx-amis" data-jeu="semblant" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${salons.length ? `<div class="panel" id="fx-salons"><h2>Mes salons</h2>${salons.slice(0, 6).map(x => `<div class="amis-ligne"><div class="qui"><strong>${esc(x.titre)}</strong><span class="small">${esc(x.code)}</span></div><button class="btn" data-salon="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="panel"><details id="fx-regles"${salons.length ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="bn-regles">
        <li>Presque tout le monde reçoit <strong>le même mot</strong> : ce sont les <strong>Initiés</strong>.</li>
        <li>Le <strong>Décalé</strong> reçoit un mot <strong>proche</strong>, sans le savoir. Le <strong>Sans-Mot</strong> ne reçoit rien, et il le sait.</li>
        <li>Chacun donne <strong>un indice</strong> sur son mot, on discute, puis on <strong>vote</strong> : le joueur le plus désigné sort et montre son rôle.</li>
        <li>Les Initiés gagnent quand tous les infiltrés sont sortis. Les infiltrés gagnent quand il ne reste qu'un Initié.</li>
        <li>Un Sans-Mot qui sort a <strong>un essai</strong> pour trouver le mot des Initiés : s'il réussit, il gagne.</li></ul></details></div>`;
    $("fx-creer").addEventListener("click", () => amis.profil ? defierAmis([], "semblant") : formulaireFx(true));
    $("fx-rejoindre").addEventListener("click", () => formulaireFx(false));
    el.querySelectorAll("#fx-salons [data-salon]").forEach(b => b.addEventListener("click", () => ouvrirSalonFx(b.dataset.salon)));
    const za = $("fx-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }
  const champPseudoFx = () => `<label class="small" for="fx-champ-pseudo">Ton pseudo (visible par les autres joueurs)</label>
    <input class="champ" id="fx-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>`;
  function formulaireFx(creer) {
    const zone = $("fx-form");
    zone.innerHTML = `<div class="panel"><h2>${creer ? "Créer un salon" : "Rejoindre un salon"}</h2><form id="fx-form-salon">
        ${creer ? "" : `<label class="small" for="fx-champ-code">Code du salon (6 caractères)</label><input class="champ" id="fx-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        ${champPseudoFx()}
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${creer ? "Créer le salon" : "Rejoindre"}</button></div><p class="fx-err" id="fx-err" role="alert"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("fx-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("fx-champ-pseudo").value); if (!pseudo) { $("fx-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo); const b = ev.target.querySelector("[type=submit]"), lib = b.textContent; b.disabled = true; b.textContent = "Un instant…";
      try {
        const code = creer ? "" : $("fx-champ-code").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = creer ? await API.rpc("fx_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_mode: "distance" }) : await API.rpc("fx_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_FX[r && r.raison] || (creer ? "Création impossible." : "Impossible de rejoindre ce salon."));
        if (creer) journalFx("salon_cree", {}); else if (!r.deja) journalFx("salon_rejoint", {});
        assurerProfilAmis(pseudo); ouvrirSalonFx(creer ? r.code : code, creer);
      } catch (e) { $("fx-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; b.disabled = false; b.textContent = lib; }
    });
  }

  // ---------- Un salon : entrer, suivre l'état ----------
  // Invitation acceptée, en bandeau ou dans une conversation : on entre avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonFx(code, conv) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("fx_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalFx("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    return ouvrirSalonFx(code, false, conv);
  }
  async function ouvrirSalonFx(code, vientDeCreer, conv) {
    fxDepuisAmis = true; quitterJeuPrincipal(); arreterFx();
    const D = salonFx = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, conv: conv || null, charge: false, limite: null, brouillon: "", message: "", choix: null };
    afficherEcran("semblant"); barreBac(false);
    $("ecran-semblant").innerHTML = `<span class="mode-badge semblant">Faux-semblant</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du salon…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    ticFx = setInterval(tictacFx, 200);
    await rafraichirSalonFx(); if (salonFx === D) planifierSondeFx();
  }
  function planifierSondeFx() {
    clearTimeout(sondeFx); if (!salonFx) return; const D = salonFx;
    sondeFx = setTimeout(async () => { if (ecranCourant === "semblant" && !document.hidden) await rafraichirSalonFx(); if (salonFx === D) planifierSondeFx(); }, rythmeSonde(mancheFxEnCours()));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && salonFx && ecranCourant === "semblant") rafraichirSalonFx(); });
  async function rafraichirSalonFx() {
    const D = salonFx; if (!D || D.charge) return; D.charge = true; const n = D.actions | 0; let g;
    try { g = await API.rpc("fx_etat", { p_code: D.code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (salonFx === D && !etatSalonFx) { $("ecran-semblant").innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="fx-reessayer">Réessayer</button></div></div>`; $("fx-reessayer").addEventListener("click", () => ouvrirSalonFx(D.code, D.vientDeCreer, D.conv)); }
      return;
    } finally { D.charge = false; }
    // Partie avant un geste dont la réponse est déjà là : cet état est périmé.
    if (salonFx === D && ecranCourant === "semblant" && n === (D.actions | 0)) recevoirSalonFx(g);
  }
  function recevoirSalonFx(g) {
    const el = $("ecran-semblant"), D = salonFx; if (!D) return;
    if (!g || !g.existe) {
      FXX.oublierSalon(profilDefi(), D.code); arreterFx(); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Salon introuvable</h2><p>Ce lien ou ce code ne correspond à aucun salon. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="fx-retour">Retour à Faux-semblant</button></div></div>`;
      $("fx-retour").addEventListener("click", () => ouvrirSemblant()); return;
    }
    etatSalonFx = g; if (g.membre) { FXX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom }); publierAvatarSiBesoin(g); }
    const m = g.manche, enJeu = mancheFxEnCours();
    D.limite = m && m.reste_ms != null ? performance.now() + m.reste_ms : null; D.duree = m && m.pas !== D.pas && m.reste_ms ? m.reste_ms : D.duree;
    const etape = m ? [g.partie.numero, m.numero, m.phase, m.pas].join("|") : "", neuf = etape !== D.etape, premier = D.etape === undefined;
    if (neuf) { D.etape = etape; D.pas = m && m.pas; D.choix = null; if (!premier) fermerConfirmation(); if (enJeu && $("dlg-podium").open) $("dlg-podium").close(); }
    // L'XP est comptée avant de dessiner la fin : elle est dans le podium, qui s'ouvre aussitôt.
    if (neuf && !premier && m && m.phase === "fin" && m.issue) { const l = classesFx(g), x = l.find(y => y.moi); if (x) garderXp(D, g.partie.numero, xpDirect("semblant", g.code + "-" + g.partie.numero, x.points > 0 && x.points === l[0].points, true)); }
    if (!enJeu) { const a = document.activeElement, saisie = a && a.tagName === "INPUT" && !a.readOnly && el.contains(a); if (!saisie || g.membre) rendreSalonFx(g); }
    else rendreMancheFx(g);
    if (neuf && m) annoncerFx(g, premier);
    if (typeof majRetour === "function") majRetour();
  }
  // Un geste : son bouton se bloque, le serveur répond avec le nouvel état, qui fait foi. Rend la réponse, ou null sans réseau.
  async function gesteFx(nom, params, b) {
    const D = salonFx; if (!D || D.envoi) return null; D.envoi = true; if (b) b.disabled = true; debloquerSonCh(); let r = null;
    try { r = await API.rpc(nom, Object.assign({ p_code: D.code, p_joueur: joueurDefi() }, params)); } catch (e) {}
    D.envoi = false; D.actions = (D.actions | 0) + 1; if (b && b.isConnected) b.disabled = false; if (salonFx !== D) return null;
    if (!r) { toastNav("Connexion impossible : rien n'est parti."); return null; }
    if (r.salon) recevoirSalonFx(r.salon);
    return r;
  }
  const pasFx = () => ({ p_pas: mancheFx() ? mancheFx().pas : 0 });
  const refusFx = (r) => { if (r && !r.ok && !["retard", "pas_ton_tour"].includes(r.raison)) toastNav(RAISONS_FX[r.raison] || "Action impossible."); };
  function abandonnerFx() { gesteFx("fx_abandonner", {}).then(r => { if (r && r.ok) { journalFx("abandon", {}); if (mancheFxEnCours()) quitterSalonFx(); } }); }   // mon départ a pu finir la manche : je reste voir le résultat

  // Le chrono, calé sur le temps restant donné par le serveur. À zéro, on redemande l'état sans attendre : c'est cette
  // demande qui fait avancer la partie.
  function tictacFx() {
    const D = salonFx; if (!D || ecranCourant !== "semblant") return;
    const t = $("fx-reste"); if (D.limite == null || !t) return;
    const ms = Math.max(0, D.limite - performance.now()), s = Math.ceil(ms / 1000);
    if (s !== secFx || t.textContent !== String(s)) { secFx = s; t.textContent = s; }
    const j = $("fx-jauge"), tete = $("fx-tete"); if (j) j.style.width = Math.min(100, ms / (D.duree || 1) * 100) + "%";
    if (tete) tete.classList.toggle("urgent", ms < 10000 && attenduFx());
    if (!ms && Date.now() - forceFx > 900) { forceFx = Date.now(); rafraichirSalonFx(); }
  }
  // Ce qui vient de changer : un son, une vibration, et le regard sur la bonne zone.
  function annoncerFx(g, premier) {
    const m = g.manche, moi = g.membres.find(x => x.moi) || {};
    if (premier) return;
    if (m.phase === "mots" || (m.phase === "parole" && m.tour === 1)) { cacherMotFx(); effetCh("sortie", 30); window.scrollTo(0, 0); }
    else if (attenduFx()) { effetCh(m.phase === "vote" ? "alerte" : "tour", [40, 60, 40]); window.scrollTo(0, 0); }
    else if (m.phase === "sortie") { effetCh("prise", 40); window.scrollTo(0, 0); }
    else if (m.phase === "resultat" || (m.phase === "fin" && m.issue)) {
      window.scrollTo(0, 0); const gagne = moi.joue && moi.gain > 0;
      if (moi.joue) { journalFx("manche_jouee", { joueurs: g.membres.filter(x => x.joue).length, issue: m.issue, role: moi.role, gain: moi.gain, mode: g.reglages.mode }); if (m.phase === "fin") journalFx("partie_finie", { joueurs: g.membres.length, manches: m.numero, mode: g.reglages.mode }); }
      effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60] : 0); if (gagne) confettis();
    } else if (["discussion", "indices", "parole", "devine", "vote"].includes(m.phase) && m.phase !== vuFx) window.scrollTo(0, 0);
    vuFx = m.phase; const c = $("fx-indice") || $("fx-essai"); if (c && attenduFx()) c.focus({ preventScroll: true }); else if ($("fx-titre")) $("fx-titre").focus({ preventScroll: true });
  }

  // ---------- Le salon : avant la partie, entre deux manches, à la fin ----------
  const phraseIssueFx = (m) => m.issue === "inities" ? "Les Initiés gagnent : tous les infiltrés sont démasqués !" : m.issue === "infiltres" ? "Les infiltrés gagnent : il ne reste qu'un Initié." : "Le Sans-Mot a trouvé le mot : il gagne la manche !";
  function htmlResultatFx(g) {
    const m = g.manche; if (!m || !m.issue) return "";
    const joue = g.membres.filter(x => x.joue).sort((a, b) => b.gain - a.gain || b.role - a.role || a.siege - b.siege), aSM = joue.some(x => x.role === FXX.SANSMOT), aDec = joue.some(x => x.role === FXX.DECALE);
    return `<div class="panel fx-carte" id="fx-resultat"><h2 id="fx-titre" tabindex="-1" style="outline:none">${phraseIssueFx(m)}</h2>
      <div class="fx-mots"><div><small>Mot des Initiés</small><b id="fx-mot-inities">${esc(m.mots[0])}</b></div><div><small>${aDec ? "Mot du Décalé" : "L'autre mot (pas joué)"}</small><b id="fx-mot-decales">${esc(m.mots[1])}</b></div></div>
      ${aSM && m.essai ? `<p class="small" id="fx-essai-vu">Essai du Sans-Mot : « ${esc(m.essai)} »</p>` : ""}
      <ul class="fx-liste" style="text-align:left">${joue.map(x => `<li><span class="av">${dessinFx(g, x, 40)}</span><span class="qui"><b>${nomFx(x)}</b>${htmlRoleFx(x.role)}</span><span class="fx-etat">${x.sorti_par === "abandon" ? "a abandonné" : `<span class="fx-gain">+ ${x.gain | 0}</span>`}</span></li>`).join("")}</ul></div>`;
  }
  // Le classement de la partie : les points cumulés, manche après manche.
  const classesFx = (g) => g.membres.filter(x => x.jouees).sort((a, b) => b.points - a.points || a.siege - b.siege);
  const rangFx = (l, x) => l.findIndex(y => y.points === x.points);
  function htmlClassementFx(g) {
    const l = classesFx(g); if (!l.length) return "";
    return `<div class="panel" id="fx-classement"><h2>Classement</h2><table class="classement">${l.map(x => `<tr class="${x.moi ? "moi" : ""}"><td class="rang">${medailleFx(rangFx(l, x))}</td><td>${htmlNomJoueur(g, x)}</td><td class="num">${ptsFx(x.points)}</td></tr>`).join("")}</table></div>`;
  }
  function htmlPodiumFx(g) {
    const l = classesFx(g), max = l.length ? l[0].points : 0, un = l.filter(x => x.points === max), nom = (x) => `${esc(x.pseudo)}${x.moi ? " (toi)" : ""}`;
    const phrase = !max ? "Personne n'a marqué de point." : un.length > 1 ? `Égalité : ${listeFx(un.map(x => x.moi ? "toi" : esc(x.pseudo)))}.` : `${un[0].moi ? "Tu gagnes" : esc(un[0].pseudo) + " gagne"} la partie !`;
    return `<h2 id="podium-titre">Partie terminée</h2><p class="podium-phrase" id="podium-phrase">🏆 ${phrase}</p>
      <ol class="podium" id="podium">${l.slice(0, 3).map((x, i) => { const r = rangFx(l, x) + 1; return `<li class="marche p${i + 1}${x.moi ? " moi" : ""}" data-pseudo="${esc(x.pseudo)}" data-rang="${r}"><span class="marche-av">${dessinFx(g, x, i ? 60 : 78)}</span><b class="marche-nom">${nom(x)}</b><span class="marche-pts">${ptsFx(x.points)}</span><span class="marche-bloc">${r}<sup>${r === 1 ? "er" : "e"}</sup></span></li>`; }).join("")}</ol><div class="podium-socle" aria-hidden="true"></div>
      ${l.length > 3 ? `<ol class="podium-suite" id="podium-suite" start="4">${l.slice(3).map(x => `<li class="${x.moi ? "moi" : ""}"><span class="rang">${rangFx(l, x) + 1}</span><span class="av">${dessinFx(g, x, 36)}</span><span class="nom">${nom(x)}</span><span class="pts">${ptsFx(x.points)}</span></li>`).join("")}</ol>` : ""}
      ${xpGardee(salonFx, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("semblant") : ""}<button class="btn btn-large" id="podium-fermer">Voir la dernière manche</button></div>`;
  }
  function ouvrirPodiumFx(g) {
    const d = $("dlg-podium"); $("podium-corps").innerHTML = htmlPodiumFx(g); $("podium-fermer").addEventListener("click", () => d.close()); majRv("semblant"); if (!d.open) { d.showModal(); d.scrollTop = 0; }
  }
  function htmlReglagesFx(g) {
    const r = g.reglages, n = Math.max(FXX.MIN, g.membres.length), rep = r.repartition, choix = (id, l, courant) => `<div class="bac-themes" id="${id}">${l.map(([v, lib]) => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant}">${lib}</button>`).join("")}</div>`;
    const lib = { distance: "À distance", table: "Autour de la table" }, desc = { distance: "Les indices et la discussion s'écrivent ici, avec un chrono.", table: "Tout se dit à voix haute, sans chrono : l'appli donne les mots et compte les votes." };
    if (!g.hote) return `<div class="panel" id="fx-reglages"><h2>Réglages</h2><p style="margin:0">${lib[r.mode]} · ${pluriel(r.manches, "manche")} · mots : ${FXX.NIVEAUX[r.niveau].nom.toLowerCase()} · ${repFx(rep)}</p><p class="small" style="margin:6px 0 0">${desc[r.mode]} Seul l'hôte change les réglages.</p></div>`;
    const pas = (role, i) => { const d = rep[1], s = rep[2], moins = i === 1 ? [d - 1, s] : [d, s - 1], plus = i === 1 ? [d + 1, s] : [d, s + 1];
      return `<div class="fx-regle"><span>${role}</span><span class="fx-pas"><button type="button" data-rep="${moins}" aria-label="Un ${FXX.ROLES[i].nom} de moins" ${FXX.possible(n, moins[0], moins[1]) ? "" : "disabled"}>−</button><b id="fx-nb-${i}">${rep[i]}</b><button type="button" data-rep="${plus}" aria-label="Un ${FXX.ROLES[i].nom} de plus" ${FXX.possible(n, plus[0], plus[1]) ? "" : "disabled"}>+</button></span></div>`; };
    return `<div class="panel" id="fx-reglages"><h2>Réglages</h2>
      <p class="small" style="margin:0">Comment jouez-vous ?</p>${choix("fx-mode", [["distance", lib.distance], ["table", lib.table]], r.mode)}<p class="small" style="margin:2px 0 0">${desc[r.mode]}</p>
      <p class="small" style="margin:12px 0 0">Nombre de manches</p>${choix("fx-manches", FXX.MANCHES.map(x => [x, String(x)]), r.manches)}
      <p class="small" style="margin:12px 0 0">Mots</p>${choix("fx-niveau", FXX.NIVEAUX.map(x => [x.id, x.nom]), r.niveau)}
      <p class="small" style="margin:12px 0 0">Rôles à ${n} joueurs : <strong id="fx-repartition">${repFx(rep)}</strong></p>${pas("Décalés", 1)}${pas("Sans-Mot", 2)}
      <p class="small" style="margin:8px 0 0">${r.choisie ? `<button type="button" class="lien-discret" id="fx-conseil">Reprendre la répartition conseillée</button>` : "Répartition conseillée : elle suit le nombre de joueurs."}</p></div>`;
  }
  function rendreSalonFx(g) {
    const el = $("ecran-semblant"), m = g.manche, D = salonFx, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); }, nb = g.membres.length, hote = g.membres.find(x => x.hote) || g.membres[0], moi = g.membres.find(x => x.moi) || {};
    const phase = !g.membre ? "dehors" : !m || m.phase === "attente" ? "attente" : m.phase;
    const sig = JSON.stringify([phase, D.etape, g.membres.map(x => [x.pseudo, x.en_ligne, x.pret, x.points, x.meneur, x.hote, x.avatar]), g.reglages, g.ouvert, g.hote]);
    if (sig !== vueFx) {
      vueFx = sig; barreBac(false);
      const badge = `${mentionVisiteurFx()}<span class="mode-badge semblant">Faux-semblant${g.hote ? " · tu es l'hôte" : ""}</span>`;
      const retour = `<div class="actions" style="margin-top:16px"><button class="lien-discret" id="fx-retour">${D.conv ? "Retour à la conversation" : "Retour à Faux-semblant"}</button></div>`;
      if (!g.membre) return rendreInviteFx(g, hote, badge, retour);
      const signaler = nb > 1 ? `<div class="actions" style="margin-top:6px"><button type="button" class="lien-discret" id="fx-signaler">Signaler ou bloquer un joueur</button></div>` : "";
      const cases = String(g.code).split("").map(c => `<span class="${/[0-9]/.test(c) ? "chiffre" : ""}">${esc(c)}</span>`).join(""), place = g.ouvert && nb < g.max_membres;
      const codeSalon = `<div class="bac-codebox${phase === "attente" && place ? "" : " petit"}" id="fx-codebox"><p class="etiq">Code${phase === "attente" && place ? " du salon" : ""}</p><p class="bac-code" id="fx-code" aria-label="Code du salon : ${esc(String(g.code).split("").join(" "))}">${cases}</p>${phase === "attente" && place ? `<p class="aide">Donne ce code à tes amis : ils le tapent dans l'onglet Amis, « Rejoindre une partie ».${/[0-9]/.test(g.code) ? " Cases bleues : des chiffres." : ""}</p><button class="btn" id="fx-copier-code">Copier le code</button>` : ""}</div>`;
      const invite = place ? `<details ${phase === "attente" && nb < FXX.MIN && !D.conv ? "open" : ""} style="margin-top:10px"><summary class="small pli">Inviter des amis (encore ${pluriel(g.max_membres - nb, "place")})</summary>
          <div class="linkbox" style="margin-top:4px"><input readonly value="${lienFx(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="fx-partager">Partager l'invitation</button></div><p class="small lien-partage hidden" id="fx-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : "";
      const joueurs = `<div class="panel"><h2>Joueurs <span id="fx-compteur">(${nb}/${g.max_membres})</span></h2>${htmlJoueurs(g.membres, phase === "attente")}${invite}</div>`;
      const ferme = g.ouvert ? "" : `<div class="panel"><p style="margin:0">Ce salon est fermé.</p></div>`;
      let corps;
      if (phase === "attente") {
        const attendus = g.membres.filter(x => !x.moi && x.en_ligne && !x.pret).map(x => `<strong>${esc(x.pseudo)}</strong>`), enLigne = g.membres.filter(x => x.en_ligne || x.moi).length;
        const lancer = !g.ouvert ? "" : `<div class="panel" id="fx-lancement"><h2>La partie</h2>${enLigne < FXX.MIN ? `<button class="btn primary btn-large" disabled>Je suis prêt</button><p class="small" id="fx-attente" style="margin:8px 0 0">Il faut au moins ${FXX.MIN} joueurs dans le salon : ${enLigne > 1 ? "encore un ami" : "invite deux amis"}.</p>`
          : moi.pret ? `<p style="margin:0" id="fx-attente" role="status"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>Tu es prêt.</strong> ${attendus.length ? `En attente de ${listeFx(attendus)}.` : "La partie démarre…"}</p><div class="actions" style="margin-top:10px"><button class="btn" id="fx-pas-pret">Annuler</button></div>`
          : `<button class="btn primary btn-large" id="fx-pret">Je suis prêt</button><p class="small" id="fx-attente" style="margin:8px 0 0">La partie démarre quand tous les joueurs connectés sont prêts.</p>`}</div>`;
        const zone = zoneAmisSalon("fx-amis", "semblant", g);
        corps = `<h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>${codeSalon}${htmlAPrevenir(g.code)}${ferme}${joueurs}${nb < FXX.MIN ? zone : ""}${lancer}${htmlReglagesFx(g)}${nb < FXX.MIN ? "" : zone}<div style="margin-top:16px">${boutonRegles("semblant")}</div>`;
      } else if (phase === "resultat") {
        corps = `<h2 class="titre-ecran" style="margin-top:4px">Manche ${m.numero} sur ${m.nb}</h2>${htmlResultatFx(g)}
          <div class="panel" id="fx-suivante"><p style="margin:0" role="status">${m.reste_ms != null ? `Manche suivante dans <strong><span id="fx-reste">${Math.ceil(m.reste_ms / 1000)}</span> s</strong>.` : g.meneur ? "Quand tout le monde a vu le résultat, lance la suite." : `${esc((g.membres.find(x => x.meneur) || hote).pseudo)} lance la manche suivante.`}</p>
            ${g.meneur ? `<div class="actions-fin" style="margin-top:10px"><button class="btn primary btn-large" id="fx-suite">Manche suivante</button></div>` : ""}</div>${htmlClassementFx(g)}${joueurs}`;
      } else {
        const complete = !!m.issue;
        corps = `<h2 class="titre-ecran" style="margin-top:4px">Partie terminée</h2>
          <div class="panel" id="fx-fin"><p style="margin:0;font-weight:800">${complete ? "" : "La partie s'est arrêtée : il n'y avait plus assez de joueurs. "}${classesFx(g).length ? htmlPodiumFx(g).match(/🏆 [^<]*/)[0] : ""}</p>
            <p class="small" style="margin:6px 0 0">Victoires dans ce salon : ${g.membres.map(x => `${x.moi ? "toi" : esc(x.pseudo)} ${x.victoires | 0}`).join(" · ")}</p>
            ${xpGardee(D, g.partie.numero)}<div class="actions-fin">${g.ouvert ? zoneRv("semblant", moi.jouees ? "Rejouer" : "Nouvelle partie") : ""}${classesFx(g).length ? `<button class="btn btn-large" id="fx-voir-podium">Voir le podium</button>` : ""}${boutonAutresJeux()}</div></div>${ferme}
          ${htmlResultatFx(g)}${htmlClassementFx(g)}${joueurs}${g.ouvert ? htmlReglagesFx(g) : ""}`;
      }
      el.innerHTML = badge + corps + signaler + retour;
      on("fx-retour", quitterSalonFx); on("fx-signaler", choisirJoueurFx); on("fx-voir-podium", () => ouvrirPodiumFx(etatSalonFx));
      on("fx-pret", () => gesteFx("fx_pret", { p_pret: true }, $("fx-pret")).then(refusFx)); on("fx-pas-pret", () => gesteFx("fx_pret", { p_pret: false }, $("fx-pas-pret")).then(refusFx));
      on("fx-suite", () => gesteFx("fx_suite", pasFx(), $("fx-suite")).then(refusFx));
      on("fx-copier-code", async () => { let ok = false; try { await navigator.clipboard.writeText(g.code); ok = true; } catch (e) {} toastNav(ok ? `Code ${g.code} copié.` : `Le code est ${g.code}.`); });
      const partager = async () => {
        const texte = `🎭 FAUX-SEMBLANT — ${moi.pseudo || hote.pseudo} t'invite : tout le monde a le même mot, sauf un. Démasque-le ! (3 à 10 joueurs)\nCode : ${g.code}\n${lienFx(g.code)}`;
        try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); } catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
        const c = $("fx-copie-ok"); if (c) c.classList.remove("hidden");
      };
      on("fx-partager", partager); brancherAPrevenir(partager); if ($("fx-amis")) monterZoneAmis("fx-amis"); brancherCopie(el); brancherNav(el); brancherReglagesFx(el);
    }
    if (phase === "fin") {
      majRv("semblant");
      const cle = g.code + "|" + g.partie.numero;   // le podium s'ouvre tout seul une fois, quand la partie finit sous mes yeux
      if (podiumFx === null) podiumFx = D.vue ? "" : cle; if (podiumFx !== cle && m.issue && classesFx(g).length && !document.querySelector("dialog[open]")) { podiumFx = cle; ouvrirPodiumFx(g); }
    } else D.vue = true;
  }
  function brancherReglagesFx(el) {
    const regler = async (r, cible) => { const x = await gesteFx("fx_reglages", { p_reglages: r }); refusFx(x); const f = cible && el.querySelector(cible); if (f) f.focus({ preventScroll: true }); };
    [["fx-mode", "mode", String], ["fx-manches", "manches", Number], ["fx-niveau", "niveau", Number]].forEach(([id, cle, lire]) => el.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener("click", () => regler({ [cle]: lire(b.dataset.v) }, `#${id} [data-v="${b.dataset.v}"]`))));
    el.querySelectorAll("#fx-reglages [data-rep]").forEach(b => b.addEventListener("click", () => { const [d, s] = b.dataset.rep.split(",").map(Number); regler({ decales: d, sansmots: s }); }));
    const c = $("fx-conseil"); if (c) c.addEventListener("click", () => regler({ decales: null, sansmots: null }));
  }
  // Arrivé par un lien : voir qui joue, choisir son pseudo, entrer.
  function rendreInviteFx(g, hote, badge, retour) {
    const el = $("ecran-semblant"), raison = !g.ouvert ? "ferme" : g.membres.length >= g.max_membres ? "complet" : null;
    el.innerHTML = `${badge}<h2 class="titre-ecran" style="margin-top:4px">${esc(hote.pseudo)} t'invite à jouer</h2><p class="sous-ecran">Tout le monde a le même mot, sauf un : à vous de le démasquer.</p>
      <div class="panel"><h2>Joueurs (${g.membres.length}/${g.max_membres})</h2>${htmlJoueurs(g.membres)}</div>
      ${raison ? `<div class="panel"><p style="margin:0">${RAISONS_FX[raison]}</p></div>` : `<div class="panel"><h2>Rejoindre le salon</h2><form id="fx-form-rejoindre">${champPseudoFx()}<div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Jouer</button></div><p class="fx-err" id="fx-err" role="alert"></p></form></div>`}<div style="margin-top:16px">${boutonRegles("semblant")}</div>${retour}`;
    $("fx-retour").addEventListener("click", quitterSalonFx);
    const f = $("fx-form-rejoindre"); if (f) f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); const pseudo = pseudoPropre($("fx-champ-pseudo").value); if (!pseudo) return; store.set("quotidien_pseudo", pseudo); const b = f.querySelector("button"); b.disabled = true;
      try { const r = await API.rpc("fx_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (!r || !r.ok) { $("fx-err").textContent = RAISONS_FX[r && r.raison] || "Impossible de rejoindre."; b.disabled = false; return; }
        journalFx("salon_rejoint", {}); assurerProfilAmis(pseudo); vueFx = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonFx();
      } catch (e) { $("fx-err").textContent = "Connexion impossible."; b.disabled = false; }
    });
  }

  // ---------- Une manche ----------
  const TITRES_FX = { mots: "Regarde ton mot", indices: "Les indices", discussion: "La discussion", vote: "Le vote", devine: "L'essai du Sans-Mot", sortie: "Le verdict", parole: "À voix haute" };
  function majZoneFx(id, html) { const z = $(id); if (!z || z.dataset.sig === html) return false; z.dataset.sig = html; z.innerHTML = html; return true; }
  function rendreMancheFx(g) {
    const el = $("ecran-semblant"), m = g.manche, D = salonFx, moi = g.membres.find(x => x.moi), vivant = m.je_joue && moi.sorti == null, cadre = "manche|" + g.partie.numero + "|" + m.numero;
    if (vueFx !== cadre) {
      vueFx = cadre; D.vue = true; barreBac(true); D.motVu = false;
      el.innerHTML = `<div class="ch-entete"><span class="mode-badge semblant" id="fx-badge">Manche ${m.numero} sur ${m.nb}</span><span class="ch-entete-actions"><button type="button" class="btn-rouge" id="fx-quitter">Quitter</button></span></div>
        <div class="bac-tete fx-tete" id="fx-tete"><div class="fx-phase"><h2 id="fx-titre" tabindex="-1"></h2><small id="fx-tour"></small></div><div class="bac-chrono hidden" id="fx-chrono"><span class="t"><span id="fx-reste"></span><small> s</small></span><div class="bac-barre"><i id="fx-jauge"></i></div></div></div>
        <div id="fx-mot-zone"></div><p class="fx-info" id="fx-info" role="status"></p><div id="fx-scene"></div><div id="fx-tchat-zone"></div><div id="fx-joueurs"></div>
        <div class="actions" style="margin-top:12px"><button type="button" class="lien-discret" id="fx-signaler">Signaler ou bloquer un joueur</button></div>`;
      $("fx-quitter").addEventListener("click", () => demanderQuitter()); $("fx-signaler").addEventListener("click", choisirJoueurFx);
    }
    $("fx-titre").textContent = m.phase === "vote" && m.scrutin > 1 ? "Second vote" : TITRES_FX[m.phase];
    $("fx-tour").textContent = m.tour ? `Tour ${m.tour} · ${repFx(m.repartition)}` : repFx(m.repartition);
    $("fx-chrono").classList.toggle("hidden", m.reste_ms == null); if (m.reste_ms == null) $("fx-tete").classList.remove("urgent");
    rendreMotFx(m); rendreInfoFx(g, m, moi, vivant); rendreSceneFx(g, m, moi, vivant); rendreTchatFx(g, m, vivant); rendreJoueursFx(g, m); tictacFx();
  }
  // Mon mot : caché, un toucher le montre quelques secondes. Le Sans-Mot voit la même carte : rien ne le trahit de loin.
  function rendreMotFx(m) {
    const D = salonFx, vu = !!D.motVu, z = $("fx-mot-zone");
    if (!m.je_joue) return void majZoneFx("fx-mot-zone", `<p class="fx-info" style="margin-top:0">Tu regardes cette manche. Tu joues à la prochaine.</p>`);
    const texte = m.sans_mot ? "Tu es le Sans-Mot" : esc(m.mot);
    if (majZoneFx("fx-mot-zone", `<button type="button" class="fx-mot${vu ? " vu" : ""}${m.phase === "mots" || (m.phase === "parole" && m.tour === 1) ? " grand" : ""}" id="fx-mot" aria-pressed="${vu}"><span class="ico" aria-hidden="true">${vu ? "🙈" : "👁️"}</span><span class="txt"><small>${vu ? "Touche pour cacher" : "Ton mot est caché"}</small><b id="fx-mot-texte">${vu ? texte : "Touche pour voir"}</b>${vu && m.sans_mot ? `<small>Fais semblant de connaître le mot.</small>` : ""}</span></button>`)) {
      const b = $("fx-mot"); b.addEventListener("click", () => { D.motVu = !D.motVu; clearTimeout(minuterieMotFx); if (D.motVu) minuterieMotFx = setTimeout(cacherMotFx, 8000); if (etatSalonFx && etatSalonFx.manche) rendreMotFx(etatSalonFx.manche); $("fx-mot").focus({ preventScroll: true }); });
    }
  }
  function cacherMotFx() { clearTimeout(minuterieMotFx); if (!salonFx || !salonFx.motVu) return; salonFx.motVu = false; if (mancheFxEnCours() && $("fx-mot-zone")) rendreMotFx(mancheFx()); }
  // Une phrase sur ce qui vient de se passer ou ce qu'on attend.
  function rendreInfoFx(g, m, moi, vivant) {
    const d = m.dernier, qui = (k) => nomFx(parSiegeFx(g, k)); let t = "";
    if (!vivant && m.je_joue && !(m.phase === "devine" && m.devineur === moi.siege) && m.phase !== "sortie") t = "Tu es sorti : tu regardes la suite, sans pouvoir écrire ni voter.";
    else if (m.phase === "mots") t = "Lis ton mot sans le montrer : les indices commencent dans un instant.";
    else if (m.phase === "vote" && m.scrutin > 1 && d && d.quoi === "egalite") t = d.votes.length ? `Égalité entre ${listeFx(d.ex.map(qui))} : on revote entre eux.` : "Personne n'a voté : on revote.";
    else if (["indices", "parole"].includes(m.phase) && d) t = d.quoi === "personne" ? "Encore une égalité : personne n'est sorti. Au prochain blocage, le sort décidera." : d.quoi === "abandon" ? `${qui(d.siege)} a quitté la manche. C'était un ${FXX.ROLES[d.role].nom}.` : "";
    else if (d && d.quoi === "abandon" && ["discussion", "vote"].includes(m.phase)) t = `${qui(d.siege)} a quitté la manche. C'était un ${FXX.ROLES[d.role].nom}.`;
    majZoneFx("fx-info", t);
  }
  function rendreSceneFx(g, m, moi, vivant) {
    const D = salonFx, qui = (k) => { const x = parSiegeFx(g, k); return x ? esc(x.pseudo) : "?"; }, meneur = g.membres.find(x => x.meneur) || moi, vivants = g.membres.filter(x => x.joue && x.sorti == null);
    const boutonMeneur = (lib, aide) => g.meneur ? `<div class="actions-fin" style="margin-top:10px"><button class="btn primary btn-large" id="fx-suite">${lib}</button></div>${aide ? `<p class="small" style="margin:8px 0 0">${aide}</p>` : ""}` : `<p class="small" style="margin:8px 0 0">${esc(meneur.pseudo)} fait avancer la partie.</p>`;
    let h = "";
    if (m.phase === "indices") h = m.courant === moi.siege
      ? `<div class="panel"><h2>À toi : donne ton indice</h2><p class="small" style="margin:0">Un mot ou une courte expression. Pas ton mot, ni un indice déjà donné.</p><form class="fx-form" id="fx-form-indice"><input class="champ" id="fx-indice" maxlength="${FXX.MAX_INDICE}" autocomplete="off" autocorrect="off" enterkeyhint="send" placeholder="Ton indice…" aria-label="Ton indice"><button class="btn primary" type="submit">Donner</button></form><p class="fx-err" id="fx-err" role="alert"></p></div>`
      : `<div class="panel"><p style="margin:0" id="fx-attend"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>${qui(m.courant)}</strong> cherche son indice…</p></div>`;
    else if (m.phase === "parole") h = `<div class="panel"><h2>${m.ordre[0] === moi.siege ? "Tu commences" : `${qui(m.ordre[0])} commence`}</h2><p style="margin:0">Dans l'ordre ci-dessous, chacun dit <strong>un indice à voix haute</strong>. Ensuite, discutez, puis votez dans l'appli.</p>${boutonMeneur("Passer au vote", "Quand tout le monde a parlé et que vous êtes prêts.")}</div>`;
    else if (m.phase === "vote") {
      const cibles = vivants.filter(x => !x.moi && (!m.candidats || m.candidats.includes(x.siege))), vote = m.mon_vote, choix = D.choix == null ? vote : D.choix, n = vivants.filter(x => x.a_vote).length;
      h = `<div class="panel"><h2>${!vivant ? "Les joueurs votent" : vote != null ? "Ton vote est enregistré" : "Qui fait semblant ?"}</h2>
        <p class="small" style="margin:0" id="fx-compte-votes">${!vivant ? "" : vote != null ? "Tu peux encore en changer. " : "Vote secret : tout se révèle d'un coup. "}${n} sur ${vivants.length} ${n > 1 ? "ont" : "a"} voté.</p>
        ${vivant ? (cibles.length ? `<div class="fx-choix" id="fx-choix" role="group" aria-label="Pour qui voter">${cibles.map(x => `<button type="button" data-siege="${x.siege}" aria-pressed="${choix === x.siege}"><span class="av">${dessinFx(g, x, 40)}</span><span class="qui"><b>${esc(x.pseudo)}</b>${htmlIndicesFx(m, x)}</span><span class="coche" aria-hidden="true">${choix === x.siege ? "✓" : ""}</span></button>`).join("")}</div>
          <button class="btn primary btn-large fx-valider" id="fx-voter" ${choix == null || choix === vote ? "disabled" : ""}>${choix == null ? "Choisis un joueur" : choix === vote ? `Tu as voté contre ${qui(vote)}` : `Voter contre ${qui(choix)}`}</button>` : `<p>Tu es à égalité avec les autres : attends leur vote.</p>`) : ""}
        ${m.reste_ms == null && g.meneur && n > 0 && n < vivants.length ? `<div class="actions" style="margin-top:10px"><button type="button" class="lien-discret" id="fx-suite">Clore le vote sans attendre</button></div>` : ""}</div>`;
    } else if (m.phase === "devine") h = m.devineur === moi.siege
      ? `<div class="panel"><h2>Ta dernière chance</h2><p style="margin:0">Tu es démasqué. Trouve <strong>le mot des Initiés</strong> et tu gagnes la manche : un seul essai.</p><form class="fx-form" id="fx-form-essai"><input class="champ" id="fx-essai" maxlength="40" autocomplete="off" autocorrect="off" enterkeyhint="send" placeholder="Le mot…" aria-label="Le mot des Initiés"><button class="btn primary" type="submit">Valider</button></form><p class="fx-err" id="fx-err" role="alert"></p></div>`
      : `<div class="panel fx-carte">${htmlSortiFx(g, m)}<p style="margin:8px 0 0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> Un seul essai pour trouver le mot des Initiés…</p>${htmlVotesFx(g, m)}${m.reste_ms == null && g.meneur && !(parSiegeFx(g, m.devineur) || {}).en_ligne ? `<div class="actions" style="margin-top:10px"><button type="button" class="btn" id="fx-suite">Continuer sans attendre</button></div>` : ""}</div>`;
    else if (m.phase === "sortie") h = `<div class="panel fx-carte">${htmlSortiFx(g, m)}<p style="margin:8px 0 0">La manche continue.</p>${htmlVotesFx(g, m)}${m.reste_ms == null ? boutonMeneur("Tour suivant") : ""}</div>`;
    if (!majZoneFx("fx-scene", h)) return;
    const err = (t) => { const e = $("fx-err"); if (e) e.textContent = t; }, bloquer = (id) => document.querySelector(`#${id} button`);
    const s = $("fx-suite"); if (s) s.addEventListener("click", () => gesteFx("fx_suite", pasFx(), s).then(refusFx));
    const fi = $("fx-form-indice"); if (fi) {
      const c = $("fx-indice"); c.value = D.brouillon; c.addEventListener("input", () => { D.brouillon = c.value; err(""); });
      fi.addEventListener("submit", async (ev) => { ev.preventDefault(); const t = c.value.replace(/\s+/g, " ").trim(), M = mancheFx(), non = FXX.refus(t, M.mot, M.indices.map(x => x.texte).filter(Boolean));
        if (non) { err(RAISONS_FX[non]); c.focus(); return; }
        const r = await gesteFx("fx_indice", Object.assign(pasFx(), { p_texte: t }), bloquer("fx-form-indice")); if (r && r.ok) D.brouillon = ""; else if (r) { if (r.raison !== "retard") err(RAISONS_FX[r.raison] || "Indice refusé."); } });
    }
    const fe = $("fx-form-essai"); if (fe) fe.addEventListener("submit", async (ev) => { ev.preventDefault(); const t = $("fx-essai").value.trim(); if (!t) return err("Écris le mot que tu devines.");
      const r = await gesteFx("fx_deviner", Object.assign(pasFx(), { p_texte: t }), bloquer("fx-form-essai")); if (r && !r.ok) err(r.raison === "vide" ? "Écris le mot que tu devines." : RAISONS_FX[r.raison] || ""); });
    const ch = $("fx-choix"); if (ch) ch.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { D.choix = Number(b.dataset.siege); const g2 = etatSalonFx; debloquerSonCh(); effetCh("pas"); rendreMancheFx(g2); const x = document.querySelector(`#fx-choix [data-siege="${D.choix}"]`); if (x) x.focus({ preventScroll: true }); }));
    const v = $("fx-voter"); if (v) v.addEventListener("click", async () => { const r = await gesteFx("fx_voter", Object.assign(pasFx(), { p_cible: D.choix }), v); refusFx(r); });
  }
  const htmlIndicesFx = (m, x) => { const l = m.indices.filter(i => i.siege === x.siege); return l.length ? `<span class="fx-indices">${l.map(i => i.texte ? `<span>${esc(i.texte)}</span>` : `<span class="non">pas d'indice</span>`).join("")}</span>` : ""; };
  // Le joueur qui vient de sortir, avec son rôle (jamais son mot).
  function htmlSortiFx(g, m) {
    const d = m.dernier || {}, x = parSiegeFx(g, d.siege) || parSiegeFx(g, m.devineur); if (!x || x.sorti == null) return "";
    return `<span class="av">${dessinFx(g, x, 72)}</span><h2>${x.moi ? "Tu sors" : esc(x.pseudo) + " sort"} du jeu</h2><p style="margin:0">${x.moi ? "Tu étais" : "C'était"} un ${htmlRoleFx(x.role)}</p>${d.sort ? `<p class="small" style="margin:6px 0 0">Deux tours sans départager : le sort a décidé.</p>` : ""}`;
  }
  // Qui a voté contre qui, regroupé par joueur désigné, du plus au moins désigné.
  function htmlVotesFx(g, m) {
    const v = (m.dernier && m.dernier.votes) || []; if (!v.length) return "";
    const n = {}; v.forEach(x => { (n[x.pour] = n[x.pour] || []).push(nomFx(parSiegeFx(g, x.de))); });
    return `<ul class="fx-votes" id="fx-votes" style="text-align:left">${Object.keys(n).sort((a, b) => n[b].length - n[a].length).map(k => `<li><strong>${n[k].length} voix contre ${nomFx(parSiegeFx(g, Number(k))).replace(/^Toi$/, "toi")}</strong> : ${n[k].join(", ")}</li>`).join("")}</ul>`;
  }
  // Les joueurs, dans l'ordre de parole du tour, avec tous leurs indices ; les sortis en dernier, avec leur rôle.
  function rendreJoueursFx(g, m) {
    if (m.phase === "vote" && enJeuFx()) return void majZoneFx("fx-joueurs", "");   // le vote montre déjà les joueurs et leurs indices
    const place = (x) => { const k = (m.ordre || []).indexOf(x.siege); return x.sorti != null ? 100 + x.siege : k < 0 ? 50 + x.siege : k; };
    const l = g.membres.filter(x => x.joue).sort((a, b) => place(a) - place(b)), spect = g.membres.filter(x => !x.joue && x.en_ligne);
    const etat = (x) => x.sorti != null ? `<span class="role r${x.role}">${FXX.ROLES[x.role].nom}</span>` : m.phase === "indices" && m.courant === x.siege ? "à son tour" : m.phase === "vote" ? (x.a_vote ? "a voté ✓" : "réfléchit") : m.phase === "discussion" && x.pret ? "prêt ✓" : !x.en_ligne && !x.moi ? "absent" : "";
    majZoneFx("fx-joueurs", `<div class="panel"><h2>${m.indices.length ? "Les indices" : "Les joueurs"}</h2><ul class="fx-liste" id="fx-liste">${l.map(x => `<li class="${x.sorti != null ? "sorti" : m.phase === "indices" && m.courant === x.siege ? "parle" : ""}" data-pseudo="${esc(x.pseudo)}"><span class="av">${dessinFx(g, x, 40)}</span><span class="qui"><b>${esc(x.pseudo)}${x.moi ? " (toi)" : ""}</b>${htmlIndicesFx(m, x)}</span><span class="fx-etat">${etat(x)}</span></li>`).join("")}</ul>${spect.length ? `<p class="small" style="margin:8px 0 0">${listeFx(spect.map(x => x.moi ? "Tu" : esc(x.pseudo)))} ${spect.length > 1 ? "regardent" : spect[0].moi ? "regardes" : "regarde"} et ${spect.length > 1 ? "joueront" : spect[0].moi ? "joueras" : "jouera"} la manche suivante.</p>` : ""}</div>`);
  }

  // ---------- La discussion de la manche ----------
  // Ouverte pendant la discussion et le vote, à distance ; à lire seulement pour un joueur sorti ou un spectateur.
  function rendreTchatFx(g, m, vivant) {
    const D = salonFx, ouvert = m.phase === "discussion" || (m.phase === "vote" && g.reglages.mode === "distance"), moi = g.membres.find(x => x.moi);
    const vivants = g.membres.filter(x => x.joue && x.sorti == null), prets = vivants.filter(x => x.pret).length;
    if (!ouvert) return void majZoneFx("fx-tchat-zone", "");
    if (majZoneFx("fx-tchat-zone", `<div class="panel ch-tchat fx-tchat"><h2>Discussion</h2><div class="ch-tchat-liste" id="fx-messages" role="log" aria-live="polite" aria-label="Discussion de la manche" tabindex="0"></div>
        ${vivant ? `<form class="ch-tchat-form" id="fx-form-message"><input class="champ" id="fx-message" maxlength="${FXX.MAX_MESSAGE}" autocomplete="off" enterkeyhint="send" placeholder="Qui soupçonnes-tu ?" aria-label="Ton message aux joueurs"><button class="btn primary" type="submit">Envoyer</button></form><p class="small ch-tchat-note" id="fx-note" role="status">${NOTE_TCHAT}</p>` : ""}
        ${m.phase === "discussion" && vivant ? `<div class="actions-fin" id="fx-zone-pret" style="margin-top:10px"></div>` : ""}</div>`)) {
      const f = $("fx-form-message"), c = $("fx-message"), note = (t) => { const n = $("fx-note"); if (n) { n.textContent = t || NOTE_TCHAT; n.classList.toggle("err", !!t); } };
      if (f) { c.value = D.message; c.addEventListener("input", () => { D.message = c.value; });
        f.addEventListener("submit", async (ev) => { ev.preventDefault(); const t = c.value.replace(/\s+/g, " ").trim(); if (!t) return;
          const r = await gesteFx("fx_dire", { p_texte: t }, f.querySelector("button")); if (!r) return; if (r.ok) { D.message = ""; const x = $("fx-message"); if (x) { x.value = ""; x.focus({ preventScroll: true }); } note(""); } else if (r.raison !== "retard") note(RAISONS_FX[r.raison] || "Message non envoyé."); }); }
      D.messages = null;
    }
    const l = $("fx-messages"), sig = m.messages.map(x => x.id).join();
    if (l && D.messages !== sig) { const colle = D.messages === null || l.scrollHeight - l.scrollTop - l.clientHeight < 30, dernier = m.messages[m.messages.length - 1]; if (D.messages && dernier && !dernier.moi) effetCh("reaction"); D.messages = sig;
      l.innerHTML = m.messages.length ? m.messages.map(x => `<p class="${x.moi ? "moi" : ""}"><b>${esc(x.pseudo)}${x.moi ? " (toi)" : ""}</b> ${esc(x.texte)}</p>`).join("") : `<p class="vide">Aucun message pour l'instant.</p>`; if (colle || (dernier && dernier.moi)) l.scrollTop = l.scrollHeight; }
    if (majZoneFx("fx-zone-pret", moi.pret ? `<p class="small" style="margin:0" role="status">Tu es prêt à voter (${prets} sur ${vivants.length}). Le vote s'ouvre quand tout le monde l'est, ou à la fin du chrono.</p>` : `<button type="button" class="btn btn-large" id="fx-pret-vote">Prêt à voter${prets ? ` (${prets} sur ${vivants.length})` : ""}</button>`)) {
      const b = $("fx-pret-vote"); if (b) b.addEventListener("click", () => gesteFx("fx_suite", pasFx(), b).then(refusFx)); }
  }
  // Signaler ou bloquer : les joueurs du salon, et les auteurs de messages.
  function choisirJoueurFx() {
    const g = etatSalonFx; if (!g || !g.membre) return;
    const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "semblant" } }));
    if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur dans ce salon.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
