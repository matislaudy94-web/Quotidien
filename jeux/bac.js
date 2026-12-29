// Petit bac : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  let decalageBac = 0, bacOuvertTrace = false, detailBacOuvert = true, dernierForcageBac = 0, rouletteBac = null, ticSuiteBac = null, lancementBac = false, obsBac = null;
  const themesBacOuverts = new Set();   // thèmes dépliés dans le choix des colonnes : gardés d'un affichage à l'autre
  function quitterMancheBac() {
    if (saisieBac && !saisieBac.final && ["jeu", "collecte"].includes(etatSalon.manche.phase)) envoyerCopieBac(false);
    salonOuvert.quittee = reperePartieBac(etatSalon); vueSalon = signatureSalon(etatSalon); rendreSalon(etatSalon); window.scrollTo(0, 0);
  }
  const lienSalon = (code) => location.origin + location.pathname + "?bac=" + code;
  // Les thèmes rangés par famille (« Écrans », « À table »…), pour ne pas afficher 40 pastilles en vrac.
  const famillesBac = () => (BAC.BANQUE.familles || []).map(f => ({ nom: f.nom, themes: BAC.BANQUE.themes.filter(t => t.famille === f.id) })).filter(f => f.themes.length);
  function arreterBac() { if (obsBac) { obsBac.disconnect(); obsBac = null; } clearTimeout(sondeBac); sondeBac = null; clearInterval(ticBac); ticBac = null; clearInterval(ticSuiteBac); ticSuiteBac = null; arreterRouletteBac(); if (soloBac && soloBac.depart) { clearTimeout(soloBac.depart); soloBac.depart = null; } }

  function ouvrirBac(depuisAmis) {
    if (typeof depuisAmis === "boolean") bacDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterBac(); salonOuvert = null; soloBac = null;
    if (!bacOuvertTrace) { bacOuvertTrace = true; journalBac("ouverture", {}); }
    afficherEcran("bac"); rendreBacAccueil();
  }

  function rendreBacAccueil() {
    const eb = BAC.lire(profilDefi()), el = $("ecran-bac"), B = BAC.BANQUE;
    barreBac(false);
    el.innerHTML = `${mentionVisiteur(true)}
      <span class="mode-badge bac">Petit bac</span><h2 class="titre-ecran" style="margin-top:4px">Une lettre, vos colonnes, à vos téléphones</h2>${boutonRegles("bac")}
      <div class="panel" style="margin-top:8px"><div class="actions-fin"><button class="btn primary btn-large" id="bac-creer">Créer un salon</button>
        <div class="rang"><button class="btn" id="bac-rejoindre">J'ai un code</button><button class="btn" id="bac-solo">S'entraîner seul</button></div></div>
        <p class="small" style="margin:8px 0 0">De 2 à 6 joueurs, chacun sur son téléphone, dans la même pièce ou à distance.</p>
        <details class="regles-bref"${eb.salons.length || eb.solo.parties ? "" : " open"}><summary class="pli">Les règles en bref</summary><ul class="regles-defi">
        <li>Vous choisissez ensemble vos <strong>colonnes</strong> (${BAC.colonnes([]).map(c => esc(c.nom)).join(", ")}… ou ce que vous voulez) et le <strong>nombre de manches</strong>. La partie démarre quand <strong>tout le monde est prêt</strong>.</li>
        <li>À chaque manche, une <strong>lettre</strong> est tirée au sort : trouve pour chaque colonne un mot qui commence par cette lettre (une lettre seule ne compte pas). Le premier qui a tout rempli peut dire <strong>STOP</strong> : il reste alors 3 secondes à tout le monde.</li>
        <li>Les points se comptent tout seuls : <strong>2 points</strong> si tu es le seul à avoir ce mot, <strong>1 point</strong> si un autre a le même, 0 sinon. Puis la manche suivante part toute seule.</li>
        <li>Une réponse fausse ? Aux résultats, <strong>touchez-la</strong> : elle est annulée si la majorité des autres joueurs la touchent aussi.</li></ul></details></div>
      <div id="bac-form"></div>
      ${eb.salons.length ? `<div class="panel"><h2>Mes salons</h2>${eb.salons.slice(0, 6).map(x => `<div class="actions" style="justify-content:space-between;align-items:center;margin:6px 0;flex-wrap:nowrap"><span><strong>${esc(x.titre || x.code)}</strong> <span class="small">· ${esc(x.code)}</span></span><button class="btn" data-salon="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <h2 class="titre-ecran">${B.categories.length} colonnes possibles, ${B.themes.length} thèmes</h2>
      <p class="sous-ecran">À plusieurs, vous choisissez vos colonnes. En solo, ${BAC.NB_CATEGORIES} colonnes sont tirées au hasard.${eb.solo.parties ? ` Ton meilleur entraînement : ${eb.solo.meilleur}/${BAC.NB_CATEGORIES} (${pluriel(eb.solo.parties, "partie")}).` : ""}</p>
      <details class="bac-liste"><summary>Voir les ${B.themes.length} thèmes</summary>
        ${famillesBac().map(f => `<p class="bac-famille clair">${esc(f.nom)}</p><div class="bac-themes lecture">${f.themes.map(t => `<span>${t.icone} ${esc(t.nom)}</span>`).join("")}</div>`).join("")}</details>`;
    $("bac-creer").addEventListener("click", () => formulaireSalon("creer"));
    $("bac-rejoindre").addEventListener("click", () => formulaireSalon("rejoindre"));
    $("bac-solo").addEventListener("click", lancerBacSolo);
    el.querySelectorAll("[data-salon]").forEach(b => b.addEventListener("click", () => ouvrirSalon(b.dataset.salon)));
    brancherNav(el);
  }

  function formulaireSalon(type) {
    const zone = $("bac-form");
    zone.innerHTML = `<div class="panel"><h2>${type === "creer" ? "Créer un salon" : "Rejoindre un salon"}</h2>
      <form id="bac-form-salon">
        ${type === "creer" ? `<label class="small" for="bac-champ-nom">Nom du salon</label><input class="champ" id="bac-champ-nom" maxlength="16" placeholder="Ex. Les cousins" style="margin-bottom:10px">`
          : `<label class="small" for="bac-champ-code">Code du salon (6 caractères)</label><input class="champ" id="bac-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        <label class="small" for="bac-champ-pseudo">Ton pseudo (visible par les joueurs du salon)</label>
        <input class="champ" id="bac-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc(store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${type === "creer" ? "Créer le salon" : "Rejoindre"}</button></div>
        <p class="small" id="bac-err" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("bac-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const pseudo = $("bac-champ-pseudo").value.trim().replace(/[<>"&]/g, "").slice(0, 16);
      if (!pseudo) { $("bac-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo);
      const bt = ev.target.querySelector("button"); bt.disabled = true; bt.textContent = "Un instant…";
      try {
        if (type === "creer") {
          const r = await API.rpc("b_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_nom: ($("bac-champ-nom").value || "").trim() });
          if (!r || !r.ok) throw new Error(RAISONS_B[r && r.raison] || "Création impossible.");
          journalBac("salon_cree", {}); assurerProfilAmis(pseudo);   // pour devenir amis avec qui découvre Quotidien par ce salon
          return ouvrirSalon(r.code, true);
        }
        const code = ($("bac-champ-code").value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = await API.rpc("b_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_B[r && r.raison] || "Impossible de rejoindre ce salon.");
        if (!r.deja) journalBac("salon_rejoint", {});
        ouvrirSalon(code);
      } catch (e) { $("bac-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = type === "creer" ? "Créer le salon" : "Rejoindre"; }
    });
  }

  async function ouvrirSalon(code, vientDeCreer) {
    quitterJeuPrincipal(); arreterBac(); soloBac = null;
    bacDepuisAmis = true; // un salon appartient à l'onglet « Amis »
    afficherEcran("bac");
    salonOuvert = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer }; etatSalon = null; vueSalon = null; saisieBac = null; detailBacOuvert = true; themesBacOuverts.clear();
    $("ecran-bac").innerHTML = `<span class="mode-badge bac">Salon</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement du salon…</div>`;
    await rafraichirSalon();
    planifierSondeBac();
  }
  // Rythme des mises à jour : 1 s pendant le compte à rebours et la saisie, 1,5 s entre deux manches d'une partie, 2,5 s en attente.
  function planifierSondeBac() {
    clearTimeout(sondeBac); if (!salonOuvert) return;
    const ph = etatSalon && etatSalon.manche ? etatSalon.manche.phase : null, partie = etatSalon && etatSalon.partie;
    const onAttend = !!etatSalon && (etatSalon.membres || []).some(x => x.pret);   // quelqu'un est prêt : le départ doit suivre vite
    const delai = ["compte_a_rebours", "jeu", "collecte"].includes(ph) || onAttend ? 1000 : partie && !partie.finie ? 1500 : 2500;
    sondeBac = setTimeout(async () => { if (salonOuvert && ecranCourant === "bac" && !document.hidden) await rafraichirSalon(); planifierSondeBac(); }, delai); majDirect();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && salonOuvert && ecranCourant === "bac") rafraichirSalon(); });

  // Ce qui, en changeant, impose de redessiner l'écran. Pendant la saisie, la vue ne dépend que du numéro de manche :
  // le chrono et le message STOP sont mis à jour à part, pour ne jamais effacer ce que le joueur est en train d'écrire.
  function signatureSalon(g) {
    const m = g.manche;
    if (g.membre && m && m.je_participe && m.phase !== "terminee" && partieBacQuittee(g)) return "quittee#" + m.numero + JSON.stringify(g.membres);
    if (g.membre && m && m.je_participe && (m.phase === "jeu" || m.phase === "collecte")) return "copie#" + m.numero;
    if (g.membre && m && m.phase === "compte_a_rebours") return "compte#" + m.numero + (m.je_participe ? "" : "#spectateur");
    return JSON.stringify([g.membres, m && [m.numero, m.phase, m.je_participe, m.copies, m.copies_rendues, m.contestable, m.suite_le], g.general, g.membre, g.hote, g.ouvert, g.reglages, g.partie]);
  }

  async function rafraichirSalon() {
    if (!salonOuvert) return;
    const code = salonOuvert.code, el = $("ecran-bac");
    let g;
    try { g = await API.rpc("b_etat", { p_code: code, p_joueur: joueurDefi() }); }
    catch (e) {
      if (!etatSalon) { el.innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="bac-reessayer">Réessayer</button></div></div>`; $("bac-reessayer").addEventListener("click", () => ouvrirSalon(code)); }
      return;
    }
    if (!salonOuvert || salonOuvert.code !== code || ecranCourant !== "bac") return;
    lienVivant(salonOuvert);
    if (!g || !g.existe) {
      arreterBac(); salonOuvert = null; BAC.oublierSalon(profilDefi(), code); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Salon introuvable</h2><p>Ce lien ou ce code ne correspond à aucun salon. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="bac-retour">Retour au petit bac</button></div></div>`;
      $("bac-retour").addEventListener("click", ouvrirBac); return;
    }
    decalageBac = Date.parse(g.maintenant) - Date.now();
    if (g.membre) BAC.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom });
    publierAvatarSiBesoin(g);
    etatSalon = g;
    // Tout le monde est prêt : c'est le téléphone de l'hôte qui lance la partie (les autres attendent). Si l'hôte n'est plus là,
    // le serveur donne son rôle au premier arrivé parmi les présents (g.hote), et le lui rend à son retour.
    if (tousPretsBac(g) && !lancementBac) {
      const r = await lancerBac(g);
      if (!salonOuvert || salonOuvert.code !== code || ecranCourant !== "bac") return;
      if (r && r.ok) { vueSalon = null; return rafraichirSalon(); }
      if (!r || r.raison !== "pas_prets") { try { await API.rpc("b_pret", { p_code: code, p_joueur: joueurDefi(), p_pret: false }); } catch (e) {} }   // lancement impossible : on ne réessaie pas en boucle
    }
    // Trace « manche jouée » : une fois, quand les résultats d'une manche que je viens de jouer arrivent.
    if (g.manche && g.manche.phase === "terminee" && saisieBac && saisieBac.code === g.code && saisieBac.numero === g.manche.numero && !saisieBac.tracee) {
      saisieBac.tracee = true; journalBac("manche_jouee", { numero: g.manche.numero, joueurs: (g.manche.copies || []).length }); }
    await suivreMancheBac(g);
    if (!salonOuvert || salonOuvert.code !== code || ecranCourant !== "bac") return;
    const actif = document.activeElement, saisiePseudo = !g.membre && actif && actif.tagName === "INPUT" && el.contains(actif);
    const sig = signatureSalon(g);
    if (sig !== vueSalon && !saisiePseudo) { vueSalon = sig; rendreSalon(g); }
    lancerTicBac();
  }

  // ---------- Lancement : personne ne démarre une partie sans les autres ----------
  // Avant une partie, chaque joueur en ligne dit qu'il est prêt (l'hôte en touchant « Lancer la partie », les autres
  // « Je suis prêt »). La partie démarre quand tous le sont, et qu'il y a au moins un autre joueur en ligne.
  function tousPretsBac(g) {
    if (!g || !g.hote || !g.membre || (g.partie && !g.partie.finie) || (g.manche && g.manche.phase !== "terminee")) return false;
    const moi = g.membres.find(x => x.moi), autres = g.membres.filter(x => !x.moi && x.en_ligne);
    return !!moi && !!moi.pret && autres.length > 0 && autres.every(x => x.pret);
  }
  // Hôte : une nouvelle partie (colonnes, lettres possibles et durée du moment) ou, pendant une partie, la manche suivante
  // sans attendre la fin du compte à rebours (le serveur reprend alors les colonnes de la partie).
  async function lancerBac(g) {
    if (lancementBac) return null; lancementBac = true;
    const r0 = Object.assign({ themes: [], duree: BAC.DUREE_DEFAUT, manches: BAC.MANCHES_DEFAUT }, (etatSalon && etatSalon.reglages) || g.reglages || {}), choisies = BAC.colonnes(r0.themes);
    let r = null;
    try { r = await API.rpc("b_lancer", { p_code: g.code, p_joueur: joueurDefi(), p_categories: choisies.map(c => ({ id: c.id, nom: c.nom })), p_lettres: BAC.lettresPour(choisies), p_duree: r0.duree });
      if (!r || !r.ok) { if (!r || r.raison !== "pas_prets") toastNav({ seul: "Il faut au moins 2 joueurs.", en_cours: "La manche précédente n'est pas finie.", pas_hote: "Seul l'hôte lance la partie.", categories: `Il faut de ${BAC.MIN_COLONNES} à ${BAC.MAX_COLONNES} colonnes.`, ferme: "Ce salon est fermé." }[r && r.raison] || "Lancement impossible."); }
      else { if (!r.suite) journalBac("partie_lancee", { colonnes: choisies.length, manches: r.manches || r0.manches }); journalBac("manche_lancee", { numero: r.numero }); detailBacOuvert = true; }
    } catch (e) { toastNav("Connexion impossible."); }
    lancementBac = false; return r;
  }

  // ---------- Copie du joueur : sauvegarde au fil de l'eau, envoi final quand la saisie se ferme ----------
  const copieBac = (n) => Array.from({ length: n }, (_, i) => String((saisieBac && saisieBac.reponses[i]) || "").trim().slice(0, BAC.MAX_REPONSE));
  async function envoyerCopieBac(stop) {
    const s = saisieBac; if (!s) return null;
    const rep = copieBac(s.n);
    try { const r = await API.rpc("b_repondre", { p_code: s.code, p_joueur: joueurDefi(), p_numero: s.numero, p_reponses: rep, p_stop: !!stop }); if (r && r.ok) s.envoye = JSON.stringify(rep); return r; }
    catch (e) { return null; }
  }
  async function suivreMancheBac(g) {
    const m = g.manche;
    if (!g.membre || !m || !m.je_participe || (m.phase !== "jeu" && m.phase !== "collecte")) return;
    if (!saisieBac || saisieBac.code !== g.code || saisieBac.numero !== m.numero)
      saisieBac = { code: g.code, numero: m.numero, n: m.nb_categories, reponses: (m.mes_reponses || []).slice(), envoye: null, final: false };
    if (m.phase === "collecte") { if (!saisieBac.final) { saisieBac.final = true; verrouillerCopieBac(); await envoyerCopieBac(false); } return; }
    if (JSON.stringify(copieBac(saisieBac.n)) !== saisieBac.envoye) await envoyerCopieBac(false); // le tout premier envoi signale aussi « je joue »
  }
  function verrouillerCopieBac() {
    const f = $("bac-copie"); if (!f) return;
    f.querySelectorAll("input, button").forEach(x => { x.disabled = true; });
    if (document.activeElement && f.contains(document.activeElement)) document.activeElement.blur();
  }

  // ---------- Tirage de la lettre ----------
  // Purement visuel : la lettre est déjà tirée (par le serveur à plusieurs, par bac.js en solo). La lumière court sur les
  // cases des lettres encore possibles, ralentit et s'arrête sur la lettre tirée. Tout est calé sur l'heure d'arrêt :
  // les téléphones d'un même salon s'arrêtent donc au même moment, même si l'un d'eux a affiché l'écran plus tard.
  function htmlRouletteBac(grises, ou) {
    return `<div class="roul" id="bac-roulette"><span class="compte-lib" id="bac-roulette-titre">Tirage de la lettre</span>
      <div class="roul-lettre" id="bac-roulette-lettre" aria-hidden="true">?</div>
      <div class="roul-cases" aria-hidden="true">${BAC.BANQUE.lettres.split("").map(l => `<i data-l="${l}"${grises.includes(l) ? ' class="grise"' : ""}>${l}</i>`).join("")}</div>
      <p class="roul-msg" id="bac-roulette-msg" role="status">${grises ? `Lettres barrées : déjà tombées ${ou}.` : ""}</p></div>`;
  }
  function arreterRouletteBac() { if (rouletteBac) clearTimeout(rouletteBac.minuterie); rouletteBac = null; }
  // o = { lettre : fonction qui rend la lettre tirée, arret : heure locale (ms) où la lumière doit s'arrêter }
  function lancerRouletteBac(o) {
    arreterRouletteBac();
    const grande = $("bac-roulette-lettre"), cases = Array.from(document.querySelectorAll("#bac-roulette .roul-cases i:not(.grise)"));
    if (!grande || !cases.length) return;
    const r = rouletteBac = { minuterie: null }, N = cases.length, indice = () => Math.max(0, cases.findIndex(c => c.dataset.l === o.lettre()));
    const allumer = (i) => { cases.forEach((c, k) => c.classList.toggle("on", k === i)); grande.textContent = cases[i].dataset.l; };
    const poser = () => {
      if (rouletteBac !== r || !document.body.contains(grande)) return;
      const l = o.lettre(); cases.forEach(c => c.classList.remove("on")); cases[indice()].classList.add("tiree");
      grande.textContent = l; grande.classList.add("pose");
      $("bac-roulette-titre").textContent = "Lettre tirée"; $("bac-roulette-msg").textContent = `C'est la lettre ${l} !`;
    };
    const debut = Date.now(), reste = o.arret - debut;
    if (reste < 400) return poser();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { r.minuterie = setTimeout(poser, reste); return; } // pas de défilement : la lettre apparaît à l'heure dite
    const depart = Math.floor(Math.random() * N), distance = (indice() - depart + N) % N;
    let n = distance + N * Math.max(0, Math.round((reste / 150 - distance) / N));   // nombre de sauts : environ un toutes les 150 ms, en finissant sur la bonne case
    if (n < 6 && reste / (n + N) >= 45) n += N;
    if (!n) { allumer(depart); r.minuterie = setTimeout(poser, reste); return; }
    const poids = Array.from({ length: n }, (_, i) => 1 + 7 * Math.pow(n > 1 ? i / (n - 1) : 1, 2)), somme = poids.reduce((a, b) => a + b, 0);   // sauts de plus en plus lents
    let cumul = 0, fait = 0; const instants = poids.map(w => debut + reste * (cumul += w) / somme);
    allumer(depart);
    const pas = () => {
      if (rouletteBac !== r || !document.body.contains(grande)) return;
      const now = Date.now(); while (fait < n && instants[fait] <= now) fait++;
      if (fait >= n) return poser();
      allumer((depart + fait) % N);
      r.minuterie = setTimeout(pas, Math.max(15, instants[fait] - now));
    };
    r.minuterie = setTimeout(pas, Math.max(15, instants[0] - debut));
  }

  // Chrono commun, calé sur l'heure du serveur. Sert aussi à l'entraînement solo (heure locale).
  let sonBac = { cle: null };
  function lancerTicBac() {
    clearInterval(ticBac); ticBac = null;
    const actif = () => soloBac ? !soloBac.final && !!soloBac.fin : !!(etatSalon && etatSalon.manche && etatSalon.manche.je_participe && ["compte_a_rebours", "jeu", "collecte"].includes(etatSalon.manche.phase));
    if (!actif()) return;
    const tic = () => {
      if (!actif() || ecranCourant !== "bac") { clearInterval(ticBac); ticBac = null; return; }
      const forcer = () => { if (Date.now() - dernierForcageBac > 500) { dernierForcageBac = Date.now(); rafraichirSalon(); } };
      const m = soloBac ? null : etatSalon.manche, now = Date.now() + (soloBac ? 0 : decalageBac);
      // Sons de la manche, une seule fois chacun : bips du décompte, tic-tac des 10 dernières secondes, STOP, fin du temps.
      const cle = soloBac ? soloBac : (salonOuvert ? salonOuvert.code : "") + "#" + m.numero; if (sonBac.cle !== cle) sonBac = { cle, sec: null, stop: false, fin: false };
      if (m && m.phase === "compte_a_rebours") { const reste = Date.parse(m.demarre_le) - now, c = $("bac-compte"), s = Math.max(0, Math.ceil(reste / 1000)); if (c) c.textContent = s;
        if (c && s !== sonBac.sec) { sonBac.sec = s; SON.jouer(s > 0 ? "compte" : "depart"); } if (reste <= 0) forcer(); return; }
      const fin = soloBac ? soloBac.fin : Date.parse(m.fin_le), duree = soloBac ? soloBac.duree : m.duree_s, reste = fin - now, sec = Math.max(0, Math.ceil(reste / 1000));
      const r = $("bac-reste"); if (!r) return;
      r.textContent = sec; $("bac-jauge").style.width = Math.max(0, Math.min(100, reste / (duree * 10))) + "%"; $("bac-tete").classList.toggle("urgent", reste < 10000);
      const msg = $("bac-stop-msg");
      if (m && m.stop_par && reste > 0 && !sonBac.stop) { sonBac.stop = true; SON.jouer("stop"); }
      SON.urgence(reste > 0 && reste < 10000);
      if (reste > 0 && reste < 10000 && sec !== sonBac.sec) { sonBac.sec = sec; SON.jouer("tic", sec); }
      if (reste <= 0 && !sonBac.fin) { sonBac.fin = true; SON.jouer("fin"); }
      if (msg && m && (m.stop_par || reste <= 0)) { msg.classList.remove("hidden"); msg.textContent = reste > 0 ? `STOP ! ${m.stop_par} a tout rempli : plus que ${sec} s.` : (m.stop_par ? `STOP ! ${m.stop_par} a tout rempli. ` : "Temps écoulé. ") + "On ramasse les copies…"; }
      if (reste > 0) return;
      if (soloBac) return finirBacSolo();
      if (saisieBac && !saisieBac.final) { saisieBac.final = true; verrouillerCopieBac(); envoyerCopieBac(false); }
      if (reste < -3000) forcer(); // la collecte dure 3 s côté serveur : ensuite, les résultats
    };
    tic(); ticBac = setInterval(() => { tic(); if (salonOuvert && !soloBac && ecranCourant === "bac") veillerLien(salonOuvert, actif(), $("bac-stop-msg") ? "bac-stop-msg" : "bac-roulette-msg"); }, 200);
  }

  // Formulaire de saisie, commun au salon et au solo. « cible » = objet qui garde les réponses ({ reponses, final }).
  function htmlCopieBac(o) {
    const n = o.categories.length;
    return `<div class="bac-tete" id="bac-tete"><div class="bac-lettre" id="bac-lettre" aria-label="Lettre ${o.lettre}">${o.lettre}</div>
        <div class="bac-chrono"><span class="t"><span id="bac-reste">–</span><small> s</small></span><div class="bac-barre"><i id="bac-jauge" style="width:100%"></i></div></div></div>
      <p class="bac-stop-msg hidden" id="bac-stop-msg" role="status"></p>
      <form class="panel bac-copie" id="bac-copie" autocomplete="off" style="margin-top:0">
        ${o.categories.map((c, i) => `<label class="bac-ligne" for="bac-r${i}"><span class="bac-cat">${esc(c.nom)}</span>
          <span class="bac-champ"><input class="champ" id="bac-r${i}" maxlength="${BAC.MAX_REPONSE}" autocapitalize="sentences" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="${i < n - 1 ? "next" : "done"}" placeholder="${o.lettre}…" value="${esc(o.reponses[i] || "")}"><i class="bac-etat" id="bac-e${i}" aria-hidden="true"></i></span></label>`).join("")}
        <button type="button" class="btn primary btn-large" id="bac-stop" style="margin-top:14px">${o.bouton}</button>
        <p class="small" id="bac-aide" style="margin:6px 0 0;text-align:center" aria-live="polite"></p></form>`;
  }
  function brancherCopieBac(o, cible, auBouton) {
    const n = o.categories.length;
    const maj = () => {
      // Une lettre seule (ou un signe) n'est pas un mot : ni ✓ ni ✗ pendant qu'on écrit, un rappel une fois la case quittée.
      let bons = 0, faux = 0, courts = 0;
      for (let i = 0; i < n; i++) { const inp = $("bac-r" + i), v = inp.value.trim(), ok = BAC.commence(v, o.lettre), court = !!v && BAC.cle(v).length < 2;
        inp.classList.toggle("ok", ok); inp.classList.toggle("non", !!v && !ok && !court); $("bac-e" + i).textContent = ok ? "✓" : v && !court ? "✗" : "";
        if (ok) bons++; else if (court) { if (document.activeElement !== inp) courts++; } else if (v) faux++; }
      if (o.stop) $("bac-stop").disabled = bons < n || !!cible.final;
      $("bac-aide").textContent = faux ? `✗ : ce mot ne commence pas par ${o.lettre}.` : courts ? "Une lettre seule ne compte pas : écris un mot entier." : !o.stop ? "" : bons < n ? `Remplis les ${n} cases pour pouvoir dire STOP.` : "Tout est rempli : dis STOP pour arrêter tout le monde !";
    };
    for (let i = 0; i < n; i++) {
      const inp = $("bac-r" + i);
      inp.addEventListener("input", () => { cible.reponses[i] = inp.value; maj(); });
      inp.addEventListener("blur", () => setTimeout(() => { if ($("bac-r" + i) === inp && $("bac-aide")) maj(); }, 0));   // l'écran a pu changer entre-temps
      inp.addEventListener("keydown", (ev) => { if (ev.key !== "Enter") return; ev.preventDefault(); const suivant = $("bac-r" + (i + 1)); if (suivant) suivant.focus(); else inp.blur(); });
    }
    $("bac-copie").addEventListener("submit", (ev) => ev.preventDefault());
    $("bac-stop").addEventListener("click", auBouton);
    maj();
  }

  // Lettres à barrer sur la roulette : celles du tour de lettres en cours. Si la lettre tirée en fait déjà partie, c'est
  // que toutes les lettres possibles sont passées : un nouveau tour commence, plus rien n'est barré.
  function lettresBarreesBac(jouees, lettre) { const tour = BAC.tourDeLettres(jouees); return tour.includes(lettre) ? "" : tour; }

  const HTML_QUITTER_BAC = `<div class="actions" style="margin-top:14px"><button type="button" class="btn-rouge" id="bac-quitter">Quitter</button></div>`;
  function rendreSalon(g) {
    const el = $("ecran-bac"), m = g.manche, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = () => { arreterBac(); salonOuvert = null; ouvrirBac(); };
    if ($("dlg-podium").open && !(g.membre && g.partie && g.partie.finie)) $("dlg-podium").close();   // une nouvelle partie a commencé : le podium s'efface
    if (!g.membre) {
      barreBac(false);
      el.innerHTML = `${mentionVisiteur()}<span class="mode-badge bac">Salon</span><h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
        <p class="sous-ecran">${g.membres.length}/${g.max_membres} joueurs. On joue au petit bac : une lettre, des colonnes à remplir, chacun sur son téléphone.</p>
        <div class="panel" style="margin-top:8px"><h2>Déjà dans le salon</h2>${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert ? `<div class="panel"><p>Ce salon est fermé.</p></div>` : g.membres.length >= g.max_membres ? `<div class="panel"><p>Ce salon est complet (${g.max_membres} joueurs).</p></div>`
          : `<div class="panel"><h2>Rejoindre le salon</h2><form id="bac-form-rejoindre"><label class="small" for="bac-champ-pseudo">Ton pseudo (visible par les joueurs du salon)</label>
            <input class="champ" id="bac-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc(store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
            <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Rejoindre</button></div><p class="small" id="bac-err" style="color:#c0392b"></p></form></div>`}
        <div class="actions" style="margin-top:16px"><button class="lien-discret" id="bac-retour">Retour au petit bac</button></div>`;
      const f = $("bac-form-rejoindre");
      if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = $("bac-champ-pseudo").value.trim().replace(/[<>"&]/g, "").slice(0, 16); if (!pseudo) return;
        store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("b_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo });
          if (!r || !r.ok) { $("bac-err").textContent = RAISONS_B[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalBac("salon_rejoint", {}); vueSalon = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalon();
        } catch (e) { $("bac-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("bac-retour", retour);
      return;
    }
    const phase = m ? m.phase : null;
    arreterRouletteBac();
    if ($("dlg-quitter").open && !partieAQuitter()) fermerConfirmation();   // la manche s'est finie pendant la question
    if (m && m.je_participe && phase !== "terminee" && partieBacQuittee(g)) {
      barreBac(false);
      el.innerHTML = `${mentionVisiteur()}<span class="mode-badge bac">Salon</span><h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
        <div class="panel" style="margin-top:8px"><h2>Tu as quitté la partie</h2><p>Les autres continuent. Les résultats s'afficheront ici à la fin de la manche.</p>
          <div class="actions-fin"><button class="btn primary btn-large" id="bac-reprendre">Reprendre la partie</button></div></div>
        <div class="panel"><h2>Joueurs</h2>${htmlJoueurs(g.membres)}</div>
        <div class="actions" style="margin-top:16px"><button class="lien-discret" id="bac-retour">Retour au petit bac</button></div>`;
      on("bac-reprendre", () => { salonOuvert.quittee = null; vueSalon = signatureSalon(etatSalon); rendreSalon(etatSalon); lancerTicBac(); });
      on("bac-retour", retour);
      return;
    }
    barreBac(["compte_a_rebours", "jeu", "collecte"].includes(phase)); clearInterval(ticSuiteBac); ticSuiteBac = null;
    // Une manche commence, ou ses résultats arrivent : la page remonte, sinon la lettre et le chrono restent cachés sur un petit écran.
    const etape = m ? m.numero + (phase === "collecte" ? "jeu" : phase) : ""; if (salonOuvert.etape !== undefined && salonOuvert.etape !== etape) window.scrollTo(0, 0); salonOuvert.etape = etape;
    const libManche = m ? `manche ${g.partie ? `${g.partie.manche} sur ${g.partie.nb}` : m.numero}` : "";
    if (phase === "compte_a_rebours" || ((phase === "jeu" || phase === "collecte") && !m.je_participe)) {
      el.innerHTML = `<span class="mode-badge bac">${esc(g.nom)}</span><div class="panel"><h2 id="bac-titre-manche">${libManche.replace(/^m/, "M")}</h2>
        ${!m.je_participe ? `<p>Cette manche est en cours. Tu es arrivé après son lancement : tu joueras la suivante.</p>`
          : !m.lettre ? `<div class="compte"><span class="compte-lib">Départ dans</span><span class="compte-chiffres" id="bac-compte">5</span></div><p class="small" style="text-align:center">Une lettre et ${m.nb_categories} colonnes vont s'afficher. Prépare tes pouces.</p>`
          : `${htmlRouletteBac(lettresBarreesBac(String(g.lettres_jouees || "").slice(0, -1), m.lettre), "dans ce salon")}<p class="small" style="text-align:center">Départ dans <strong id="bac-compte">6</strong> s. La lettre, puis ${m.nb_categories} colonnes : prépare tes pouces.</p>`}</div>${m.je_participe ? HTML_QUITTER_BAC : `<div class="actions" style="margin-top:14px"><button class="lien-discret" id="bac-retour">Retour au petit bac</button></div>`}`;
      on("bac-quitter", () => demanderQuitter()); on("bac-retour", retour);
      if (m.je_participe && m.lettre) lancerRouletteBac({ lettre: () => (etatSalon && etatSalon.manche && etatSalon.manche.lettre) || m.lettre, arret: Date.parse(m.demarre_le) - decalageBac - 1500 });
      return;
    }
    if (phase === "jeu" || phase === "collecte") {
      const o = { lettre: m.lettre, categories: m.categories, reponses: (saisieBac && saisieBac.reponses) || m.mes_reponses || [], bouton: "STOP !", stop: true };
      el.innerHTML = `<span class="mode-badge bac">${esc(g.nom)} · ${libManche}</span>${htmlCopieBac(o)}${HTML_QUITTER_BAC}`;
      on("bac-quitter", () => demanderQuitter());
      brancherCopieBac(o, saisieBac, async () => {
        const b = $("bac-stop"); b.disabled = true;
        const r = await envoyerCopieBac(true);
        if (!r || !r.ok) { toastNav(r && r.raison === "trop_tard" ? "Trop tard : la saisie est fermée." : "Connexion impossible : réessaie."); b.disabled = !!(saisieBac && saisieBac.final); return; }
        rafraichirSalon();
      });
      if (saisieBac && saisieBac.final) verrouillerCopieBac();
      return;
    }
    rendreAttenteBac(g, on, retour);
  }

  // ---------- Résultats d'une manche ----------
  // Les points sont comptés par le serveur, sans aucune notation : 2 si le joueur est seul à avoir ce mot, 1 si un autre
  // joueur a le même, 0 si la case est vide, réduite à une lettre, hors lettre ou refusée. L'application ne sait pas si une réponse est juste
  // (il n'existe aucune liste de bonnes réponses) : ce sont les joueurs qui contestent, en touchant la réponse.
  const ptsBac = n => `${String(Number(n) || 0).replace(".", ",")} pt${Number(n) >= 2 ? "s" : ""}`;
  const autresBac = (m) => Math.max(0, (m.copies || []).length - 1);
  function etatReponseBac(r, m, i) {
    // Écrit autrement par l'autre joueur (« Beatles / Beattles ») : on montre avec quel mot la réponse a été rapprochée.
    const jumelle = r.doublon && BAC.meme ? m.copies.map(c => c.reponses[i]).find(x => x !== r && x.doublon && BAC.meme(x.texte, r.texte, m.categories[i].id)) : null;
    const identique = !jumelle || m.copies.some(c => c.reponses[i] !== r && c.reponses[i].doublon && BAC.cle(c.reponses[i].texte) === BAC.cle(r.texte));
    const autres = autresBac(m), accords = Math.max(0, autres - r.refus), meme = !r.doublon ? "" : identique ? "même réponse qu'un autre joueur" : `même mot que « ${esc(jumelle.texte)} »`;
    if (r.auto === "vide") return "pas de réponse";
    if (r.auto === "lettre" || r.auto === "court") return r.refuse ? (r.auto === "court" ? "une lettre seule, pas un mot" : `ne commence pas par ${m.lettre}`) + (accords ? ` · ${pluriel(accords, "accord")} sur ${autres}` : "")
      : "accordée par les joueurs" + (meme ? " · " + meme : "");
    if (r.refuse) return "refusée par les joueurs";
    return [meme, r.refus ? `contestée par ${pluriel(r.refus, "joueur")} sur ${autres}` : ""].filter(Boolean).join(" · ");
  }
  // La réponse d'un autre joueur est un bouton tant que la manche peut être contestée : la toucher la conteste (ou, si elle
  // est barrée parce qu'elle ne commence pas par la lettre, l'accorde) ; la retoucher annule.
  function ligneReponseBac(cp, i, m, peutToucher) {
    const r = cp.reponses[i], nul = r.auto === "vide" || r.refuse, horsLettre = r.auto === "lettre" || r.auto === "court";
    const bouton = peutToucher && !cp.moi && r.auto !== "vide", touche = bouton && !!r.touche;
    const geste = touche ? "annuler" : horsLettre ? "accorder" : "contester";
    const mot = bouton ? `<button type="button" class="rep mot" data-jeton="${esc(r.jeton)}" data-note="${horsLettre !== touche ? 1 : 0}" data-hl="${horsLettre ? 1 : 0}" aria-pressed="${touche ? "true" : "false"}" aria-label="« ${esc(r.texte)} », de ${esc(cp.pseudo)} : ${geste}">${esc(r.texte)}</button>`
      : `<span class="rep">${r.auto === "vide" ? "—" : esc(r.texte)}</span>`;
    const etat = etatReponseBac(r, m, i), conseil = !touche ? "" : horsLettre ? "Tu l'accordes : touche le mot pour annuler." : "Tu la contestes : touche le mot pour annuler.";
    return `<li class="${nul ? "nul" : ""}${cp.moi ? " moi" : ""}${touche ? (horsLettre ? " accorde-moi" : " conteste-moi") : ""}"><div class="txt"><span class="qui">${esc(cp.pseudo)}${cp.moi ? " (toi)" : ""}</span>${mot}${etat ? `<span class="etat">${etat}</span>` : ""}${conseil ? `<span class="etat conseil">${conseil}</span>` : ""}</div>
      <span class="pts${r.points ? "" : " zero"}">${ptsBac(r.points)}</span></li>`;
  }

  // ---------- Classement d'une partie et podium ----------
  // À points égaux, le plus rapide passe devant : « temps » est le total des secondes mises à écrire ses réponses (pour
  // chaque manche, de l'apparition de la lettre à la dernière modification de sa copie), compté par le serveur. Deux
  // joueurs n'ont le même rang que s'ils ont les mêmes points et le même temps. Une base qui ne renvoie pas encore
  // « temps » garde l'ancien critère (le nombre de manches gagnées).
  const aTempsBac = (x) => typeof x.temps === "number";
  const memeRangBac = (a, b) => a.points === b.points && (aTempsBac(a) && aTempsBac(b) ? a.temps === b.temps : a.victoires === b.victoires);
  const rangBac = (liste, x) => liste.findIndex(y => memeRangBac(x, y));
  // Le temps n'est montré qu'aux joueurs qu'il a servi à départager (mêmes points qu'un autre). Il est écrit à la seconde
  // (« 45 s », « 1 min 12 ») ; au dixième seulement si deux joueurs à égalité de points tombent sur la même seconde.
  const departageBac = (liste, x) => aTempsBac(x) && liste.some(y => y !== x && y.points === x.points && aTempsBac(y));
  const auDixiemeBac = (liste) => liste.some(x => liste.some(y => y !== x && y.points === x.points && aTempsBac(x) && aTempsBac(y) && x.temps !== y.temps && Math.round(x.temps) === Math.round(y.temps)));
  const fmtTempsBac = (s, fin) => { if (!fin) return fmtDuree(Number(s) * 1000);
    const d = Math.round(Number(s) * 10) / 10, m = Math.floor(d / 60), r = (d - m * 60).toFixed(1).replace(".", ","); return m ? `${m} min ${r.padStart(4, "0")} s` : `${r} s`; };
  // Parties dont ce téléphone a déjà montré le podium (il s'ouvre une fois, tout seul, à la fin de la partie).
  const CLE_PODIUMS = "quotidien_bac_podiums";
  const podiumVu = (cle) => (store.get(CLE_PODIUMS) || []).includes(cle);
  const noterPodium = (cle) => { const l = (store.get(CLE_PODIUMS) || []).filter(x => x !== cle); l.push(cle); store.set(CLE_PODIUMS, l.slice(-30)); };
  let podiumOuvert = null;   // clé « code|manche » du podium affiché, pour le tenir à jour si une réponse est contestée
  function htmlPodiumBac(g) {
    const liste = g.general.filter(x => x.manches), max = liste.length ? liste[0].points : 0;
    const membre = (x) => { const i = g.membres.findIndex(y => y.pseudo === x.pseudo); return { i: Math.max(0, i), avatar: i >= 0 ? g.membres[i].avatar : null }; };
    const dessin = (x, taille) => { const mb = membre(x); return htmlAvatarJoueur({ pseudo: x.pseudo, moi: x.moi, avatar: mb.avatar }, taille, mb.i); };
    const nom = (x) => `${esc(x.pseudo)}${x.moi ? " (toi)" : ""}`;
    const fin = auDixiemeBac(liste), temps = (x, classe) => departageBac(liste, x) ? `<span class="${classe}">${fmtTempsBac(x.temps, fin)}</span>` : "";
    const premiers = liste.filter(x => rangBac(liste, x) === 0);
    const phrase = !liste.length || !max ? "Personne n'a marqué de point."
      : premiers.length > 1 ? `Égalité parfaite : ${premiers.map(x => esc(x.pseudo)).join(" et ")}.`
      : `${liste[0].moi ? "Tu gagnes" : esc(liste[0].pseudo) + " gagne"} la partie${departageBac(liste, liste[0]) && liste[1].points === max ? " au temps" : ""} !`;
    const marches = liste.slice(0, 3).map((x, i) => { const r = rangBac(liste, x) + 1;
      return `<li class="marche p${i + 1}${x.moi ? " moi" : ""}" data-pseudo="${esc(x.pseudo)}" data-rang="${r}"><span class="marche-av">${dessin(x, i ? 60 : 78)}</span>
        <b class="marche-nom">${nom(x)}</b><span class="marche-pts">${ptsBac(x.points)}</span>${temps(x, "marche-temps")}
        <span class="marche-bloc">${r}<sup>${r === 1 ? "er" : "e"}</sup></span></li>`; }).join("");
    const suite = liste.slice(3).map(x => { const r = rangBac(liste, x) + 1;
      return `<li class="${x.moi ? "moi" : ""}" data-pseudo="${esc(x.pseudo)}" data-rang="${r}"><span class="rang">${r}</span><span class="av">${dessin(x, 36)}</span><span class="nom">${nom(x)}</span>
        <span class="pts">${ptsBac(x.points)}${temps(x, "temps")}</span></li>`; }).join("");
    const note = liste.some(x => departageBac(liste, x)) ? `<p class="podium-note" id="podium-note">À points égaux, le plus rapide passe devant : c'est le temps mis à écrire ses réponses, toutes manches comprises.</p>` : "";
    return `<h2 id="podium-titre">Partie terminée</h2><p class="podium-phrase" id="podium-phrase">🏆 ${phrase}</p>
      ${marches ? `<ol class="podium" id="podium">${marches}</ol><div class="podium-socle" aria-hidden="true"></div>` : ""}
      ${suite ? `<ol class="podium-suite" id="podium-suite" start="4">${suite}</ol>` : ""}${note}${xpGardee(salonOuvert, g.manche && g.manche.numero)}
      <div class="actions-fin">${g.ouvert && !(g.membres.find(x => x.moi) || {}).pret ? htmlRejouer("Rejouer", 0, 0, false, "podium-rejouer") : ""}<button class="btn btn-large" id="podium-fermer">Voir les réponses</button></div>`;
  }
  function ouvrirPodiumBac(g, cle) {
    const d = $("dlg-podium"); if (!d) return;
    $("podium-corps").innerHTML = htmlPodiumBac(g);
    $("podium-fermer").addEventListener("click", () => d.close());
    if ($("podium-rejouer")) $("podium-rejouer").addEventListener("click", () => { d.close(); const b = $("bac-lancer") || $("bac-pret"); if (b && !b.disabled) b.click(); const z = $("bac-manche"); if (z) z.scrollIntoView({ block: "center" }); });
    if (d.open) return;
    podiumOuvert = cle; d.addEventListener("close", () => { podiumOuvert = null; }, { once: true });
    d.showModal(); d.scrollTop = 0; // le navigateur descend jusqu'au bouton (6 joueurs sur un petit écran) : on montre d'abord le titre et le podium
  }

  // Salle d'attente : avant une partie (colonnes, nombre de manches, lancement), entre deux manches (résultats, compte à
  // rebours vers la suivante) et à la fin de la partie (classement, nouvelle partie).
  function rendreAttenteBac(g, on, retour) {
    const el = $("ecran-bac"), m = g.manche, nb = g.membres.length, B = BAC.BANQUE, partie = g.partie || null;
    const hoteNom = (g.membres.find(x => x.hote) || {}).pseudo || "l'hôte", medaille = (i) => ["🥇", "🥈", "🥉"][i] || i + 1;
    const regl = Object.assign({ themes: [], duree: BAC.DUREE_DEFAUT, manches: BAC.MANCHES_DEFAUT }, g.reglages || {});
    const cols = BAC.colonnes(regl.themes), ids = cols.map(c => c.id);
    const enCours = !!partie && !partie.finie;   // entre deux manches d'une partie : on ne touche plus aux réglages
    const titreManche = m ? `Manche ${partie ? `${partie.manche} sur ${partie.nb}` : m.numero}` : "";

    // Résultats de la dernière manche : points de la manche, puis toutes les réponses, colonne par colonne.
    let resultats = "";
    if (m && m.copies) {
      const classes = m.copies.slice().sort((a, b) => b.total - a.total), autres = autresBac(m), seuil = Math.floor(autres / 2) + 1, peutToucher = !!m.contestable && autres > 0;
      const combien = autres <= 1 ? "" : ` s'il y a ${seuil} joueurs (sur ${autres} autres) à la toucher`;
      resultats = `<div class="panel" id="bac-resultats"><h2>${titreManche} · lettre ${m.lettre}</h2>
        ${classes.length ? `<table class="classement">${classes.map(c => `<tr class="${c.moi ? "moi" : ""}"><td class="rang">${medaille(classes.findIndex(x => x.total === c.total))}</td><td>${htmlNomJoueur(g, c)}</td><td class="num">+${ptsBac(c.total)}</td></tr>`).join("")}</table>
        <div class="bac-legende" id="bac-legende"><b>2 pts</b><span>tu es le seul à avoir ce mot.</span><b>1 pt</b><span>un autre joueur a le même mot (pluriel ou petite faute compris).</span><b>0</b><span>rien, une lettre seule, ou un mot qui ne commence pas par ${m.lettre}.</span></div>
        ${peutToucher ? `<p class="small" id="bac-aide-conteste" style="margin:8px 0 0"><strong>Une réponse fausse ou hors sujet ? Touche-la.</strong> Elle tombe à 0${combien}. Une faute de frappe barrée à tort ? Touche-la aussi, pour l'accorder.</p>` : ""}
        <details class="bac-detail" id="bac-detail" ${detailBacOuvert ? "open" : ""}><summary>Toutes les réponses</summary>${m.categories.map((c, i) => `<div class="bac-vote"><h3>${esc(c.nom)}</h3><ul>${m.copies.map(cp => ligneReponseBac(cp, i, m, peutToucher)).join("")}</ul></div>`).join("")}</details>`
          : `<p class="small">Personne n'a joué cette manche.</p>`}</div>`;
    }

    // Entre deux manches : la suivante part toute seule (le serveur la crée à l'heure dite, pour tout le monde).
    const suite = enCours && m && m.suite_le ? `<div class="bac-suite" id="bac-suite-box" role="status"><span class="chiffre" id="bac-suite">–</span>
        <div class="txt">Manche ${partie.manche + 1} sur ${partie.nb}<small id="bac-suite-aide">Elle démarre toute seule : reste sur cet écran.</small></div>
        ${g.hote ? `<button class="btn" id="bac-lancer">Lancer tout de suite</button>` : ""}</div>` : "";

    // Fin de la partie : le gagnant.
    let fin = "";
    if (partie && partie.finie) {
      const joues = g.general.filter(x => x.manches), max = joues.length ? joues[0].points : 0, aPoints = joues.filter(x => x.points === max), gagnants = joues.filter(x => rangBac(joues, x) === 0);
      const phrase = !joues.length || !max ? "Personne n'a marqué de point." : gagnants.length > 1 ? `Égalité : ${gagnants.map(x => esc(x.pseudo)).join(" et ")}, ${ptsBac(max)} chacun.`
        : aPoints.length > 1 ? `${gagnants[0].moi ? "Tu gagnes" : esc(gagnants[0].pseudo) + " gagne"} la partie au temps : ${ptsBac(max)} comme ${aPoints.slice(1).map(x => esc(x.pseudo)).join(" et ")}, en ${fmtTempsBac(gagnants[0].temps, auDixiemeBac(joues))}.`
        : gagnants[0].moi ? `Tu gagnes la partie avec ${ptsBac(max)} !` : `${esc(gagnants[0].pseudo)} gagne la partie avec ${ptsBac(max)} !`;
      // Comptée si je viens de jouer la dernière manche ici : une partie finie que je rouvre ne rapporte rien.
      const ma = joues.find(x => x.moi);
      if (ma && saisieBac && saisieBac.code === g.code && saisieBac.numero === m.numero) garderXp(salonOuvert, m.numero, xpDirect("bac", g.code + "-" + m.numero, ma.points > 0 && rangBac(joues, ma) === 0, true));
      fin = `<div class="panel" id="bac-fin"><h2>Partie terminée</h2><p style="margin:0;font-weight:800">🏆 ${phrase}</p>${xpGardee(salonOuvert, m && m.numero)}
        ${joues.length ? `<div class="actions" style="margin-top:10px"><button class="btn" id="bac-voir-podium">Voir le podium</button></div>` : ""}${boutonDecouvrir()}</div>`;
    }
    const classement = g.general.some(x => x.manches) ? `<div class="panel" id="bac-classement"><h2>${partie ? "Classement de la partie" : "Classement"}</h2><table class="classement">${g.general.map(x => { const i = rangBac(g.general, x); return `<tr class="${x.moi ? "moi" : ""}"><td class="rang">${medaille(i)}</td><td>${htmlNomJoueur(g, x)}</td><td class="num">${ptsBac(x.points)}</td><td class="num small">${pluriel(x.victoires, "manche")} gagnée${x.victoires > 1 ? "s" : ""}</td></tr>`; }).join("")}</table></div>` : "";

    // Lancement d'une partie (hôte) et réglages communs : seulement quand aucune partie n'est en cours.
    const resume = `Colonnes : ${cols.map(c => esc(c.nom)).join(", ")} · ${regl.manches} manches · ${regl.duree} secondes`;
    const manque = nb < 2 ? "Il faut au moins 2 joueurs. Donne le code ou envoie le lien à tes amis." : cols.length < BAC.MIN_COLONNES ? `Il faut au moins ${BAC.MIN_COLONNES} colonnes.` : "";
    // Personne ne démarre sans les autres : chacun dit qu'il est prêt, la partie part quand tous les joueurs en ligne le sont.
    const moi = g.membres.find(x => x.moi) || {}, jePret = !!moi.pret;
    const attendus = g.membres.filter(x => !x.moi && !x.pret && (x.en_ligne || x.hote)), enLigne = g.membres.filter(x => !x.moi && x.en_ligne).length;
    const liste = (xs) => xs.map(x => `<strong>${esc(x.pseudo)}</strong>${x.en_ligne ? "" : " (absent)"}`).join(xs.length === 2 ? " et " : ", ");
    const attente = attendus.length ? `En attente de ${liste(attendus)}.` : !enLigne ? "Aucun autre joueur n'est en ligne dans le salon." : "Tout le monde est prêt : la partie démarre…";
    const libLancer = partie ? "Rejouer" : g.hote ? "Lancer la partie" : "Je suis prêt";
    // Après une partie : « Rejouer 1/3 », comme dans les autres jeux entre amis.
    const prets = g.membres.filter(x => x.pret).length, concernes = g.membres.filter(x => x.moi || x.pret || x.en_ligne || x.hote).length;
    const action = manque ? (g.hote ? `<button class="btn primary btn-large" id="bac-lancer" disabled>${libLancer}</button><p class="small" style="margin:6px 0 0">${manque}</p>`
          : `<p style="margin:0">${manque}</p>`)
      : jePret ? `${partie ? htmlRejouer(libLancer, prets, concernes, true, "") : ""}<p style="margin:${partie ? "8px 0 0" : "0"}" id="bac-attente" role="status"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> <strong>Tu es prêt.</strong> ${attente}</p>
          <p class="small" style="margin:6px 0 0">Reste sur cet écran : la partie démarre dès que tout le monde est prêt.</p>
          <div class="actions" style="margin-top:10px"><button class="btn" id="bac-pas-pret">Annuler</button></div>`
      : `${partie ? htmlRejouer(libLancer, prets, concernes, false, g.hote ? "bac-lancer" : "bac-pret") : `<button class="btn primary btn-large" id="${g.hote ? "bac-lancer" : "bac-pret"}">${libLancer}</button>`}
          <p class="small" id="bac-attente" style="margin:6px 0 0">${g.hote ? "La partie démarre quand les autres joueurs sont prêts aussi : personne ne joue sans les autres. La lettre est tirée au sort devant tout le monde, puis les manches s'enchaînent toutes seules."
            : `La partie démarre quand tout le monde est prêt, <strong>${esc(hoteNom)}</strong> compris.`}</p>`;
    const lancement = enCours ? "" : `<div class="panel" id="bac-manche"><h2>${partie ? "Nouvelle partie" : "La partie"}</h2>
      ${action}
      <p class="small" id="bac-resume" style="margin:8px 0 0;font-weight:800">${resume}</p></div>`;
    // Le même bouton, flottant en bas de l'écran quand le vrai est sorti de la vue (on règle les colonnes, les manches, la durée plus bas).
    const flottant = enCours || manque || jePret ? "" : `<div class="bac-flottant hidden" id="bac-flottant"><button class="btn primary" id="bac-flottant-btn">${libLancer}${partie && prets ? ` <span class="rv-nb">${prets}/${concernes}</span>` : ""}</button></div>`;
    const puce = (c) => `<button type="button" data-col="${c.id}" class="${ids.includes(c.id) ? "on" : ""}" aria-pressed="${ids.includes(c.id) ? "true" : "false"}">${esc(c.nom)}</button>`;
    const vedettes = (B.vedettes || []).map(id => B.categories.find(c => c.id === id)).filter(Boolean);
    const reglages = enCours ? "" : `<div class="panel" id="bac-themes"><h2>Colonnes de la partie</h2>
        <p class="small" style="margin:4px 0 0">La liste est commune : chacun peut ajouter ou retirer une colonne, et tout le monde la voit changer. De ${BAC.MIN_COLONNES} à ${BAC.MAX_COLONNES} colonnes, les mêmes à chaque manche.</p>
        <p class="bac-famille" id="bac-nb-colonnes">Vos colonnes (${cols.length} sur ${BAC.MAX_COLONNES} au plus) : touche pour retirer</p>
        <div class="bac-themes" id="bac-colonnes" data-zone="choisies">${cols.map(c => `<button type="button" data-col="${c.id}" class="on" aria-pressed="true" aria-label="Retirer la colonne ${esc(c.nom)}">${esc(c.nom)} ✕</button>`).join("")}</div>
        <div class="bac-themes"><button type="button" id="bac-hasard">🎲 ${BAC.NB_CATEGORIES} au hasard</button><button type="button" id="bac-classiques">Les ${BAC.colonnes([]).length} classiques</button></div>
        <p class="bac-famille">Les incontournables</p>
        <div class="bac-themes" id="bac-vedettes" data-zone="vedettes">${vedettes.map(puce).join("")}</div>
        <details class="bac-detail" id="bac-plus" ${themesBacOuverts.has("*") ? "open" : ""}><summary>Plus d'idées : ${B.categories.length} colonnes, rangées par thème</summary>
          ${B.themes.map(t => { const cs = B.categories.filter(c => c.theme === t.id), n = cs.filter(c => ids.includes(c.id)).length;
            return `<details class="bac-theme" data-theme="${t.id}" data-zone="t-${t.id}" ${themesBacOuverts.has(t.id) ? "open" : ""}><summary>${t.icone} ${esc(t.nom)} <small>(${cs.length})</small>${n ? `<b>${n}</b>` : ""}</summary><div class="bac-themes">${cs.map(puce).join("")}</div></details>`; }).join("")}</details>
        <p class="bac-famille">Nombre de manches</p>
        ${g.hote ? `<div class="bac-themes" id="bac-choix-manches">${BAC.MANCHES.map(n => `<button type="button" data-manches="${n}" class="${regl.manches === n ? "on" : ""}" aria-pressed="${regl.manches === n ? "true" : "false"}">${n} manches</button>`).join("")}</div>`
          : `<p class="small" style="margin:4px 0 0">${regl.manches} manches, réglées par ${esc(hoteNom)}.</p>`}
        <p class="bac-famille">Durée d'une manche</p>
        ${g.hote ? `<div class="bac-themes" id="bac-choix-duree">${BAC.DUREES.map(d => `<button type="button" data-duree="${d}" class="${regl.duree === d ? "on" : ""}" aria-pressed="${regl.duree === d ? "true" : "false"}">${d} secondes</button>`).join("")}</div>`
          : `<p class="small" style="margin:4px 0 0">${regl.duree} secondes, réglées par ${esc(hoteNom)}.</p>`}</div>`;
    const joueurs = `<div class="panel"><h2>Joueurs</h2>
        ${htmlJoueurs(g.membres, !enCours)}
        <p class="small" style="margin:10px 0 0">« Connecté » : dans le salon en ce moment.</p>
        ${g.membres.length < g.max_membres ? `<details ${salonOuvert.vientDeCreer || g.membres.length < 2 ? "open" : ""} style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:800">Inviter des amis (encore ${pluriel(g.max_membres - g.membres.length, "place")})</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienSalon(g.code)}" aria-label="Lien du salon"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="bac-partager">Partager l'invitation</button></div>
          <p class="small lien-partage hidden" id="bac-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : ""}</div>`;
    // Seul dans le salon, inviter passe avant tout ; ensuite la liste descend sous les réglages.
    const amisDuSalon = zoneAmisSalon("bac-amis", "bac", g);
    // Le code du salon, en grand tant que la partie n'a pas commencé et qu'il reste des places (les chiffres ont une autre couleur que les lettres).
    const cases = String(g.code).split("").map(c => `<span class="${/[0-9]/.test(c) ? "chiffre" : ""}">${esc(c)}</span>`).join(""), aDesChiffres = /[0-9]/.test(g.code);
    const grandCode = !m && nb < g.max_membres;
    const codeSalon = grandCode ? `<div class="bac-codebox" id="bac-codebox"><p class="etiq">Code du salon</p>
        <p class="bac-code" id="bac-code" aria-label="Code du salon : ${esc(String(g.code).split("").join(" "))}">${cases}</p>
        <p class="aide">Donne ce code à tes amis : ils le tapent dans l'onglet Amis, « Rejoindre une partie ».${aDesChiffres ? " Cases bleues : des chiffres." : ""}</p>
        <button class="btn" id="bac-copier-code">Copier le code</button></div>`
      : `<div class="bac-codebox petit" id="bac-codebox"><p class="etiq">Code</p><p class="bac-code" id="bac-code" aria-label="Code du salon : ${esc(String(g.code).split("").join(" "))}">${cases}</p></div>`;
    el.innerHTML = `${mentionVisiteur()}<span class="mode-badge bac">Salon${g.hote ? " · tu es l'hôte" : ""}</span>
      <h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
      ${codeSalon}
      <p class="sous-ecran" id="bac-compteur" style="margin-top:8px">${g.membres.length}/${g.max_membres} joueurs${partie ? ` · ${pluriel(g.manches_jouees, "manche")} jouée${g.manches_jouees > 1 ? "s" : ""} sur ${partie.nb}` : ""}</p>
      ${htmlAPrevenir(g.code)}${suite}${fin}${fin ? classement : ""}${resultats}${fin ? "" : classement}
      ${joueurs}
      ${nb < 2 ? amisDuSalon : ""}
      ${lancement}
      ${reglages}
      ${nb < 2 ? "" : amisDuSalon}
      <div class="actions" style="margin-top:16px"><button class="lien-discret" id="bac-retour">Retour au petit bac</button></div>${flottant}`;
    // Fin de partie : le podium s'ouvre tout seul, une fois par partie et par téléphone ; « Voir le podium » le rouvre.
    // S'il est ouvert, il suit le classement (une réponse contestée peut encore le changer pendant 10 minutes).
    const clePodium = partie && partie.finie && m && g.general.some(x => x.manches) ? g.code + "|" + m.numero : null;
    on("bac-voir-podium", () => ouvrirPodiumBac(g, clePodium));
    if (clePodium && podiumOuvert === clePodium) ouvrirPodiumBac(g, clePodium);
    else if (clePodium && !podiumVu(clePodium) && !document.querySelector("dialog[open]")) {
      noterPodium(clePodium); ouvrirPodiumBac(g, clePodium);
      const premier = g.general.filter(x => x.manches)[0]; if (premier && premier.moi && premier.points > 0) SON.jouer("victoire");
    }
    on("bac-retour", retour);
    on("bac-partager", () => partagerSalon(g)); brancherAPrevenir(() => partagerSalon(g)); monterZoneAmis("bac-amis");
    on("bac-copier-code", async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(g.code); ok = true; } catch (e) {}
      toastNav(ok ? `Code ${g.code} copié.` : `Le code est ${g.code}.`); });
    const redessiner = () => { vueSalon = null; if (etatSalon) { vueSalon = signatureSalon(etatSalon); rendreSalon(etatSalon); } };
    const dd = $("bac-detail"); if (dd) dd.addEventListener("toggle", () => { detailBacOuvert = dd.open; });
    const dp = $("bac-plus"); if (dp) dp.addEventListener("toggle", () => { themesBacOuverts[dp.open ? "add" : "delete"]("*"); });
    el.querySelectorAll("details.bac-theme").forEach(d => d.addEventListener("toggle", () => { themesBacOuverts[d.open ? "add" : "delete"](d.dataset.theme); }));

    // Compte à rebours vers la manche suivante, calé sur l'heure du serveur. À zéro, on redemande l'état sans attendre.
    if (suite) {
      const maj = () => {
        const c = $("bac-suite"), em = etatSalon && etatSalon.manche;
        if (!c || !em || !em.suite_le || ecranCourant !== "bac") { clearInterval(ticSuiteBac); ticSuiteBac = null; return; }
        const reste = Date.parse(em.suite_le) - (Date.now() + decalageBac);
        c.textContent = Math.max(0, Math.ceil(reste / 1000));
        veillerLien(salonOuvert, true, "bac-suite-aide");
        if (reste < -2500 && !salonOuvert.coupe) $("bac-suite-aide").textContent = "Il faut 2 joueurs en ligne : elle partira dès qu'un autre joueur revient.";
        if (reste <= 0 && Date.now() - dernierForcageBac > 900) { dernierForcageBac = Date.now(); rafraichirSalon(); }
      };
      maj(); ticSuiteBac = setInterval(maj, 250);
    }

    // Contester ou accorder une réponse : un toucher, retour immédiat, puis le serveur recompte les points de la manche.
    el.querySelectorAll(".bac-vote button.mot").forEach(b => b.addEventListener("click", async () => {
      const li = b.closest("li"), note = Number(b.dataset.note), horsLettre = b.dataset.hl === "1", jeton = b.dataset.jeton;
      b.disabled = true; li.classList.toggle("conteste-moi", !horsLettre && note === 0); li.classList.toggle("accorde-moi", horsLettre && note === 1);
      let r = null;
      try { r = await API.rpc("b_voter", { p_code: g.code, p_joueur: joueurDefi(), p_numero: m.numero, p_jeton: jeton, p_note: note }); } catch (e) { toastNav("Connexion impossible."); }
      if (r && !r.ok) toastNav(r.raison === "trop_tard" ? "Trop tard : cette manche ne peut plus être contestée." : "Impossible pour cette réponse.");
      vueSalon = null; await rafraichirSalon();
      const f = Array.from(el.querySelectorAll(".bac-vote button.mot")).find(x => x.dataset.jeton === jeton); if (f) f.focus({ preventScroll: true });
    }));

    // Un réglage part au serveur, qui rend la liste commune à jour ; les autres joueurs la reçoivent à leur prochaine mise à jour.
    const regler = async (params, cible) => {
      let r = null;
      try { r = await API.rpc("b_reglages", Object.assign({ p_code: g.code, p_joueur: joueurDefi(), p_theme: null, p_actif: null, p_duree: null, p_manches: null }, params)); } catch (e) {}
      if (!salonOuvert || salonOuvert.code !== g.code || !etatSalon) return;
      if (r && r.ok) etatSalon.reglages = r.reglages;
      else toastNav({ pas_hote: "Seul l'hôte règle la durée et le nombre de manches.", trop_de_themes: `${BAC.MAX_COLONNES} colonnes au plus : retires-en une d'abord.` }[r && r.raison] || "Réglage non enregistré : vérifie ta connexion.");
      if (etatSalon.manche && etatSalon.manche.phase !== "terminee") return;   // une manche a démarré entre-temps : rien à redessiner ici
      redessiner(); const f = cible && el.querySelector(cible); if (f) f.focus({ preventScroll: true });
    };
    // La liste enregistrée est vide tant que personne n'a rien changé : les colonnes classiques sont alors affichées comme
    // cochées. Au premier changement, on envoie donc la liste entière ; ensuite, une colonne à la fois.
    const listeEntiere = (liste) => liste.length ? liste.join(",") + (liste.length === 1 ? "," : "") : "";
    el.querySelectorAll("#bac-themes [data-col]").forEach(b => b.addEventListener("click", () => {
      const r0 = (etatSalon && etatSalon.reglages) || regl, actuelles = BAC.colonnes(r0.themes).map(c => c.id), id = b.dataset.col, actif = !actuelles.includes(id);
      if (actif && actuelles.length >= BAC.MAX_COLONNES) return toastNav(`${BAC.MAX_COLONNES} colonnes au plus : retires-en une d'abord.`);
      const zone = (b.closest("[data-zone]") || {}).dataset, cible = actif && zone ? `[data-zone="${zone.zone}"] [data-col="${id}"]` : `#bac-themes [data-col="${id}"]`;
      el.querySelectorAll(`#bac-themes [data-col="${id}"]`).forEach(x => { x.disabled = true; });
      const vide = !(r0.themes || []).some(x => B.categories.some(c => c.id === x));
      regler(vide ? { p_theme: listeEntiere(actif ? actuelles.concat(id) : actuelles.filter(x => x !== id)) } : { p_theme: id, p_actif: actif }, cible); }));
    on("bac-hasard", () => regler({ p_theme: listeEntiere(BAC.tirerManche({}).categories.map(c => c.id)) }, "#bac-hasard"));
    on("bac-classiques", () => regler({ p_theme: "" }, "#bac-classiques"));
    el.querySelectorAll("#bac-choix-manches button").forEach(b => b.addEventListener("click", () => regler({ p_manches: Number(b.dataset.manches) }, `#bac-choix-manches [data-manches="${b.dataset.manches}"]`)));
    el.querySelectorAll("#bac-choix-duree button").forEach(b => b.addEventListener("click", () => regler({ p_duree: Number(b.dataset.duree) }, `#bac-choix-duree [data-duree="${b.dataset.duree}"]`)));
    // Dire qu'on est prêt (ou se raviser). Pour l'hôte, c'est « Lancer la partie » : elle part dès que les autres sont prêts aussi.
    const direPret = async (oui) => {
      el.querySelectorAll("#bac-lancer, #bac-pret, #bac-pas-pret, #bac-flottant-btn").forEach(b => { b.disabled = true; });
      let r = null;
      try { r = await API.rpc("b_pret", { p_code: g.code, p_joueur: joueurDefi(), p_pret: oui }); } catch (e) {}
      if (!r || !r.ok) toastNav("Connexion impossible : réessaie.");
      else if (oui && attendus.length) toastNav(`Tu es prêt. En attente de ${attendus.map(x => x.pseudo).join(", ")}.`);
      vueSalon = null; await rafraichirSalon();
    };
    if (enCours) on("bac-lancer", async () => { $("bac-lancer").disabled = true; await lancerBac(g); vueSalon = null; rafraichirSalon(); });   // manche suivante sans attendre
    else on("bac-lancer", () => direPret(true));
    on("bac-pret", () => direPret(true));
    on("bac-pas-pret", () => direPret(false));
    on("bac-flottant-btn", () => direPret(true));
    // Le bouton flottant n'apparaît que lorsque le vrai bouton n'est plus à l'écran.
    if (obsBac) { obsBac.disconnect(); obsBac = null; }
    const vrai = $("bac-lancer") || $("bac-pret"), flot = $("bac-flottant");
    if (flot && vrai && "IntersectionObserver" in window) {
      obsBac = new IntersectionObserver((es) => { const f = $("bac-flottant"); if (f) f.classList.toggle("hidden", es[es.length - 1].isIntersecting); });
      obsBac.observe(vrai);
    }
    brancherCopie(el);
  }

  const partagerSalon = (g) => inviterParMessage("bac", pseudoInvit(), g.code, lienSalon(g.code), "bac-copie-ok");

  // ---------- Entraînement solo : 60 secondes, personne pour valider (seule la lettre est contrôlée) ----------
  function lancerBacSolo() {
    arreterBac(); salonOuvert = null;
    const eb = BAC.lire(profilDefi()), tirage = BAC.tirerManche({ deja: eb.solo.deja }), lettre = BAC.tirerLettre(tirage.lettres, eb.solo.lettres);
    const s = soloBac = { lettre, categories: tirage.categories, reponses: [], final: false, duree: 60, fin: 0, depart: null };
    BAC.noterLettreSolo(profilDefi(), lettre);   // notée dès le tirage : même une partie abandonnée ne fera pas retomber cette lettre
    journalBac("solo_debut", {});
    barreBac(true);
    $("ecran-bac").innerHTML = `<span class="mode-badge bac">Petit bac · entraînement</span><div class="panel"><h2>Entraînement</h2>
      ${htmlRouletteBac(lettresBarreesBac(eb.solo.lettres, lettre), "à l'entraînement")}<p class="small" style="text-align:center">La lettre, puis ${tirage.categories.length} catégories et ${s.duree} secondes : prépare tes pouces.</p></div>${HTML_QUITTER_BAC}`;
    $("bac-quitter").addEventListener("click", () => demanderQuitter());
    window.scrollTo(0, 0);
    lancerRouletteBac({ lettre: () => lettre, arret: Date.now() + 2600 });
    s.depart = setTimeout(() => { // la lettre reste une seconde à l'écran, puis le chrono part
      s.depart = null; if (soloBac !== s || ecranCourant !== "bac") return;
      arreterRouletteBac(); s.fin = Date.now() + s.duree * 1000;
      const o = { lettre, categories: s.categories, reponses: [], bouton: "J'ai fini", stop: false };
      $("ecran-bac").innerHTML = `<span class="mode-badge bac">Petit bac · entraînement</span>${htmlCopieBac(o)}${HTML_QUITTER_BAC}`;
      $("bac-quitter").addEventListener("click", () => demanderQuitter());
      brancherCopieBac(o, s, finirBacSolo);
      window.scrollTo(0, 0);
      lancerTicBac();
    }, 3600);
  }
  function finirBacSolo() {
    const s = soloBac; if (!s || s.final) return;
    s.final = true; clearInterval(ticBac); ticBac = null; fermerConfirmation();
    const lignes = s.categories.map((c, i) => { const v = String(s.reponses[i] || "").trim(); return { nom: c.nom, v, ok: BAC.commence(v, s.lettre) }; });
    const score = lignes.filter(l => l.ok).length, res = BAC.enregistrerSolo(profilDefi(), { score, lettre: s.lettre, ids: s.categories.map(c => c.id) });
    journalBac("solo_fin", { score });
    barreBac(false);
    $("ecran-bac").innerHTML = `<span class="mode-badge bac">Petit bac · entraînement</span>
      <div class="panel" style="margin-top:8px"><h2>${score}/${s.categories.length} avec la lettre ${s.lettre}</h2>
        <p class="small">${res.record && score ? "Nouveau record. " : ""}En solo, personne ne valide tes réponses : seule la première lettre est contrôlée (une lettre seule ne compte pas).</p>
        <div class="bac-vote"><ul>${lignes.map(l => `<li class="${l.ok ? "" : "nul"}"><div class="txt"><span class="qui">${esc(l.nom)}</span><span class="rep">${l.v ? esc(l.v) : "—"}</span></div><span class="pts${l.ok ? "" : " zero"}">${l.ok ? "✓" : "✗"}</span></li>`).join("")}</ul></div>
        ${xpSeul("bac", s, res.record && score)}<div class="actions-fin"><button class="btn primary btn-large" id="bac-rejouer">Rejouer</button>${rangFin("bac-vers-salon", "Jouer à plusieurs")}</div></div>`;
    $("bac-rejouer").addEventListener("click", lancerBacSolo);
    $("bac-vers-salon").addEventListener("click", () => { soloBac = null; ouvrirBac(); });
    brancherNav($("ecran-bac"));
    window.scrollTo(0, 0);
  }
