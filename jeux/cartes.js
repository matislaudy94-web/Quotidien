// Ultimo : ce que le joueur voit et touche. Chargé à la demande par index.html (« Jeux chargés à la demande »), dont il partage les noms.
"use strict";

  const lienSalonDc = (code) => location.origin + location.pathname + "?cartes=" + code;
  const mentionVisiteurDc = () => visiteurCartes ? `<p class="visiteur-defi">Quotidien est un jeu de mots en cours de test. Ici, tu joues seulement à Ultimo.</p>` : "";
  const RYTHME_DC = DCX ? DCX.RYTHME : {};   // vitesse de la partie : tout se règle dans cartes.js (et _dc_duree côté serveur)
  const COUL_SIEGE_DC = [["#ff8585", "#c94a4a"], ["#6fd96b", "#2f9a35"], ["#ffd23f", "#c99a00"], ["#5cb6f7", "#2273b8"], ["#d08af5", "#8d45b8"], ["#ffab5c", "#d27321"]];
  function arreterCartes() { clearTimeout(sondeDc); sondeDc = null; clearInterval(ticDc); ticDc = null; if (partieDc) clearTimeout(partieDc.minuterie); partieDc = null; salonDc = null; etatSalonDc = null; vueDc = null; if (tchatDc) clearTimeout(tchatDc.minuterie); tchatDc = null; }

  // ---------- Le dessin des cartes : quatre familles maison (Soleil, Vague, Trèfle, Lune) ----------
  // Tout est dessiné ici, en SVG : aucune image, et rien qui reprenne les cartes d'un jeu du commerce.
  const FAM_DC = [["#f28c1e", "#a85500"], ["#2b87d9", "#17599c"], ["#2fa866", "#1b7343"], ["#8b55d4", "#5c32a3"]];
  const SYMB_DC = [   // dans une case de 24 × 24
    `<circle cx="12" cy="12" r="5"/><path d="M12 1.6v3M12 19.4v3M1.6 12h3M19.4 12h3M4.6 4.6l2.2 2.2M17.2 17.2l2.2 2.2M4.6 19.4l2.2-2.2M17.2 6.8l2.2-2.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
    `<path d="M2 9.5q2.5-5 5 0t5 0t5 0t5 0M2 16.5q2.5-5 5 0t5 0t5 0t5 0" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`,
    `<circle cx="12" cy="7" r="4.4"/><circle cx="7.2" cy="13.6" r="4.4"/><circle cx="16.8" cy="13.6" r="4.4"/><path d="M12 12l-2.2 10h4.4z"/>`,
    `<path d="M15.8 2.6a9.6 9.6 0 1 0 5.6 14.2a7.6 7.6 0 0 1-5.6-14.2z"/>`];
  const symbDc = (f, x, y, k, coul) => `<g transform="translate(${x} ${y}) scale(${k})" fill="${coul}" color="${coul}">${SYMB_DC[f]}</g>`;
  const svgSymbDc = (f, coul) => `<svg viewBox="0 0 24 24" aria-hidden="true">${symbDc(f, 0, 0, 1, coul || "#fff")}</svg>`;
  // Blocage : un cadenas. Demi-tour : une flèche qui fait demi-tour. trou : la couleur du fond, pour la serrure.
  const iconeDc = (v, x, y, k, coul, trou) => `<g transform="translate(${x} ${y}) scale(${k})" fill="${coul}" color="${coul}">${v === 10
    ? `<rect x="5" y="10.5" width="14" height="10.5" rx="2.6"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="15.6" r="1.8" fill="${trou}"/>`
    : `<path d="M7 21V10.5a5 5 0 0 1 10 0V17" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M12.4 13.6L17 18.6l4.6-5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`}</g>`;
  // Face d'une carte : un liseré crème, un fond en dégradé de la couleur de la famille, un médaillon crème dont la forme
  // est celle de la famille (soleil rayonnant, vague, trèfle, pleine lune) : on reconnaît la famille sans la couleur.
  // La valeur est au centre et dans deux coins opposés (lisible quelle que soit la façon de tenir la main).
  const DEG_DC = [["#ffb938", "#f07c00"], ["#45a3f7", "#1263c4"], ["#3fce7d", "#12924a"], ["#ab78f8", "#6732c9"]], VIF_DC = ["#f58a00", "#1873d6", "#17a257", "#7a41dc"], ENCRE_DC = "#22184f";
  const fondDc = (id, coul) => `fill="url(#${id}) ${coul}"`;   // la couleur unie sert si les dégradés ne sont pas dans la page
  // Les dégradés sont déclarés une seule fois dans la page, et utilisés par toutes les cartes.
  document.body.insertAdjacentHTML("beforeend", `<svg id="dc-defs" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden"><defs>
    ${DEG_DC.map((g, f) => `<linearGradient id="dc-g${f}" x1="0" y1="0" x2=".45" y2="1"><stop offset="0" stop-color="${g[0]}"/><stop offset="1" stop-color="${g[1]}"/></linearGradient>`).join("")}
    <linearGradient id="dc-gj" x1="0" y1="0" x2=".45" y2="1"><stop offset="0" stop-color="#43309c"/><stop offset="1" stop-color="#170f3c"/></linearGradient>
    <linearGradient id="dc-gd" x1="0" y1="0" x2=".45" y2="1"><stop offset="0" stop-color="#6a52e0"/><stop offset="1" stop-color="#372398"/></linearGradient></defs></svg>`);
  const RAYONS_DC = Array.from({ length: 28 }, (_, i) => { const a = Math.PI * i / 14, r = i % 2 ? 15.4 : 18.9; return (30 + r * Math.sin(a)).toFixed(1) + "," + (42 - r * Math.cos(a)).toFixed(1); }).join(" ");
  const MEDAILLON_DC = [
    `<polygon points="${RAYONS_DC}"/>`,
    `<path d="M13.4 33.4q4.15-5.2 8.3 0t8.3 0t8.3 0t8.3 0V48.2a9 9 0 0 1-9 9H22.4a9 9 0 0 1-9-9z"/>`,   // un bassin, la surface en vagues
    `<circle cx="30" cy="31.8" r="10.5"/><circle cx="21.2" cy="46.4" r="10.5"/><circle cx="38.8" cy="46.4" r="10.5"/><circle cx="30" cy="42" r="8"/>`,
    `<circle cx="30" cy="42" r="17.8"/>`];
  const CENTRE_DC = [42, 45, 42.6, 42], CORPS_DC = [33, 31, 30, 34];   // par famille : hauteur du centre du médaillon, taille du chiffre
  const etoileDc = (x, y, r, coul) => `<path d="M${x} ${y - r}l${r * .28} ${r * .72}l${r * .72} ${r * .28}l-${r * .72} ${r * .28}l-${r * .28} ${r * .72}l-${r * .28}-${r * .72}l-${r * .72}-${r * .28}l${r * .72}-${r * .28}z" fill="${coul}"/>`;
  const CADRE_DC = `<rect x="1" y="1" width="58" height="82" rx="8.5" fill="#fffdf6" stroke="#22184f" stroke-width="1.5"/>`, REFLET_DC = `<path d="M4 34V10.2A6.2 6.2 0 0 1 10.2 4h39.6A6.2 6.2 0 0 1 56 10.2V17Q29 17.5 4 34z" fill="#fff" opacity=".14"/>`;
  const DOS_DC = `<svg viewBox="0 0 60 84" aria-hidden="true">${CADRE_DC}<rect x="4" y="4" width="52" height="76" rx="6.2" ${fondDc("dc-gd", "#4a36b8")}/>
    <path d="M4 25L25 4M4 46L46 4M4 67L56 15M12 80L56 36M33 80L56 57M56 25L35 4M56 46L14 4M56 67L4 15M48 80L4 36M27 80L4 57" stroke="#fff8ea" stroke-opacity=".17" stroke-width="1.3"/>
    <rect x="7" y="7" width="46" height="70" rx="4" fill="none" stroke="#fff8ea" stroke-opacity=".5" stroke-width="1.1"/>
    <circle cx="30" cy="43.4" r="13.4" fill="#22184f" opacity=".3"/><circle cx="30" cy="42" r="13.4" fill="#fff8ea"/><circle cx="30" cy="42" r="10.6" fill="none" stroke="#4a36b8" stroke-opacity=".35" stroke-width="1"/>
    <text x="30" y="48.8" text-anchor="middle" font-size="19" fill="#4a36b8">Q</text>${REFLET_DC}</svg>`;
  // c : numéro de la carte (0 à 107) ; null pour un dos.
  function svgCarteDc(c) {
    if (c == null) return DOS_DC;
    const v = DCX.valeur(c), f = DCX.famille(c);
    if (v >= 13) {
      // Joker : quatre tuiles aux couleurs des familles autour d'une pastille (une étoile, ou « +4 »).
      const tuile = (g, x, y) => `<rect x="-6.6" y="-6.6" width="13.2" height="13.2" rx="3.2" transform="translate(${x} ${y}) rotate(45)" ${fondDc("dc-g" + g, FAM_DC[g][0])} stroke="#fff8ea" stroke-opacity=".55" stroke-width=".9"/>${symbDc(g, x - 4.8, y - 4.8, .4, "#fff8ea")}`;
      const coin = v === 14 ? `<text x="11.6" y="16.4" text-anchor="middle" font-size="10.5" fill="#fff8ea">+4</text>` : etoileDc(11.2, 12.6, 5.2, "#fff8ea");
      return `<svg viewBox="0 0 60 84" aria-hidden="true">${CADRE_DC}<rect x="4" y="4" width="52" height="76" rx="6.2" ${fondDc("dc-gj", "#22184f")}/>
        ${etoileDc(47, 14, 2.4, "#ffffff55")}${etoileDc(12, 69, 2.2, "#ffffff55")}${etoileDc(50, 30, 1.5, "#ffffff44")}${etoileDc(9, 53, 1.5, "#ffffff44")}
        ${tuile(0, 30, 26.6)}${tuile(1, 45.4, 42)}${tuile(2, 30, 57.4)}${tuile(3, 14.6, 42)}
        <circle cx="30" cy="42.9" r="8.6" fill="#0d0828" opacity=".45"/><circle cx="30" cy="42" r="8.6" fill="#fff8ea"/>
        ${v === 14 ? `<text x="30" y="45.7" text-anchor="middle" font-size="10.4" fill="#22184f">+4</text>` : etoileDc(30, 42, 6.6, "#22184f")}
        ${coin}<g transform="rotate(180 30 42)">${coin}</g>${REFLET_DC}</svg>`;
    }
    // Carte de famille : couleur pleine et vive, grand médaillon crème, valeur en gros dans la couleur de la famille avec
    // une ombre portée à l'encre ; dans les coins, la valeur en crème (ombrée aussi) et le symbole de la famille.
    const vif = VIF_DC[f], clair = DEG_DC[f][0], bas = DEG_DC[f][1], cy = CENTRE_DC[f], corps = CORPS_DC[f], ligne = (cy + corps * .345).toFixed(1);
    const ombre = (dx, dy, contenu) => `<g transform="translate(${dx} ${dy})">${contenu(ENCRE_DC)}</g>${contenu(null)}`;   // le même dessin, deux fois : l'ombre puis la couleur
    const coin = ombre(.8, .9, (o) => (v <= 9 ? `<text x="11.4" y="18" text-anchor="middle" font-size="15" fill="${o || "#fff8ea"}">${v}</text>${v === 6 || v === 9 ? `<rect x="7.6" y="19.5" width="7.6" height="1.5" rx=".75" fill="${o || "#fff8ea"}"/>` : ""}`
      : v === 12 ? `<text x="12.6" y="17.2" text-anchor="middle" font-size="12" fill="${o || "#fff8ea"}">+2</text>` : iconeDc(v, 4.8, 5, .56, o || "#fff8ea", o ? ENCRE_DC : bas))) + symbDc(f, 7.6, 22.4, .32, "#fff8ea");
    const centre = ombre(1.5, 1.7, (o) => v <= 9 ? `<text x="30" y="${ligne}" text-anchor="middle" font-size="${corps}" fill="${o || vif}">${v}</text>`
      : v === 12 ? `<text x="30" y="${(cy + 7.4).toFixed(1)}" text-anchor="middle" font-size="21" fill="${o || vif}">+2</text>` : iconeDc(v, 16.2, cy - 14.4, 1.15, o || vif, "#fff8ea"));
    const decor = f === 3 ? `${etoileDc(47.5, 14.5, 2.6, "#fff8ea")}${etoileDc(12.5, 69.5, 2.6, "#fff8ea")}<circle cx="18" cy="31.6" r="2.4" fill="${clair}" opacity=".3"/><circle cx="43" cy="53.4" r="1.9" fill="${clair}" opacity=".3"/>`
      : f === 0 ? `<circle cx="30" cy="42" r="14.6" fill="none" stroke="${clair}" stroke-opacity=".4" stroke-width="1"/>` : "";
    return `<svg viewBox="0 0 60 84" aria-hidden="true">${CADRE_DC}<rect x="4" y="4" width="52" height="76" rx="6.2" ${fondDc("dc-g" + f, FAM_DC[f][0])}/>
      <g transform="translate(30 ${cy}) scale(1.13) translate(-30 ${-cy})"><g fill="${ENCRE_DC}" opacity=".32" transform="translate(.9 1.5)">${MEDAILLON_DC[f]}</g><g fill="#fff8ea">${MEDAILLON_DC[f]}</g></g>${decor}${centre}
      ${coin}<g transform="rotate(180 30 42)">${coin}</g>${REFLET_DC}</svg>`;
  }
  const htmlCarteDc = (c, classe) => `<span class="dc-carte${classe ? " " + classe : ""}">${svgCarteDc(c)}</span>`;
  const nomValeurDc = (v) => v <= 9 ? String(v) : DCX.NOMS[v];
  // « le 7 de Lune », « le +2 de Vague », « un Joker »
  const laCarteDc = (c) => DCX.valeur(c) >= 13 ? `un ${DCX.nomCarte(c)}` : `le ${DCX.nomCarte(c)}`;
  const triMainDc = (main) => main.slice().sort((a, b) => DCX.famille(a) - DCX.famille(b) || DCX.valeur(a) - DCX.valeur(b) || a - b);

  // ---------- Règles au choix : manches à gagner, cartes par joueur, variantes ----------
  const VARIANTES_DC = [["cumul", "Cumul des +2 et des +4", "Un +2 se pose sur un +2, un +4 sur un +4 : le premier qui ne peut pas renchérir pioche le tout."],
    ["pioche", "Piocher jusqu'à pouvoir jouer", "Sans carte à poser, on pioche jusqu'à en tirer une qui se pose. Les manches sont plus longues."],
    ["sept", "Le 7 échange, le 0 fait tourner", "Un 7 : tu échanges ta main avec le joueur de ton choix. Un 0 : chaque main passe au joueur suivant."],
    ["annonce", "« Ultimo ! » et « Contre ! »", "Dis « Ultimo ! » quand il ne te reste qu'une carte. Si tu oublies, le premier qui dit « Contre ! » te fait piocher 2 cartes."]];
  const choixDc = (nom, valeurs, courant, lib) => `<div class="bac-themes" data-reglage="${nom}">${valeurs.map(v => `<button type="button" data-v="${v}" class="${v === courant ? "on" : ""}" aria-pressed="${v === courant ? "true" : "false"}">${lib(v)}</button>`).join("")}</div>`;
  const htmlReglesDc = (r) => `<p class="bac-famille">Manches à gagner pour remporter la partie</p>${choixDc("but", [1, 3, 5, 10], r.but, v => v)}
    <p class="bac-famille">Cartes par joueur</p>${choixDc("main", [5, 7, 9], r.main, v => v)}
    <p class="bac-famille">Variantes</p><div class="dc-variantes">${VARIANTES_DC.map(([k, titre, texte]) => `<button type="button" data-variante="${k}" class="${r[k] ? "on" : ""}" aria-pressed="${r[k] ? "true" : "false"}"><span><b>${titre}</b><small>${texte}</small></span></button>`).join("")}</div>`;
  // Branche les réglages dessinés par htmlReglesDc : changer(regles modifiées) est appelée à chaque geste.
  function brancherReglesDc(zone, lire, changer) {
    zone.querySelectorAll("[data-reglage=but] button, [data-reglage=main] button").forEach(b => b.addEventListener("click", () => changer(Object.assign({}, lire(), { [b.parentNode.dataset.reglage]: Number(b.dataset.v) }))));
    zone.querySelectorAll("[data-variante]").forEach(b => b.addEventListener("click", () => { const r = lire(); changer(Object.assign({}, r, { [b.dataset.variante]: !r[b.dataset.variante] })); }));
  }
  const resumeReglesDc = (r) => `<ul class="dc-resume"><li>${r.but === 1 ? "Une seule manche" : `Premier à ${r.but} manches`}</li><li>${r.main} cartes</li>${r.cumul ? "<li>Cumul +2 / +4</li>" : ""}${r.pioche ? "<li>Pioche jusqu'à jouer</li>" : ""}${r.sept ? "<li>7 échange · 0 tourne</li>" : ""}${r.annonce ? "" : "<li>Sans annonce</li>"}</ul>`;
  const nomRobotDc = (pris) => CHX && CHX.nomRobot ? CHX.nomRobot(Math.random, pris) : "Robot " + (pris.length + 1);

  // depuisAmis : vrai ou faux quand on arrive d'un onglet ; sinon (retour d'une table, d'une partie) l'onglet ne change pas.
  function ouvrirCartes(depuisAmis) {
    if (typeof depuisAmis === "boolean") cartesDepuisAmis = depuisAmis;
    quitterJeuPrincipal(); arreterCartes();
    if (!dcOuvertTrace) { dcOuvertTrace = true; journalDc("ouverture", {}); }
    afficherEcran("cartes"); rendreCartesAccueil();
    if (amis.profil) { pouls(); planifierPouls(); }
  }

  function rendreCartesAccueil(ouvert) {
    const ec = DCX.lire(profilDefi()), el = $("ecran-cartes"), r = ec.regles;
    barreBac(false);
    el.innerHTML = `${mentionVisiteurDc()}
      <span class="mode-badge cartes">Ultimo</span><h2 class="titre-ecran" style="margin-top:4px">Pose tout, et crie « Ultimo ! »</h2>${boutonRegles("cartes")}
      <div class="dc-apercu" aria-hidden="true">${[[7, -2], [45, -1], [104, 0], [71, 1], [84, 2]].map(([c, i]) => `<span class="dc-carte" style="--i:${i}">${svgCarteDc(c)}</span>`).join("")}</div>
      <div class="panel"><ul class="regles-defi">
        <li>À ton tour, pose une carte de la <strong>même famille</strong> (Soleil, Vague, Trèfle, Lune) ou de la <strong>même valeur</strong> que celle du dessus. Un joker se pose toujours.</li>
        <li>Rien à poser ? <strong>Pioche</strong> une carte : si elle se pose, tu peux la jouer tout de suite.</li>
        <li>Quand il ne te reste qu'une carte, annonce-la : <strong>« Ultimo ! »</strong>. Oublié ? Dis-le vite : tant que personne n'a rejoué, n'importe qui peut dire <strong>« Contre ! »</strong> et te faire piocher 2 cartes.</li>
        <li>Le premier qui n'a <strong>plus de carte</strong> gagne la manche. Le premier à <strong>${r.but === 1 ? "1 manche" : r.but + " manches"}</strong> gagne la partie.</li></ul>
        <details><summary class="small" style="cursor:pointer;font-weight:800;min-height:44px;display:flex;align-items:center">Les cartes spéciales</summary>
          <div class="dc-legende"><span class="paire">${htmlCarteDc(19)}</span><p><strong>Blocage</strong> : le joueur suivant passe son tour.</p>
            <span class="paire">${htmlCarteDc(46)}</span><p><strong>Demi-tour</strong> : le sens du jeu change. À deux, tu rejoues.</p>
            <span class="paire">${htmlCarteDc(73)}</span><p><strong>+2</strong> : le joueur suivant pioche 2 cartes et passe son tour.</p>
            <span class="paire">${htmlCarteDc(100)}</span><p><strong>Joker</strong> : tu choisis la famille demandée.</p>
            <span class="paire">${htmlCarteDc(104)}</span><p><strong>Joker +4</strong> : tu choisis la famille, et le suivant pioche 4 cartes et passe son tour.</p></div></details>
        <div class="actions-fin">${ec.solo ? `<button class="btn primary btn-large" id="dc-reprendre">Reprendre ma partie</button><button class="btn btn-large" id="dc-solo">Nouvelle partie rapide</button>` : `<button class="btn primary btn-large" id="dc-solo">Partie rapide</button>`}
        <div class="rang"><button class="btn" id="dc-creer">Créer une table</button><button class="btn" id="dc-rejoindre">Rejoindre une table</button></div></div>
        <details id="dc-reglages" ${ouvert ? "open" : ""} style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:800;min-height:44px;display:flex;align-items:center">Partie rapide : ${pluriel(ec.adversaires, "adversaire")}, ${r.but === 1 ? "1 manche" : r.but + " manches"} à gagner · choisir les règles</summary>
          <p class="bac-famille">Adversaires (des robots 🤖)</p>${choixDc("adversaires", [1, 2, 3, 4, 5], ec.adversaires, v => v)}${htmlReglesDc(r)}</details>
        <p class="small" style="margin:8px 0 0">Partie rapide : toi contre 1 à 5 robots, tout de suite. Table entre amis : jusqu'à 6 joueurs chacun sur son téléphone, des robots complètent la table.</p></div>
      <div id="dc-form"></div>
      ${amisActif() ? `<div class="panel" id="dc-amis" data-jeu="cartes" data-salon="">${htmlAmisEnLigne("")}</div>` : ""}
      ${ec.salons.length ? `<div class="panel"><h2>Mes tables</h2>${ec.salons.slice(0, 6).map(x => `<div class="actions" style="justify-content:space-between;align-items:center;margin:6px 0;flex-wrap:nowrap"><span><strong>${esc(x.titre || x.code)}</strong> <span class="small">· ${esc(x.code)}</span></span><button class="btn" data-salon-dc="${esc(x.code)}">Ouvrir</button></div>`).join("")}</div>` : ""}
      <div class="carte-xp"><div class="ligne"><div class="niv">${ec.parties ? `${ec.victoires} <small>victoire${ec.victoires > 1 ? "s" : ""}</small>` : "– <small>pas encore de partie</small>"}</div><div class="xp-txt">Parties rapides</div></div>
        <div class="sous">${ec.parties ? `sur ${pluriel(ec.parties, "partie")} terminée${ec.parties > 1 ? "s" : ""} · ${pluriel(ec.manches, "manche")} gagnée${ec.manches > 1 ? "s" : ""}` : "Pas de trophée ici : juste le plaisir de poser sa dernière carte avant les autres."}</div></div>`;
    $("dc-solo").addEventListener("click", () => lancerSoloDc(false));
    const rep = $("dc-reprendre"); if (rep) rep.addEventListener("click", () => lancerSoloDc(true));
    $("dc-creer").addEventListener("click", () => formulaireSalonDc("creer"));
    $("dc-rejoindre").addEventListener("click", () => formulaireSalonDc("rejoindre"));
    el.querySelectorAll("[data-reglage=adversaires] button").forEach(b => b.addEventListener("click", () => { DCX.reglages(profilDefi(), { adversaires: Number(b.dataset.v) }); rendreCartesAccueil(true); }));
    brancherReglesDc($("dc-reglages"), () => DCX.lire(profilDefi()).regles, (regles) => { DCX.reglages(profilDefi(), { regles }); rendreCartesAccueil(true); });
    el.querySelectorAll("[data-salon-dc]").forEach(b => b.addEventListener("click", () => ouvrirSalonDc(b.dataset.salonDc)));
    const za = $("dc-amis"); if (za) brancherAmisEnLigne(za);
    brancherNav(el);
  }

  function formulaireSalonDc(type) {
    const zone = $("dc-form");
    zone.innerHTML = `<div class="panel"><h2>${type === "creer" ? "Créer une table" : "Rejoindre une table"}</h2>
      <form id="dc-form-salon">
        ${type === "creer" ? `<label class="small" for="dc-champ-nom">Nom de la table</label><input class="champ" id="dc-champ-nom" maxlength="16" placeholder="Ex. Les cousins" style="margin-bottom:10px">`
          : `<label class="small" for="dc-champ-code">Code de la table (6 caractères)</label><input class="champ" id="dc-champ-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Ex. 4C59K7" style="margin-bottom:10px;text-transform:uppercase" required>`}
        <label class="small" for="dc-champ-pseudo">Ton pseudo (visible par les joueurs de la table)</label>
        <input class="champ" id="dc-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
        <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">${type === "creer" ? "Créer la table" : "Rejoindre"}</button></div>
        <p class="small" id="dc-err" style="color:#c0392b"></p></form></div>`;
    zone.scrollIntoView({ behavior: "smooth", block: "center" });
    $("dc-form-salon").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const pseudo = pseudoPropre($("dc-champ-pseudo").value);
      if (!pseudo) { $("dc-err").textContent = "Choisis un pseudo."; return; }
      store.set("quotidien_pseudo", pseudo);
      const bt = ev.target.querySelector("button"); bt.disabled = true; bt.textContent = "Un instant…";
      try {
        if (type === "creer") {
          const r = await API.rpc("dc_creer", { p_joueur: joueurDefi(), p_pseudo: pseudo, p_nom: ($("dc-champ-nom").value || "").trim() });
          if (!r || !r.ok) throw new Error(RAISONS_DC[r && r.raison] || "Création impossible.");
          journalDc("salon_cree", {}); assurerProfilAmis(pseudo);
          return ouvrirSalonDc(r.code, true);
        }
        const code = ($("dc-champ-code").value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        const r = await API.rpc("dc_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo });
        if (!r || !r.ok) throw new Error(RAISONS_DC[r && r.raison] || "Impossible de rejoindre cette table.");
        if (!r.deja) journalDc("salon_rejoint", {});
        assurerProfilAmis(pseudo);
        ouvrirSalonDc(code);
      } catch (e) { $("dc-err").textContent = e.message && !/fetch|abort|network/i.test(e.message) ? e.message : "Connexion impossible. Vérifie ta connexion puis réessaie."; bt.disabled = false; bt.textContent = type === "creer" ? "Créer la table" : "Rejoindre"; }
    });
  }
  // Invitation d'un ami acceptée : on entre à la table avec le pseudo du profil, sans formulaire.
  async function rejoindreSalonDc(code) {
    const pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo"));
    if (pseudo) { try { const r = await API.rpc("dc_rejoindre", { p_code: code, p_joueur: joueurDefi(), p_pseudo: pseudo }); if (r && r.ok && !r.deja) journalDc("salon_rejoint", { par: "invitation" }); } catch (e) {} }
    ouvrirSalonDc(code);
  }

  async function ouvrirSalonDc(code, vientDeCreer) {
    cartesDepuisAmis = true;
    quitterJeuPrincipal(); arreterCartes();
    afficherEcran("cartes");
    salonDc = { code: String(code).toUpperCase(), vientDeCreer: !!vientDeCreer, total: 4, regles: DCX.lire(profilDefi()).regles, voirAttente: 0 };
    tchatDc = { code: salonDc.code, messages: [], dernier: 0, pret: false, charge: false, envoi: false, brouillon: "", minuterie: null };
    $("ecran-cartes").innerHTML = `<span class="mode-badge cartes">Table</span><div class="panel"><span class="spin" aria-hidden="true"></span> Chargement de la table…</div>`;
    if (amis.profil) { pouls(); planifierPouls(); }
    await rafraichirSalonDc();
    planifierSondeDc();
  }
  function planifierSondeDc() {
    clearTimeout(sondeDc); if (!salonDc) return;
    const enJeu = etatSalonDc && etatSalonDc.partie && !etatSalonDc.partie.finie;
    sondeDc = setTimeout(async () => { if (salonDc && ecranCourant === "cartes" && !document.hidden) await rafraichirSalonDc(); planifierSondeDc(); }, rythmeSonde(enJeu));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && salonDc && ecranCourant === "cartes") rafraichirSalonDc(); });

  async function rafraichirSalonDc() {
    if (!salonDc) return;
    const code = salonDc.code, el = $("ecran-cartes");
    let g;
    // p_vu : le dernier événement que ce téléphone a déjà reçu ; le serveur n'envoie que les suivants.
    try { g = await API.rpc("dc_etat", { p_code: code, p_joueur: joueurDefi(), p_vu: partieDc && partieDc.mode === "salon" ? partieDc.vu : 0 }); }
    catch (e) {
      if (!etatSalonDc) { el.innerHTML = `<div class="panel"><h2>Connexion impossible</h2><p>Vérifie ta connexion, puis réessaie.</p><div class="actions-fin"><button class="btn primary btn-large" id="dc-reessayer">Réessayer</button></div></div>`; $("dc-reessayer").addEventListener("click", () => ouvrirSalonDc(code)); }
      return;
    }
    if (!salonDc || salonDc.code !== code || ecranCourant !== "cartes") return;
    recevoirSalonDc(g);
  }
  function recevoirSalonDc(g) {
    const el = $("ecran-cartes"), code = salonDc.code;
    if (!g || !g.existe) {
      arreterCartes(); DCX.oublierSalon(profilDefi(), code); barreBac(false);
      el.innerHTML = `<div class="panel"><h2>Table introuvable</h2><p>Ce lien ou ce code ne correspond à aucune table. Vérifie qu'il a été copié en entier.</p><div class="actions-fin"><button class="btn primary btn-large" id="dc-retour">Retour à Ultimo</button></div></div>`;
      $("dc-retour").addEventListener("click", ouvrirCartes); return;
    }
    decalageDc = Date.parse(g.maintenant) - Date.now();
    if (g.membre) DCX.memoriserSalon(profilDefi(), { code: g.code, titre: g.nom });
    etatSalonDc = g; publierAvatarSiBesoin(g); majRv("cartes");
    if (g.membre && tchatDc && tchatActif()) { if (g.tchat > tchatDc.dernier) chargerTchatDc(g.tchat); else tchatDc.pret = true; }
    const p = g.partie;
    // Partie déjà finie que ce téléphone n'a pas vue se terminer (table rouverte, joueur arrivé après) : salle d'attente.
    if (p && p.finie && salonDc.revoir !== p.numero && !(partieDc && partieDc.mode === "salon" && partieDc.numero === p.numero)) salonDc.voirAttente = p.numero;
    const surTable = g.membre && p && salonDc.voirAttente !== p.numero;
    if (!surTable) {
      if (partieDc) { clearTimeout(partieDc.minuterie); partieDc = null; clearInterval(ticDc); ticDc = null; }
      const actif = document.activeElement, saisie = actif && actif.tagName === "INPUT" && el.contains(actif) && actif.id !== "dc-tchat-champ";
      const sig = JSON.stringify([g.membres, g.membre, g.hote, g.ouvert, p && [p.numero, p.finie], g.revanche, salonDc.total, salonDc.regles]);
      if (sig !== vueDc && !saisie) { vueDc = sig; rendreAttenteDc(g); }
      return;
    }
    vueDc = null;
    if (!partieDc || partieDc.mode !== "salon" || partieDc.numero !== p.numero) {
      // Nouvelle partie (ou page rouverte en cours de partie) : on part de l'état du serveur, sans rejouer le passé.
      partieDc = { mode: "salon", numero: p.numero, sieges: p.sieges, moi: p.mon_siege, aff: clone(p.etat), cible: p.etat, file: [], vu: p.etat.n, anim: false, attente: false, limite: p.limite_le, suite: p.suite_le, fini: false };
      monterTableDc(g.nom);
      // Lancée à l'instant : la donne est rejouée, pour voir les cartes arriver.
      const donne = p.journal.length === 1 && p.journal[0].t === "donne" && p.etat.n === p.journal[0].n ? p.journal[0] : null;
      if (donne) partieDc.file.push(donne);
      viderFileDc();
      return;
    }
    const P = partieDc;
    if (p.etat.n < P.vu) return;                       // réponse plus ancienne que ce qui est déjà affiché
    P.sieges = p.sieges; P.limite = p.limite_le; P.suite = p.suite_le;
    p.sieges.forEach((s, j) => { if (s.reaction && !s.moi) montrerReactionDc(j, s.reaction.e, s.reaction.t); });
    if (p.etat.n > P.vu) {
      const neufs = p.journal.filter(e => e.n > P.vu);
      if (neufs.length && neufs[0].n === P.vu + 1) P.file.push(...neufs);
      else { P.file = []; P.aff = clone(p.etat); P.finMains = null; } // trop de retard (onglet resté en arrière-plan) : on saute au présent
      P.vu = p.etat.n; P.cible = p.etat;
    }
    if (P.anim) return;
    if (P.file.length) viderFileDc();
    else { P.aff = clone(P.cible); rendreTableDc(); rendreControlesDc(); if (P.cible.gagnant != null) finMancheDc(); }
  }

  // ---------- Salle d'attente : joueurs, amis à inviter, règles choisies par l'hôte, lancement ----------
  function rendreAttenteDc(g) {
    const el = $("ecran-cartes"), p = g.partie, on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const retour = () => ouvrirCartes();
    barreBac(false);
    if (!g.membre) {
      el.innerHTML = `${mentionVisiteurDc()}<span class="mode-badge cartes">Table</span><h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
        <p class="sous-ecran">${g.membres.length}/${g.max_membres} joueurs. On joue à Ultimo, chacun sur son téléphone.</p>
        <div class="panel"><h2>${g.membres.length > 1 ? "Joueurs" : "Joueur"}</h2>${htmlJoueurs(g.membres)}</div>
        ${!g.ouvert ? `<div class="panel"><p>Cette table est fermée.</p></div>` : g.membres.length >= g.max_membres ? `<div class="panel"><p>Cette table est complète (${g.max_membres} joueurs).</p></div>`
          : `<div class="panel"><h2>Rejoindre la table</h2><form id="dc-form-rejoindre"><label class="small" for="dc-champ-pseudo">Ton pseudo (visible par les joueurs de la table)</label>
            <input class="champ" id="dc-champ-pseudo" maxlength="16" autocomplete="nickname" value="${esc((amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "")}" placeholder="Ex. Mat" required>
            <div class="actions" style="margin-top:10px"><button class="btn primary btn-large" type="submit">Rejoindre</button></div><p class="small" id="dc-err" style="color:#c0392b"></p></form></div>`}
        <div class="actions" style="margin-top:16px"><button class="lien-discret" id="dc-retour">Retour à Ultimo</button></div>`;
      const f = $("dc-form-rejoindre");
      if (f) f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); const pseudo = pseudoPropre($("dc-champ-pseudo").value); if (!pseudo) return;
        store.set("quotidien_pseudo", pseudo); const bt = f.querySelector("button"); bt.disabled = true;
        try { const r = await API.rpc("dc_rejoindre", { p_code: g.code, p_joueur: joueurDefi(), p_pseudo: pseudo });
          if (!r || !r.ok) { $("dc-err").textContent = RAISONS_DC[r && r.raison] || "Impossible de rejoindre."; bt.disabled = false; return; }
          journalDc("salon_rejoint", {}); assurerProfilAmis(pseudo); vueDc = null; if (document.activeElement) document.activeElement.blur(); rafraichirSalonDc();
        } catch (e) { $("dc-err").textContent = "Connexion impossible."; bt.disabled = false; }
      });
      on("dc-retour", retour);
      return;
    }
    const humains = Math.min(6, g.membres.length), total = Math.max(2, humains, salonDc.total), robots = total - humains, hoteNom = (g.membres.find(x => x.hote) || {}).pseudo || "l'hôte";
    const enCours = p && !p.finie, medaille = (i) => ["🥇", "🥈", "🥉"][i] || i + 1, regles = DCX.regles(salonDc.regles);
    let derniere = "";
    if (p && p.finie) {
      const rangs = DCX.classement(p.etat);
      derniere = `<div class="panel"><h2>Partie ${p.numero} : ${esc(p.sieges[p.etat.champion].pseudo)} gagne</h2><table class="classement">${rangs.map((r, i) => { const s = p.sieges[r.j];
        return `<tr class="${s.moi ? "moi" : ""}"><td class="rang">${medaille(i)}</td><td>${htmlNomSiegeDc(s, r.j, s.moi)}</td><td class="num">${pluriel(r.manches, "manche")}</td></tr>`; }).join("")}</table>
        <div class="actions" style="margin-top:10px"><button class="btn btn-large" id="dc-revoir">Revoir le podium</button></div></div>`;
    }
    const lancement = enCours ? `<p style="margin:0">Une partie est en cours.</p>${resumeReglesDc(p.etat.regles)}<div class="actions-fin"><button class="btn primary btn-large" id="dc-revoir">${p.mon_siege != null ? "Reprendre la partie" : "Voir la partie"}</button>${g.hote ? `<button type="button" class="btn-rouge" id="dc-supprimer">Supprimer la partie</button>` : ""}</div>`
      : g.hote ? `<p class="bac-famille" style="margin-top:0">Joueurs autour de la table</p>${choixDc("total", [2, 3, 4, 5, 6].filter(v => v >= Math.max(2, humains)), total, v => v)}
          <p class="small" style="margin:6px 0 0" id="dc-compo">${pluriel(humains, "joueur")}${robots ? ` + ${pluriel(robots, "robot")} 🤖 pour compléter` : ", sans robot"}.</p>
          <div id="dc-regles-hote">${htmlReglesDc(regles)}</div>
          <div class="actions-fin"><button class="btn primary btn-large" id="dc-lancer">${p && g.membres.length > 1 ? "Proposer" : "Lancer"} la partie${p ? ` ${p.numero + 1}` : ""}</button></div>
          <p class="small" style="margin:6px 0 0">Tu peux lancer sans attendre : les robots tiennent les places libres. Un joueur arrivé après le lancement jouera la partie suivante.</p>`
        : `<p style="margin:0"><span class="spin" aria-hidden="true" style="border-top-color:var(--c1e)"></span> En attente : <strong>${esc(hoteNom)}</strong> ${p ? "peut changer les règles, chacun peut proposer la partie suivante" : "choisit les règles et lance la partie"}.</p><p class="small" style="margin:6px 0 0">${p ? "Elle part quand tous les joueurs présents ont accepté." : "Reste sur cet écran : la partie démarrera toute seule."}</p>`;
    // La discussion est posée une fois, hors de la zone redessinée : un joueur qui arrive ne ferme pas le clavier de celui qui écrit.
    let zone = $("dc-attente");
    if (!zone) {
      el.innerHTML = `<div id="dc-attente"></div>${htmlTchatDc(false)}${htmlSignalerDc()}<div class="actions" style="margin-top:16px"><button class="lien-discret" id="dc-retour">Retour à Ultimo</button></div>`;
      zone = $("dc-attente"); on("dc-retour", retour); on("dc-signaler", choisirJoueurDc); brancherTchatDc();
    }
    zone.innerHTML = `${mentionVisiteurDc()}<span class="mode-badge cartes">Table${g.hote ? " · tu es l'hôte" : ""}</span>
      <h2 class="titre-ecran" style="margin-top:4px">${esc(g.nom)}</h2>
      <p class="sous-ecran">Code <strong id="dc-code">${esc(g.code)}</strong> · ${g.membres.length}/${g.max_membres} joueurs</p>
      ${htmlAPrevenir(g.code)}${derniere}
      <div class="panel"><h2>${p && !enCours ? "Nouvelle partie" : "La partie"}</h2>${p && !enCours && g.ouvert && (!g.hote || (g.revanche && (g.revanche.moi || g.revanche.qui.length || g.revanche.refus))) ? `<div style="margin-bottom:12px">${zoneRv("cartes", `Proposer la partie ${p.numero + 1}`)}</div>` : ""}${lancement}</div>
      <div class="panel"><h2>Joueurs</h2>
        <ul class="amis-liste">${g.membres.map((x, i) => `<li class="${x.en_ligne ? "" : "hors"}">${htmlPersoListe(x, i, x.en_ligne)}
          <span class="nom"><b>${esc(x.pseudo)}${x.moi ? " (toi)" : ""}</b><small>${x.hote ? "hôte · " : ""}${x.en_ligne ? "à la table" : "absent"}${x.parties ? ` · ${pluriel(x.victoires, "victoire")}` : ""}</small></span>
          ${x.bloque ? `<span class="tag">Bloqué</span>` : x.moi || !amisActif() ? "" : x.lien === "ami" ? `<span class="tag">Ami ✓</span>` : x.lien === "envoyee" ? `<span class="tag">Demande envoyée</span>`
            : `<button class="btn" data-ami="${esc(x.pseudo)}">${x.lien === "recue" ? "Accepter en ami" : "+ Ami"}</button>`}${x.moi ? "" : btnOptions({ salon: g.code, pseudo: x.pseudo, jeu: "cartes", bloque: !!x.bloque }, x.pseudo)}</li>`).join("")}</ul>
        ${g.membres.length < g.max_membres ? `<details ${salonDc.vientDeCreer || g.membres.length < 2 ? "open" : ""} style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:800;min-height:44px;display:flex;align-items:center">Inviter par un lien (encore ${pluriel(g.max_membres - g.membres.length, "place")})</summary>
          <div class="linkbox" style="margin-top:8px"><input readonly value="${lienSalonDc(g.code)}" aria-label="Lien de la table"><button class="btn" data-copie>Copier</button></div>
          <div class="actions" style="margin-top:8px"><button class="btn btn-large" id="dc-partager">Partager l'invitation</button></div>
          <p class="small lien-partage hidden" id="dc-copie-ok">Invitation copiée : colle-la dans une conversation.</p></details>` : ""}</div>
      ${amisActif() && g.membres.length < g.max_membres ? `<div class="panel" id="dc-amis" data-jeu="cartes" data-salon="${esc(g.code)}">${htmlAmisEnLigne(g.code)}</div>` : ""}`;
    on("dc-supprimer", () => confirmerDlg("Supprimer cette partie ?", "Elle s'arrête pour tous les joueurs de la table.", async () => {
      let r = null; try { r = await API.rpc("dc_supprimer", { p_code: g.code, p_joueur: joueurDefi() }); } catch (e) {}
      toastNav(r && r.ok ? "Partie supprimée." : "Suppression impossible pour le moment."); if (salonDc && salonDc.code === g.code) { vueDc = null; rafraichirSalonDc(); }
    }));
    on("dc-revoir", () => { if (enCours && p.mon_siege != null) API.rpc("dc_reprendre", { p_code: g.code, p_joueur: joueurDefi() }).catch(() => {}); salonDc.voirAttente = 0; salonDc.revoir = p.numero; vueDc = null; recevoirSalonDc(etatSalonDc); });
    const partager = async () => {
      const pseudo = (amis.profil && amis.profil.pseudo) || store.get("quotidien_pseudo") || "Quelqu'un";
      const texte = `🃏 ULTIMO — ${pseudo} t'invite à la table « ${g.nom} » : chacun sur son téléphone, jusqu'à 6 joueurs.\nCode : ${g.code}\n${lienSalonDc(g.code)}`;
      try { if (navigator.share) { await navigator.share({ text: texte }); return; } await navigator.clipboard.writeText(texte); }
      catch (e) { if (e && e.name === "AbortError") return; try { await navigator.clipboard.writeText(texte); } catch (e2) {} }
      const c = $("dc-copie-ok"); if (c) c.classList.remove("hidden");
    };
    on("dc-partager", partager); brancherAPrevenir(partager);
    zone.querySelectorAll("[data-reglage=total] button").forEach(b => b.addEventListener("click", () => { salonDc.total = Number(b.dataset.v); vueDc = null; recevoirSalonDc(etatSalonDc); }));
    const zr = $("dc-regles-hote"); if (zr) brancherReglesDc(zr, () => DCX.regles(salonDc.regles), (r) => { salonDc.regles = DCX.regles(r); DCX.reglages(profilDefi(), { regles: salonDc.regles }); vueDc = null; recevoirSalonDc(etatSalonDc); });
    zone.querySelectorAll("[data-ami]").forEach(b => b.addEventListener("click", async () => {
      b.disabled = true;
      const moi = g.membres.find(x => x.moi);
      if (!(await assurerProfilAmis(moi && moi.pseudo))) { toastNav("Connexion impossible."); b.disabled = false; return; }
      try { const r = await API.rpc("am_demander", { p_joueur: joueurDefi(), p_salon: g.code, p_pseudo: b.dataset.ami });
        if (r && r.ok) { if (!r.deja) journalAmis(r.amis ? "ajout" : "demande", { par: "salon" }); toastNav(r.amis ? `${b.dataset.ami} et toi êtes maintenant amis.` : `Demande envoyée à ${b.dataset.ami}.`); }
        else toastNav(r && r.raison === "sans_profil" ? `${b.dataset.ami} n'a pas encore de liste d'amis.` : r && r.raison === "trop" ? "Trop de demandes en attente." : r && r.raison === "refuse" ? "Tu ne peux pas ajouter ce joueur." : "Demande impossible.");
      } catch (e) { toastNav("Connexion impossible."); }
      vueDc = null; rafraichirSalonDc();
    }));
    majRv("cartes");
    on("dc-lancer", async () => {
      const b = $("dc-lancer"); b.disabled = true;
      const noms = [], pris = g.membres.map(x => x.pseudo); for (let i = 0; i < 5; i++) noms.push(nomRobotDc(pris.concat(noms)));
      try { const r = await API.rpc("dc_lancer", { p_code: g.code, p_joueur: joueurDefi(), p_total: total, p_regles: regles, p_bots: noms });
        if (!r || !r.ok) toastNav({ en_cours: "Une partie est déjà en cours.", pas_hote: "Seul l'hôte lance les parties." }[r && r.raison] || "Lancement impossible.");
        else if (r.lancee === false) toastNav("Proposée : la partie part quand tout le monde a accepté."); else journalDc("partie_lancee", { numero: r.numero, joueurs: humains, robots, but: regles.but, main: regles.main, cumul: regles.cumul, pioche: regles.pioche, sept: regles.sept, annonce: regles.annonce });
      } catch (e) { toastNav("Connexion impossible."); }
      if (!(p && p.finie)) salonDc.voirAttente = 0;   // sinon le numéro de la nouvelle partie suffit à y aller, dès qu'elle est acceptée
      vueDc = null; rafraichirSalonDc();
    });
    const za = $("dc-amis"); if (za) brancherAmisEnLigne(za);
    brancherCopie(el); brancherOptions(zone);
  }

  // ---------- Partie rapide (contre des robots) ----------
  function lancerSoloDc(reprendre) {
    arreterCartes(); debloquerSonCh();
    const ec = DCX.lire(profilDefi());
    let solo = reprendre ? ec.solo : null, donne = null;
    if (!solo) {
      const nb = ec.adversaires + 1, pseudo = (amis.profil && amis.profil.pseudo) || pseudoPropre(store.get("quotidien_pseudo")) || "Toi", noms = [];
      for (let i = 0; i < ec.adversaires; i++) noms.push(nomRobotDc([pseudo].concat(noms)));
      const r = DCX.donner({ nb, regles: ec.regles, paquet: DCX.paquetEquilibre(Math.random, nb, ec.regles.main), premier: Math.floor(Math.random() * nb), graine: DCX.tirerGraine(Math.random) });
      solo = { etat: r.etat, sieges: Array.from({ length: nb }, (_, i) => i === 0 ? { pseudo, bot: false, moi: true } : { pseudo: noms[i - 1], bot: true, moi: false }), coups: 0 }; donne = r.evt;
      journalDc("solo_debut", Object.assign({ joueurs: nb }, ec.regles));
    }
    const vue = DCX.vue(solo.etat, 0);
    partieDc = { mode: "solo", sieges: solo.sieges, moi: 0, solo: solo.etat, aff: clone(vue), cible: vue, file: donne ? [DCX.vueEvt(donne, 0)] : [], vu: solo.etat.n, anim: false, attente: false, fini: false, coups: solo.coups | 0 };
    DCX.garderSolo(profilDefi(), { etat: solo.etat, sieges: solo.sieges, coups: partieDc.coups });
    afficherEcran("cartes"); monterTableDc("Partie rapide");
    viderFileDc();
  }
  // Une action en solo : la mienne, ou celle d'un robot (choisie par cartes.js, comme le fait le serveur dans un salon).
  function actionSoloDc(action) {
    const P = partieDc; if (!P || P.mode !== "solo" || P.anim) return false;
    const r = DCX.agir(P.solo, action); if (!r) return false;
    P.solo = r.etat; P.cible = DCX.vue(r.etat, 0); P.vu = r.etat.n; P.file.push(DCX.vueEvt(r.evt, 0)); P.coups++;
    DCX.garderSolo(profilDefi(), { etat: r.etat, sieges: P.sieges, coups: P.coups });
    viderFileDc(); return true;
  }
  function mancheSuivanteSoloDc() {
    const P = partieDc; if (!P || P.mode !== "solo" || P.anim || P.solo.gagnant == null || P.solo.champion != null) return;
    const r = DCX.mancheSuivante(P.solo, DCX.paquetEquilibre(Math.random, P.solo.nb, P.solo.regles.main));
    P.solo = r.etat; P.cible = DCX.vue(r.etat, 0); P.vu = r.etat.n; P.file.push(DCX.vueEvt(r.evt, 0));
    DCX.garderSolo(profilDefi(), { etat: r.etat, sieges: P.sieges, coups: P.coups });
    viderFileDc();
  }

  // ---------- La table : sièges autour du tapis, pioche et défausse au centre, ma main en bas ----------
  // Personnage d'un siège : le mien, celui du membre du salon qui l'occupe (les pseudos d'un salon sont tous différents), ou un robot.
  const persoSiegeDc = (s, taille, j) => { const m = !s.bot && etatSalonDc ? etatSalonDc.membres.find(x => x.pseudo === s.pseudo) : null;
    return htmlAvatarJoueur({ pseudo: s.pseudo, moi: s.moi, avatar: m && m.avatar }, taille, j); };
  const puceDc = (j) => `<span class="ch-puce" style="--coul:${COUL_SIEGE_DC[j % 6][0]}"></span>`;
  const htmlNomSiegeDc = (s, j, toi) => `<span class="nom-av">${puceDc(j)}${s.bot ? "" : persoSiegeDc(s, 26, j)}<span>${esc(s.pseudo)}${s.bot ? " 🤖" : ""}${toi ? " (toi)" : ""}</span></span>`;
  const nomDc = (j) => { const s = partieDc.sieges[j]; return s.moi ? "Tu" : s.pseudo; };
  const pseudoDc = (j) => { const s = partieDc.sieges[j]; return s.moi ? "toi" : s.pseudo; };
  const msgDc = (t) => { const m = $("dc-msg"); if (m) m.textContent = t; };
  // Bandeau au milieu du tapis : l'effet d'une carte, un oubli, la fin d'une manche. duree : il s'efface tout seul.
  function effetDc(texte, classe, duree) {
    const z = $("dc-effet"), P = partieDc; if (!z || !P) return;
    clearTimeout(P.minuterieEffet); P.effetBref = false;
    if (!texte) { z.classList.add("hidden"); return; }
    z.className = "dc-effet hidden" + (classe ? " " + classe : ""); z.textContent = texte; void z.offsetWidth; z.classList.remove("hidden");
    if (duree) { P.effetBref = true; P.minuterieEffet = setTimeout(() => { P.effetBref = false; const e = $("dc-effet"); if (e) e.classList.add("hidden"); }, duree); }
  }

  function monterTableDc(titre) {
    const P = partieDc, el = $("ecran-cartes");
    barreBac(true);
    el.innerHTML = `<div class="ch-entete"><span class="mode-badge cartes">${esc(titre)}${P.mode === "salon" ? ` · partie ${P.numero}` : ""}</span>
        <span class="ch-entete-actions"><button class="btn-rouge" id="dc-quitter">Quitter</button></span></div>
      <div class="dc-score" id="dc-score"></div>
      <div class="dc-scene" id="dc-scene"><div class="dc-table" id="dc-table"></div><p class="dc-effet hidden" id="dc-effet" aria-hidden="true"></p><div class="dc-suite hidden" id="dc-suite-zone"></div><p class="ch-dit hidden" id="dc-dit"></p>
        <div class="dc-zone"><p id="dc-msg" role="status" aria-live="polite"></p><div class="ch-temps hidden" id="dc-temps"><i id="dc-jauge"></i></div></div>
        <div class="dc-main" id="dc-main" role="group" aria-label="Ta main"></div></div>
      <div class="dc-choix" id="dc-choix"></div><div id="dc-bilan"></div>
      ${P.mode === "salon" && P.moi != null ? `<div class="ch-reactions" id="dc-reactions" role="group" aria-label="Envoyer une réaction aux autres joueurs">${REACTIONS_CH.slice(1).map((e, i) => `<button type="button" data-reaction="${i + 1}" aria-label="Réaction ${e}">${e}</button>`).join("")}</div>` : ""}
      <div id="dc-fin"></div>${P.mode === "salon" ? htmlTchatDc(true) + (P.moi != null ? htmlSignalerDc() : "") : ""}`;
    $("dc-quitter").addEventListener("click", () => demanderQuitter(partieAQuitter() ? null : ouvrirCartes)); brancherTchatDc(); if ($("dc-signaler")) $("dc-signaler").addEventListener("click", choisirJoueurDc);
    el.querySelectorAll("[data-reaction]").forEach(b => b.addEventListener("click", () => envoyerReactionDc(Number(b.dataset.reaction))));
    debloquerSonCh();
    $("dc-table").addEventListener("click", (ev) => { if (ev.target.closest("#dc-pioche")) piocherDc(); });
    $("dc-main").addEventListener("click", (ev) => { const b = ev.target.closest("[data-c]"); if (b) toucherCarteDc(Number(b.dataset.c)); });
    rendreTableDc(); rendreControlesDc();
    clearInterval(ticDc); ticDc = P.mode === "salon" ? setInterval(majTempsDc, 250) : null;
    // Sur un petit écran, la partie commence au ras de son en-tête (le logo sort par le haut) : la main et le bouton du bas restent visibles.
    window.scrollTo(0, innerHeight < 780 ? Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - 6)) : 0);
  }
  // Les autres joueurs, dans l'ordre du jeu en partant de mon voisin de gauche, répartis sur le haut du tapis (un spectateur regarde depuis le siège 0).
  function placesDc(P) {
    const nb = P.sieges.length, base = P.moi != null ? P.moi : 0, l = [];
    for (let i = 1; i < nb; i++) { const t = i / nb, a = Math.PI * (1.12 - 1.24 * t); l.push({ j: (base + i) % nb, x: 50 + 43 * Math.cos(a), y: 48 - 37 * Math.sin(a) }); }
    return l;
  }
  const etoilesDc = (n, but) => but > 5 ? `<span class="dc-etoiles">★ ${n}/${but}</span>` : `<span class="dc-etoiles" role="img" aria-label="${n} sur ${but}">${"★".repeat(n)}<i>${"★".repeat(Math.max(0, but - n))}</i></span>`;
  // jActif : le joueur dont on montre le coup (pendant une animation) ; sinon celui dont c'est le tour.
  function rendreTableDc(jActif) {
    const P = partieDc, t = $("dc-table"); if (!P || !t) return;
    P.jMontre = jActif != null ? jActif : null;
    const a = P.aff, base = P.moi != null ? P.moi : 0, actif = jActif != null ? jActif : a.gagnant != null ? -1 : a.tour, maintenant = Date.now();
    const siege = (j, x, y, enBas) => { const s = P.sieges[j], r = P.reactions && P.reactions[j], bulle = r && maintenant < r.fin, n = a.nbs[j], une = n === 1 && a.gagnant == null;
      const html = `<div class="dc-siege${enBas ? " moi" : ""}${j === actif ? " actif" : ""}${s.en_ligne === false ? " absent" : ""}${une ? " derniere" : ""}" id="dc-siege-${j}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">
        <span class="dc-av">${s.bot ? `<span role="img" aria-label="robot">🤖</span>` : persoSiegeDc(s, 38, j)}</span>
        <span class="dc-nom">${s.moi ? "Toi" : esc(s.pseudo)}${s.auto && !s.bot ? " · auto" : ""}</span>
        <span class="dc-info"><i class="dc-dos" aria-hidden="true"></i><b aria-label="${pluriel(n, "carte")}">${n}</b>${a.scores[j] ? `<span class="et" aria-label="${pluriel(a.scores[j], "manche gagnée")}">★${a.scores[j]}</span>` : ""}</span>
        ${une && !enBas ? (a.oubli === j ? `<span class="dc-flag oubli">Pas annoncée !</span>` : `<span class="dc-flag">Ultimo !</span>`) : ""}${bulle ? `<span class="ch-bulle${r.neuf ? " neuf" : ""}" role="img" aria-label="${esc(s.pseudo)} réagit : ${REACTIONS_CH[r.e]}">${REACTIONS_CH[r.e]}</span>` : ""}</div>`;
      if (bulle) r.neuf = false; return html; };
    const fam = FAM_DC[a.famille][0];
    t.innerHTML = `<svg class="dc-sens${a.sens < 0 ? " inverse" : ""}" viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="100" cy="60" rx="97" ry="57"/><g><path d="M95 -4l11 7l-11 7z"/><path d="M105 124l-11-7l11-7z"/></g></svg>
      ${placesDc(P).map(o => siege(o.j, o.x, o.y, false)).join("")}${siege(base, 50, 92, true)}
      <div class="dc-centre"><button type="button" class="dc-pioche${a.pioche ? "" : " vide"}" id="dc-pioche" disabled aria-label="Pioche : ${a.pioche ? pluriel(a.pioche, "carte") : "vide"}">${htmlCarteDc(null)}${a.cumul ? `<span class="dc-plus" role="img" aria-label="${a.cumul} cartes à piocher en attente">+${a.cumul}</span>` : ""}</button>
        <div class="dc-defausse" id="dc-defausse" style="--fam:${fam}" role="img" aria-label="Carte du dessus : ${esc(DCX.nomCarte(a.dessus))}. Famille demandée : ${DCX.FAMILLES[a.famille]}.">${a.sous != null ? htmlCarteDc(a.sous, "sous") : ""}${htmlCarteDc(a.dessus, "haut")}${DCX.valeur(a.dessus) >= DCX.V.J
          ? `<span class="dc-demande${P.famMontree != null && P.famMontree !== a.famille ? " neuf" : ""}" aria-hidden="true">${svgSymbDc(a.famille)}</span>` : ""}</div></div>`;
    P.famMontree = a.famille;
    const sc = $("dc-score"); if (sc) {
      const max = Math.max(...a.scores), ordre = P.sieges.map((_, i) => (base + i) % P.sieges.length);
      const html = `<b>Manche ${a.manche}<small>${a.regles.but === 1 ? "une seule manche" : `premier à ${a.regles.but} manches`}</small></b><span class="cache-txt">Sens du jeu : ${a.sens > 0 ? "horaire" : "inverse"}.</span>
        ${a.regles.but === 1 ? "" : `<div class="dc-scores${ordre.length > 3 ? " serre" : ""}">${ordre.map(j => `<span class="${max && a.scores[j] === max ? "tete" : ""}" role="img" aria-label="${P.sieges[j].moi ? "Toi" : esc(P.sieges[j].pseudo)} : ${pluriel(a.scores[j], "manche gagnée")}"><i>${P.sieges[j].moi ? "Toi" : esc(P.sieges[j].pseudo)}</i><b>${a.scores[j]}</b></span>`).join("")}</div>`}`;
      if (sc.dataset.sig !== html) { sc.dataset.sig = html; sc.innerHTML = html; } }
  }
  // Ma main, triée par famille. Les cartes se chevauchent pour tenir sur une rangée ; au-delà, une deuxième rangée.
  function rendreMainDc(neuves) {
    const P = partieDc, z = $("dc-main"); if (!P || !z) return;
    if (P.moi == null) { z.innerHTML = `<p>Tu regardes la partie.</p>`; return; }
    const main = triMainDc(P.aff.main || []), n = main.length, v = P.cible;
    const libre = !P.anim && !P.attente && !P.choix && v.gagnant == null && v.tour === P.moi && !(P.mode === "salon" && P.sieges[P.moi].auto);
    const possibles = libre ? DCX.coupsVue(v, P.moi) : [];
    // Sur tablette debout, des cartes plus grandes (même seuil que le bloc « Tablette debout » de la feuille de style).
    const lc = Math.max(52, Math.min(matchMedia("(min-width: 600px) and (min-height: 900px)").matches ? 88 : 66, window.innerWidth * .155)), L = Math.max(200, z.clientWidth - 6);
    const parRangee = Math.max(1, Math.floor((L - lc) / 21) + 1), rangees = Math.max(1, Math.ceil(n / parRangee)), k = Math.ceil(n / rangees), pas = k > 1 ? Math.min(lc + 4, (L - lc) / (k - 1)) : lc;
    z.style.setProperty("--lc", lc + "px"); z.classList.toggle("choix", libre); z.classList.toggle("finie", !n && P.aff.gagnant != null);
    z.innerHTML = main.map((c, i) => { const ok = possibles.includes(c);
      return `${i && i % k === 0 ? `<span style="flex-basis:100%;height:0"></span>` : ""}<button type="button" class="dc-carte${ok ? " jouable" : ""}${neuves && neuves.includes(c) ? " neuve" : ""}${P.attente && P.enRoute === c ? " en-route" : ""}${i % k === 0 ? " debut" : ""}" data-c="${c}" style="--dec:${(pas - lc).toFixed(1)}px" aria-label="${esc(DCX.nomCarte(c))}${ok ? " : poser cette carte" : libre ? " : ne se pose pas" : ""}">${svgCarteDc(c)}</button>`; }).join("");
  }

  // Une carte vole d'un point à un autre de la scène (de, vers : éléments ; svg : son dessin). Sans animation si le système le demande.
  function volDc(de, vers, svg, ms) {
    const scene = $("dc-scene");
    if (!scene || !de || !vers || !scene.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return pauseCh(ms);
    const s = scene.getBoundingClientRect(), a = de.getBoundingClientRect(), b = vers.getBoundingClientRect(), l = 50, el = document.createElement("span");
    el.className = "dc-carte dc-vol"; el.style.setProperty("--lc", l + "px"); el.innerHTML = svg;
    el.style.left = (a.left + a.width / 2 - s.left - l / 2) + "px"; el.style.top = (a.top + a.height / 2 - s.top - l * .7) + "px";
    scene.appendChild(el);
    const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
    return new Promise(fin => { const oter = () => { el.remove(); fin(); };
      try { const an = el.animate([{ transform: "translate(0, 0) rotate(-10deg) scale(.72)" }, { transform: `translate(${dx}px, ${dy}px) rotate(4deg) scale(1.04)` }], { duration: ms, easing: "cubic-bezier(.3, .7, .3, 1)", fill: "forwards" }); an.onfinish = oter; an.oncancel = oter; } catch (e) {}
      setTimeout(oter, ms + 60); });
  }
  const appliquerEvtDc = (P, evt) => { P.aff = Object.assign({}, P.aff, evt.apres, { ma_piochee: null }); if (P.moi != null && evt.secret && evt.secret[P.moi]) P.aff.main = evt.secret[P.moi].slice(); };

  // Joue les événements en attente, dans l'ordre et au rythme prévu (cartes.js, RYTHME), puis affiche l'état à jour.
  async function viderFileDc() {
    const P = partieDc; if (!P || P.anim) return;
    P.anim = true; P.choix = null;
    const vivant = () => partieDc === P && ecranCourant === "cartes";
    const zc = $("dc-choix"); if (zc) zc.innerHTML = "";
    const pile = $("dc-pioche"); if (pile) { pile.disabled = true; pile.classList.remove("a-toi"); }
    rendreMainDc();
    while (vivant() && P.file.length) {
      await montrerEvtDc(P, P.file.shift(), vivant);
      if (!vivant()) return;
    }
    P.anim = false;
    if (!vivant()) return;
    if (!P.effetBref) effetDc(null);   // un bandeau qui s'efface tout seul (« Ultimo ! ») va au bout de son temps
    P.aff = clone(P.cible); rendreTableDc(); rendreControlesDc();
    if (P.cible.gagnant != null) return finMancheDc();
    if (P.mode === "solo" && P.sieges[P.cible.tour].bot) { clearTimeout(P.minuterie); P.minuterie = setTimeout(() => { if (partieDc === P) actionSoloDc(DCX.choisir(P.solo, true)); }, RYTHME_DC.souffle + (P.cible.oubli != null ? RYTHME_DC.oubli : 0)); }   // une dernière carte pas annoncée : le temps de le dire, ou de contrer
  }
  async function montrerEvtDc(P, evt, vivant) {
    const R = RYTHME_DC, moi = evt.j != null && evt.j === P.moi, qui = evt.j != null ? nomDc(evt.j) : "";
    if (evt.t === "donne") {
      const bilan = $("dc-bilan"); if (bilan) bilan.innerHTML = ""; cacherSuiteDc();
      P.finMains = null; P.bilanN = null; effetDc(null);
      P.aff = Object.assign({}, P.aff, evt.apres, { nbs: evt.apres.nbs.map(() => 0), main: P.moi != null ? [] : null, ma_piochee: null });
      rendreTableDc(-1); rendreMainDc();
      msgDc(`Manche ${evt.manche} : ${evt.premier === P.moi ? "tu commences" : `${P.sieges[evt.premier].pseudo} commence`}.`);
      const ordre = P.sieges.map((_, i) => (evt.premier + i) % P.sieges.length);
      for (let k = 0; k < 3; k++) {
        ordre.forEach((j, i) => setTimeout(() => { if (vivant()) { volDc($("dc-pioche"), j === P.moi ? $("dc-main") : $("dc-siege-" + j), DOS_DC, 300); if (i === 0) effetCh("pioche"); } }, i * 50));
        await pauseCh(R.donne / 4); if (!vivant()) return;
      }
      appliquerEvtDc(P, evt); rendreTableDc(-1); rendreMainDc(P.aff.main || []);
      await pauseCh(R.donne / 4);
      return;
    }
    rendreTableDc(evt.j);
    if (evt.t === "annonce") {   // « Ultimo ! » dite après coup, avant d'être contré
      appliquerEvtDc(P, evt); rendreTableDc(evt.j);
      effetDc(moi ? "Ultimo !" : `${qui} : « Ultimo ! »`, "bravo", 1300); msgDc(moi ? "Tu annonces ta dernière carte, juste à temps." : `${qui} annonce sa dernière carte, juste à temps.`);
      effetCh("alerte", moi ? 0 : 25); await pauseCh(R.annonce); return;
    }
    if (evt.t === "contre") {    // « Contre ! » : celui qui n'avait pas annoncé pioche 2 cartes
      const c = evt.cible, cMoi = c === P.moi, avant = (P.aff.main || []).slice(), q = pluriel(evt.tirees, "carte");
      const texte = cMoi ? `${qui} te contre : dernière carte pas annoncée. Tu pioches ${q}.` : moi ? `Contre ! ${pseudoDc(c)} pioche ${q}.` : `${qui} contre ${pseudoDc(c)} : ${q} de pénalité.`;
      effetDc(texte, cMoi ? "alerte" : moi ? "bravo" : ""); msgDc(texte); effetCh(cMoi ? "prise" : "jeton", cMoi ? [60, 40, 110] : moi ? 20 : 0);
      for (let k = 0; k < Math.min(evt.tirees, 4); k++) setTimeout(() => { if (vivant()) volDc($("dc-pioche"), cMoi ? $("dc-main") : $("dc-siege-" + c), DOS_DC, 300); }, 80 + k * 110);
      await pauseCh(R.contre * .45); if (!vivant()) return;
      appliquerEvtDc(P, evt); rendreTableDc(evt.j); rendreMainDc(cMoi ? (P.aff.main || []).filter(x => !avant.includes(x)) : null);
      await pauseCh(R.contre * .55); if (!vivant()) return;
      effetDc(null); return;
    }
    if (evt.t === "passe") { msgDc(moi ? "Tu gardes ta carte." : `${qui} garde sa carte.`); appliquerEvtDc(P, evt); await pauseCh(R.passe); P.dernierJ = evt.j; return; }
    if (evt.t === "pioche") {
      const n = Math.min(evt.tirees, 6), avant = (P.aff.main || []).slice();
      msgDc(!evt.tirees ? (moi ? "Plus rien à piocher : tu passes ton tour." : `Plus rien à piocher : ${qui} passe son tour.`)
        : moi ? `Tu pioches ${pluriel(evt.tirees, "carte")}${evt.suite === "choix" ? "" : " et tu passes ton tour"}.` : `${qui} pioche ${pluriel(evt.tirees, "carte")}${evt.suite === "choix" ? "" : " et passe son tour"}.`);
      await pauseCh(R.pioche * .35); if (!vivant()) return;
      for (let k = 0; k < n; k++) { volDc($("dc-pioche"), moi ? $("dc-main") : $("dc-siege-" + evt.j), DOS_DC, 290); effetCh("pioche", moi && k === 0 ? 15 : 0); await pauseCh(R.carte); if (!vivant()) return; }
      appliquerEvtDc(P, evt); rendreTableDc(evt.j); rendreMainDc(moi ? (P.aff.main || []).filter(c => !avant.includes(c)) : null);
      await pauseCh(R.pioche * .65); if (!vivant()) return;
      if (evt.fin) { P.finMains = evt.mains; effetDc("Plus personne ne peut jouer : la manche va à la main la plus légère.", "", 0); await pauseCh(R.fin); }
      P.dernierJ = evt.j; return;
    }
    // Une carte posée : elle vole de la main (ou du siège) à la défausse, puis son effet est annoncé.
    const src = moi ? ($("dc-main") && $("dc-main").querySelector(`[data-c="${evt.carte}"]`)) || $("dc-siege-" + evt.j) : $("dc-siege-" + evt.j);
    msgDc(moi ? `Tu poses ${laCarteDc(evt.carte)}.` : `${qui} pose ${laCarteDc(evt.carte)}.`); effetCh("carte", moi ? 15 : 0);
    const vol = volDc(src, $("dc-defausse"), svgCarteDc(evt.carte), R.pose * .7);
    if (moi && src && src.dataset.c) src.style.visibility = "hidden";
    await vol; if (!vivant()) return;
    appliquerEvtDc(P, evt); rendreTableDc(evt.j); rendreMainDc();
    await pauseCh(R.pose * .3); if (!vivant()) return;
    if (evt.effet) {
      const c = evt.cible, cMoi = c != null && c === P.moi, nomC = c != null ? pseudoDc(c) : "", fam = DCX.FAMILLES[evt.apres.famille];
      const texte = evt.effet === "blocage" ? (cMoi ? "Blocage : tu passes ton tour." : `Blocage : ${nomC} passe son tour.`)
        : evt.effet === "demi" ? (P.sieges.length === 2 ? (moi ? "Demi-tour : tu rejoues." : `Demi-tour : ${qui} rejoue.`) : "Demi-tour : le sens du jeu change.")
        : evt.effet === "joker" ? `Joker : ${moi ? "tu demandes" : `${qui} demande`} ${fam}.`
        : evt.effet === "echange" ? (moi ? `Tu échanges ta main avec ${nomC}.` : cMoi ? `${qui} échange sa main avec la tienne !` : `${qui} échange sa main avec ${nomC}.`)
        : evt.effet === "ronde" ? "Le 0 fait tourner : chaque main passe au joueur suivant."
        : evt.tirees == null ? `${evt.effet === "plus4" ? `${fam} demandé. ` : ""}+${evt.apres.cumul} en attente pour ${nomC}.`
        : `${evt.effet === "plus4" ? `${fam} demandé. ` : ""}${cMoi ? `Tu pioches ${pluriel(evt.tirees, "carte")} et tu passes ton tour.` : `${nomC} pioche ${pluriel(evt.tirees, "carte")} et passe son tour.`}`;
      effetDc(texte, cMoi && evt.effet !== "echange" ? "alerte" : ""); msgDc(texte);
      if (cMoi) effetCh("prise", [60, 40, 110]); else effetCh("jeton");
      if (evt.tirees) for (let k = 0; k < Math.min(evt.tirees, 4); k++) setTimeout(() => { if (vivant()) volDc($("dc-pioche"), cMoi ? $("dc-main") : $("dc-siege-" + c), DOS_DC, 300); }, 80 + k * 110);
      await pauseCh(R.effet); if (!vivant()) return;
    }
    // Dernière carte pas annoncée : rien n'est dit sur le tapis ; les boutons « Ultimo ! » (pour lui) et « Contre ! »
    // (pour les autres) arrivent avec les contrôles, et le premier qui parle l'emporte.
    if (evt.oubli) { if (evt.effet) effetDc(null); effetCh("alerte", moi ? [40, 30, 40] : 25); }
    else if (evt.derniere && !evt.fin) { effetDc(moi ? "Ultimo !" : `${qui} : « Ultimo ! »`, "bravo", 1300); effetCh("alerte", moi ? 0 : 25); }
    if (evt.fin) { P.finMains = evt.mains; effetDc(moi ? "Tu poses ta dernière carte !" : `${qui} pose sa dernière carte !`, "bravo", 0); await pauseCh(R.fin); }
    else if (evt.effet && !evt.oubli) effetDc(null);
    P.dernierJ = evt.j;
  }

  // Ce que le joueur peut faire maintenant : poser une carte, piocher, jouer ou garder la carte piochée, annoncer.
  const besoinDc = (v) => `une carte ${DCX.FAMILLES[v.famille]}${DCX.valeur(v.dessus) < 13 ? `, un ${nomValeurDc(DCX.valeur(v.dessus))}` : ""} ou un joker`;
  // Une dernière carte n'a pas été annoncée : « Ultimo ! » pour l'étourdi, « Contre ! » pour les autres joueurs.
  const htmlAlerteDc = (v) => { const P = partieDc; if (!P || P.moi == null || v.oubli == null || v.gagnant != null || P.attente) return "";
    return v.oubli === P.moi ? `<button type="button" class="btn btn-large dc-annonce" id="dc-tard">Dire « Ultimo ! »</button>`
      : `<button type="button" class="btn btn-large dc-contre" id="dc-contre">Contre ! ${esc(P.sieges[v.oubli].pseudo)} n'a pas annoncé</button>`; };
  const brancherAlerteDc = () => { const t = $("dc-tard"), c = $("dc-contre");
    if (t) t.addEventListener("click", () => envoyerDc({ a: "annoncer", j: partieDc.moi }, true)); if (c) c.addEventListener("click", () => envoyerDc({ a: "contrer", j: partieDc.moi }, true)); };
  function rendreControlesDc() {
    const P = partieDc; if (!P || P.anim) return;
    const v = P.cible, zone = $("dc-choix"), pile = $("dc-pioche"); if (!zone) return;
    zone.innerHTML = ""; zone.classList.remove("feuille"); if (pile) { pile.disabled = true; pile.classList.remove("a-toi"); }
    if (v.gagnant != null) { rendreMainDc(); return; }
    const j = v.tour, aMoi = P.moi === j, siege = P.sieges[j];
    if (P.mode === "salon" && P.moi != null && P.sieges[P.moi].auto) {
      rendreMainDc(); msgDc("Pilote automatique : un robot joue à ta place.");
      zone.innerHTML = `<button class="btn primary btn-large" id="dc-reprendre-main">Reprendre la main</button>`;
      $("dc-reprendre-main").addEventListener("click", async () => { try { await API.rpc("dc_reprendre", { p_code: salonDc.code, p_joueur: joueurDefi() }); } catch (e2) {} rafraichirSalonDc(); });
      return;
    }
    if (!aMoi) { P.choix = null; rendreMainDc(); zone.innerHTML = htmlAlerteDc(v); brancherAlerteDc();
      msgDc(v.oubli != null && v.oubli === P.moi ? "Tu n'as pas annoncé ta dernière carte : dis « Ultimo ! » avant qu'on te contre !" : `C'est à ${siege.pseudo} de jouer${v.cumul ? ` (+${v.cumul} en attente)` : ""}…`); return; }
    // Le tour vient d'arriver chez moi : un petit signal, utile quand on regarde ailleurs. L'annonce repart de zéro.
    if (P.sonTour !== v.n) { P.sonTour = v.n; P.annonce = false; if (P.dernierJ !== j) effetCh("tour", 30); }
    if (P.attente) { rendreMainDc(); return; }
    const possibles = DCX.coupsVue(v, P.moi), tiree = v.ma_piochee;
    if (P.choix && !possibles.includes(P.choix.carte)) P.choix = null;
    rendreMainDc();
    if (P.choix) {
      // Un joker : quelle famille ? Un 7 (variante) : avec qui échanger ?
      const autres = P.sieges.map((s, k) => k).filter(k => k !== P.moi);
      zone.classList.add("feuille"); // panneau opaque : sur un petit écran il recouvre la main, sans mélanger les textes
      zone.innerHTML = P.choix.type === "famille" ? `<p class="dc-titre-choix">Quelle famille demandes-tu ?</p><div class="dc-familles">${[0, 1, 2, 3].map(f => { const q = v.main.filter(c => c !== P.choix.carte && DCX.famille(c) === f).length;
          return `<button type="button" data-famille="${f}" style="--fam:${FAM_DC[f][0]};--fam-e:${FAM_DC[f][1]}">${svgSymbDc(f)}<span>${DCX.FAMILLES[f]}<small>${q ? pluriel(q, "carte") + " en main" : "aucune en main"}</small></span></button>`; }).join("")}</div>`
        : `<p class="dc-titre-choix">Avec qui échanges-tu ta main ?</p>${autres.map(k => `<button type="button" class="btn" data-cible="${k}">${puceDc(k)}<span>${esc(P.sieges[k].pseudo)}${P.sieges[k].bot ? " 🤖" : ""} · ${pluriel(v.nbs[k], "carte")}</span></button>`).join("")}`;
      zone.insertAdjacentHTML("beforeend", `<button type="button" class="btn" id="dc-annuler">Annuler</button>`);
      zone.querySelectorAll("[data-famille]").forEach(b => b.addEventListener("click", () => jouerDc(P.choix.carte, Number(b.dataset.famille))));
      zone.querySelectorAll("[data-cible]").forEach(b => b.addEventListener("click", () => jouerDc(P.choix.carte, Number(b.dataset.cible))));
      $("dc-annuler").addEventListener("click", () => { P.choix = null; rendreControlesDc(); });
      msgDc(P.choix.type === "famille" ? "Joker : choisis la famille que le suivant devra poser." : "Ton 7 : choisis le joueur avec qui échanger ta main.");
      return;
    }
    const annoncer = v.regles.annonce && v.main.length === 2 && possibles.length > 0;
    const plus = DCX.valeur(v.dessus) === 14 ? "+4" : "+2";
    if (tiree != null) msgDc(`Tu as pioché ${laCarteDc(tiree)} : ${DCX.valeur(tiree) >= 13 ? "il" : "elle"} se pose. Tu ${DCX.valeur(tiree) >= 13 ? "le" : "la"} joues ?`);
    else if (v.cumul) msgDc(possibles.length ? `+${v.cumul} en attente : pose un ${plus} pour renchérir, ou pioche les ${v.cumul} cartes.` : `Tu n'as pas de ${plus} : pioche les ${v.cumul} cartes.`);
    else msgDc(possibles.length ? `À toi : pose ${besoinDc(v)}.` : "Aucune de tes cartes ne se pose : pioche.");
    zone.innerHTML = `${htmlAlerteDc(v)}${annoncer ? `<button type="button" class="btn btn-large dc-annonce" id="dc-annonce" aria-pressed="${P.annonce ? "true" : "false"}">${P.annonce ? "« Ultimo ! » annoncé ✓" : "Annoncer « Ultimo ! »"}</button>` : ""}
      ${tiree != null ? `<div class="rangee"><button type="button" class="btn primary" id="dc-jouer-tiree">${htmlCarteDc(tiree)}Jouer</button><button type="button" class="btn" id="dc-garder">Garder</button></div>`
        : `<button type="button" class="btn${possibles.length ? "" : " primary"} btn-large" id="dc-btn-piocher">${v.cumul ? `Piocher les ${v.cumul} cartes` : "Piocher une carte"}</button>`}`;
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    brancherAlerteDc();
    on("dc-annonce", () => { P.annonce = !P.annonce; debloquerSonCh(); if (P.annonce) effetCh("alerte", 20); rendreControlesDc(); });
    on("dc-jouer-tiree", () => toucherCarteDc(tiree)); on("dc-garder", () => envoyerDc({ a: "passer" })); on("dc-btn-piocher", piocherDc);
    if (pile && tiree == null) { pile.disabled = false; pile.classList.toggle("a-toi", !possibles.length); pile.setAttribute("aria-label", v.cumul ? `Piocher les ${v.cumul} cartes` : "Piocher une carte"); }
  }
  function toucherCarteDc(c) {
    const P = partieDc; debloquerSonCh();
    if (!P || P.anim || P.attente || P.moi == null || P.cible.gagnant != null) return;
    const v = P.cible;
    if (v.tour !== P.moi) { msgDc(`Pas encore : c'est à ${P.sieges[v.tour].pseudo} de jouer.`); return; }
    if (!monTourDc()) return;
    if (!DCX.jouableVue(v, c)) {
      vibrer(20);
      msgDc(v.ma_piochee != null ? "Après avoir pioché, tu ne peux poser que la carte que tu viens de tirer." : v.cumul ? `Seul un ${DCX.valeur(v.dessus) === 14 ? "+4" : "+2"} se pose maintenant : sinon, pioche les ${v.cumul} cartes.` : `Cette carte ne se pose pas : il faut ${besoinDc(v)}.`);
      return;
    }
    const val = DCX.valeur(c);
    if (val >= 13) { P.choix = { carte: c, type: "famille" }; return rendreControlesDc(); }
    if (v.regles.sept && val === 7 && v.main.length > 1) {
      if (P.sieges.length === 2) return jouerDc(c, 1 - P.moi);
      P.choix = { carte: c, type: "cible" }; return rendreControlesDc();
    }
    jouerDc(c, null);
  }
  function jouerDc(carte, choix) {
    const P = partieDc; if (!monTourDc()) return;
    const v = P.cible; P.choix = null;
    envoyerDc({ a: "jouer", carte, choix, annonce: v.main.length === 2 && (!!P.annonce || !v.regles.annonce) });
  }
  function piocherDc() { const P = partieDc; if (!monTourDc() || P.cible.ma_piochee != null) return; P.choix = null; envoyerDc({ a: "piocher" }); }
  // hors : « Ultimo ! » dite après coup ou « Contre ! », permis hors de son tour tant qu'un oubli est en cours.
  async function envoyerDc(action, hors) {
    const P = partieDc; debloquerSonCh();
    if (hors ? !(P && !P.anim && !P.attente && P.moi != null && P.cible.gagnant == null && P.cible.oubli != null) : !monTourDc()) return;
    if (P.mode === "solo") { if (!actionSoloDc(action)) rendreControlesDc(); return; }
    P.attente = true; P.enRoute = action.a === "jouer" ? action.carte : null; rendreControlesDc();   // la carte touchée se lève tout de suite, sans attendre le serveur
    let r = null;
    try { r = await API.rpc("dc_jouer", { p_code: salonDc.code, p_joueur: joueurDefi(), p_n: P.vu, p_action: action }); } catch (e) { toastNav("Connexion impossible : réessaie."); }
    if (partieDc !== P) return;
    P.attente = false;
    if (r && r.salon) { if (!r.ok && hors) toastNav("Trop tard !"); else if (!r.ok && r.raison === "coup") toastNav("Ce coup n'est pas permis."); return recevoirSalonDc(r.salon); }
    rendreControlesDc(); if (r && !r.ok) rafraichirSalonDc();
  }
  function majTempsDc() {
    const P = partieDc, z = $("dc-temps"); if (!P || !z || P.mode !== "salon") return;
    const aMoi = P.cible.gagnant == null && P.moi === P.cible.tour && !P.anim && !(P.moi != null && P.sieges[P.moi].auto);
    z.classList.toggle("hidden", !aMoi);
    if (aMoi) { const reste = Date.parse(P.limite) - (Date.now() + decalageDc); $("dc-jauge").style.width = Math.max(0, Math.min(100, reste / 300)) + "%"; z.classList.toggle("urgent", reste < 8000); }
    const s = $("dc-suite-txt");   // entre deux manches : le serveur distribue la suivante tout seul
    if (s && P.suite) { const sec = Math.max(0, Math.ceil((Date.parse(P.suite) - (Date.now() + decalageDc)) / 1000)); const h = sec > 0 ? `Manche ${P.cible.manche + 1} dans <b>${sec} s</b>` : `Manche ${P.cible.manche + 1} : les cartes arrivent…`; if (s.innerHTML !== h) s.innerHTML = h; }
  }

  // ---------- Fin d'une manche, puis fin de la partie ----------
  function htmlBilanDc(P, v) {
    return `<table class="classement">${DCX.classement(v).map(r => { const s = P.sieges[r.j], reste = P.finMains && P.finMains[r.j];
      return `<tr class="${s.moi ? "moi" : ""}"><td>${htmlNomSiegeDc(s, r.j, s.moi && s.pseudo !== "Toi")}${reste && reste.length ? `<div class="dc-reste" role="img" aria-label="${pluriel(reste.length, "carte")} restée${reste.length > 1 ? "s" : ""} en main">${triMainDc(reste).slice(0, 14).map(c => htmlCarteDc(c)).join("")}${reste.length > 14 ? `<span class="small">+${reste.length - 14}</span>` : ""}</div>` : ""}</td>
        <td class="num">${etoilesDc(r.manches, v.regles.but)}</td></tr>`; }).join("")}</table>`;
  }
  const cacherSuiteDc = () => { const s = $("dc-suite-zone"); if (s) { s.classList.add("hidden"); s.innerHTML = ""; } };
  function finMancheDc() {
    const P = partieDc; if (!P) return;
    const v = P.cible, z = $("dc-bilan"), gagnant = P.sieges[v.gagnant], gagne = P.moi === v.gagnant;
    if (v.champion != null) return finPartieDc();
    if (!z || P.bilanN === v.n) return;
    P.bilanN = v.n;
    msgDc(gagne ? `Tu gagnes la manche ${v.manche} !` : `${gagnant.pseudo} gagne la manche ${v.manche}.`);
    if (P.dernierJ != null) effetCh(gagne ? "maison" : "jeton", gagne ? [40, 30, 90] : 0);
    if (P.mode === "solo") journalDc("solo_manche", { gagne, manche: v.manche }); else if (P.moi != null) journalDc("manche_finie", { gagne, manche: v.manche, numero: P.numero });
    z.innerHTML = `<div class="panel dc-bilan"><h2>${gagne ? `🏅 Manche ${v.manche} pour toi !` : `Manche ${v.manche} : ${esc(gagnant.pseudo)} gagne`}</h2>${htmlBilanDc(P, v)}</div>`;
    // La suite se lit au milieu du tapis, là où l'on regarde : le détail des mains reste plus bas.
    effetDc(null); const s = $("dc-suite-zone"); s.classList.remove("hidden");
    s.innerHTML = `<p>${gagne ? "🏅 Tu gagnes" : `${esc(gagnant.pseudo)} gagne`} la manche ${v.manche}</p>${P.mode === "solo" ? `<button class="btn primary btn-large" id="dc-suite">Manche ${v.manche + 1}</button>` : `<p id="dc-suite-txt">Manche ${v.manche + 1} dans quelques secondes…</p>`}`;
    if ($("dc-suite")) $("dc-suite").addEventListener("click", mancheSuivanteSoloDc); majTempsDc();
    // Descendu plus bas dans la page (discussion, bilan) : on remonte à la table, sauf si on est en train d'écrire.
    const r = s.getBoundingClientRect(), a = document.activeElement; if ((r.top < 0 || r.bottom > innerHeight) && !(a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) s.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function finPartieDc() {
    const P = partieDc; if (!P || P.fini) return; P.fini = true;
    const v = P.cible, rangs = DCX.classement(v), champion = P.sieges[v.champion], gagne = P.moi === v.champion;
    msgDc(gagne ? "Tu remportes la partie !" : `${champion.pseudo} remporte la partie.`);
    effetCh(gagne ? "victoire" : "defaite", gagne ? [60, 40, 60, 40, 160] : 0);
    barreBac(false);
    if (P.mode === "solo") { DCX.enregistrerPartie(profilDefi(), gagne, v.scores[0]); journalDc("solo_fin", Object.assign({ gagne, coups: P.coups, joueurs: P.sieges.length, manches: v.manche }, v.regles)); }
    else if (P.moi != null) journalDc("partie_finie", { gagne, numero: P.numero, manches: v.manche });
    // La dernière carte vient d'être posée : on laisse voir la table un instant, puis la page du podium prend sa place.
    if (P.dernierJ == null) return montrerPodiumDc(rangs, gagne);
    setTimeout(() => { if (partieDc === P && ecranCourant === "cartes") montrerPodiumDc(rangs, gagne); }, 1300);
  }
  // Page de fin : podium, classement de la partie (manches gagnées, cartes restées à la dernière manche), puis (table entre amis) le cumul des victoires.
  function montrerPodiumDc(rangs, gagne) {
    const P = partieDc, v = P.cible, solo = P.mode === "solo", champion = P.sieges[v.champion];
    const nom = (s) => `${esc(s.pseudo)}${s.bot ? " 🤖" : ""}`;
    const marche = (i) => { if (!rangs[i]) return ""; const s = P.sieges[rangs[i].j], c = COUL_SIEGE_DC[rangs[i].j % 6];
      return `<li class="marche m${i + 1}" style="--coul:${c[0]};--coul-e:${c[1]}" id="dc-marche-${i + 1}"><span class="jeton${s.bot ? "" : " perso"}" aria-hidden="true">${s.bot ? "🤖" : persoSiegeDc(s, i ? 40 : 56, rangs[i].j)}</span><b>${nom(s)}</b><small>${s.moi && s.pseudo !== "Toi" ? "toi · " : ""}${pluriel(rangs[i].manches, "manche")}</small><span class="bloc"><span aria-hidden="true">${["🥇", "🥈", "🥉"][i]}</span><span class="cache">${i + 1}${i ? "e" : "er"}</span></span></li>`; };
    const membres = !solo && etatSalonDc && etatSalonDc.membres.filter(m => m.parties) || [], cumul = membres.slice().sort((x, y) => y.victoires - x.victoires || x.parties - y.parties);
    const bilan = solo ? DCX.lire(profilDefi()) : null;
    $("dc-bilan").innerHTML = ""; cacherSuiteDc();
    $("dc-fin").innerHTML = `<div class="ch-page-fin"><h2 class="titre-ecran" id="dc-titre-fin" tabindex="-1">${gagne ? "🏆 Victoire !" : `${esc(champion.pseudo)} gagne la partie`}</h2>
      <ol class="ch-podium" aria-label="Podium">${marche(0)}${marche(1)}${marche(2)}</ol>
      <div class="actions-fin">${solo ? `<button class="btn primary btn-large" id="dc-rejouer">Rejouer</button>${rangFin("dc-vers-salon", "Jouer avec des amis")}`
        : `${etatSalonDc && etatSalonDc.ouvert ? zoneRv("cartes") : ""}<button class="btn btn-large" id="dc-vers-attente">${etatSalonDc && etatSalonDc.hote ? "Changer les réglages" : "Retour à la table"}</button>${boutonAutresJeux()}`}</div>
      <div class="panel"><h2>Classement de la partie</h2><div id="dc-general">${htmlBilanDc(P, v)}</div>
        <p class="small" style="margin:10px 0 0">${pluriel(v.manche, "manche")} jouée${v.manche > 1 ? "s" : ""}. À égalité de manches, celui à qui il est resté le moins de points en main passe devant.</p>
        ${solo ? `<p class="small" style="margin:6px 0 0">Tes parties rapides : ${pluriel(bilan.victoires, "victoire")} sur ${pluriel(bilan.parties, "partie")}.</p>` : ""}</div>
      ${cumul.length > 1 ? `<div class="panel"><h2>Victoires à cette table</h2><table class="classement" id="dc-cumul">${cumul.map(m => `<tr class="${m.moi ? "moi" : ""}"><td class="rang">${1 + cumul.filter(x => x.victoires > m.victoires).length}</td><td>${htmlNomJoueur(etatSalonDc, m)}</td><td class="num">${m.victoires} sur ${pluriel(m.parties, "partie")}</td></tr>`).join("")}</table></div>` : ""}
      <div class="actions"><button class="lien-discret" id="dc-voir-table">Voir la table</button></div></div>`;
    const on = (id, f) => { const b = $(id); if (b) b.addEventListener("click", f); };
    const table = (visible) => ["ch-entete", "dc-score", "dc-scene", "dc-choix", "ch-reactions"].forEach(c => { const z = document.querySelector(`#ecran-cartes > .${c}`); if (z) z.classList.toggle("hidden", !visible); });
    on("dc-rejouer", () => lancerSoloDc(false));
    on("dc-vers-salon", ouvrirCartes);
    on("dc-vers-attente", () => { salonDc.voirAttente = P.numero; vueDc = null; recevoirSalonDc(etatSalonDc); window.scrollTo(0, 0); });
    on("dc-voir-table", () => { const b = $("dc-voir-table"), montre = b.dataset.visible !== "1"; b.dataset.visible = montre ? "1" : ""; table(montre); b.textContent = montre ? "Cacher la table" : "Voir la table"; window.scrollTo(0, 0); });
    brancherNav($("dc-fin")); if (!solo) majRv("cartes");
    table(false); window.scrollTo(0, 0); $("dc-titre-fin").focus({ preventScroll: true });
    if (gagne && P.dernierJ != null) confettis();
  }
  // Partie d'une table entre amis : un robot prend la place, et le joueur retrouve la page de la table (« Reprendre la partie » lui rend la main).
  function quitterPartieDc() {
    API.rpc("dc_quitter", { p_code: salonDc.code, p_joueur: joueurDefi() }).catch(() => {});
    salonDc.voirAttente = partieDc.numero; vueDc = null; recevoirSalonDc(etatSalonDc); window.scrollTo(0, 0);
  }

  // ---------- Réactions et discussion de la table (comme aux petits chevaux : le serveur masque les insultes) ----------
  function montrerReactionDc(j, e, t) {
    const P = partieDc; if (!P || !REACTIONS_CH[e]) return;
    P.reactions = P.reactions || {};
    if (P.reactions[j] && P.reactions[j].t >= t) return;
    P.reactions[j] = { e, t, fin: Date.now() + 2600, neuf: true };
    rendreTableDc(P.jMontre); effetCh("reaction");
    setTimeout(() => { if (partieDc === P && !P.anim) rendreTableDc(P.jMontre); }, 2650);
  }
  function envoyerReactionDc(e) {
    const P = partieDc; if (!P || P.mode !== "salon" || P.moi == null) return;
    debloquerSonCh();
    const boutons = document.querySelectorAll("#dc-reactions [data-reaction]"); boutons.forEach(b => { b.disabled = true; }); setTimeout(() => boutons.forEach(b => { b.disabled = false; }), 1100);
    montrerReactionDc(P.moi, e, Date.now());
    API.rpc("dc_reagir", { p_code: salonDc.code, p_joueur: joueurDefi(), p_reaction: e }).catch(() => {});
  }
  function htmlTchatDc(enJeu) {
    if (!tchatDc || !tchatActif()) return "";
    return `<div class="${enJeu ? "" : "panel "}ch-tchat" id="dc-tchat">${enJeu ? "" : "<h2>Discussion</h2>"}
      <div class="ch-tchat-liste" id="dc-tchat-liste" role="log" aria-live="polite" aria-label="Discussion de la table" tabindex="0"></div>
      <form class="ch-tchat-form" id="dc-tchat-form"><input class="champ" id="dc-tchat-champ" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="Écrire aux joueurs…" aria-label="Ton message aux joueurs de la table"><button class="btn primary" type="submit">Envoyer</button></form>
      <p class="small ch-tchat-note" id="dc-tchat-note" role="status">${NOTE_TCHAT}</p></div>`;
  }
  function brancherTchatDc() {
    const f = $("dc-tchat-form"), T = tchatDc; if (!f || !T) return;
    const champ = $("dc-tchat-champ"); champ.value = T.brouillon;
    champ.addEventListener("input", () => { T.brouillon = champ.value; });
    f.addEventListener("submit", (ev) => { ev.preventDefault(); direDc(); });
    rendreTchatDc(true);
  }
  const siegeDeDc = (pseudo) => partieDc && partieDc.mode === "salon" ? partieDc.sieges.findIndex(x => !x.bot && x.pseudo === pseudo) : -1;
  function rendreTchatDc(enBas) {
    const l = $("dc-tchat-liste"), T = tchatDc; if (!l || !T) return;
    const colle = enBas || l.scrollHeight - l.scrollTop - l.clientHeight < 30;
    l.innerHTML = T.messages.length ? T.messages.map(m => { const sg = siegeDeDc(m.pseudo);
      return `<p>${sg >= 0 ? puceDc(sg) + " " : ""}<b>${esc(m.pseudo)}${m.moi ? " (toi)" : ""}</b> ${esc(m.texte)}</p>`; }).join("") : `<p class="vide">Aucun message pour l'instant.</p>`;
    if (colle) l.scrollTop = l.scrollHeight;
  }
  function noteTchatDc(erreur) { const n = $("dc-tchat-note"); if (!n) return; n.textContent = erreur || NOTE_TCHAT; n.classList.toggle("err", !!erreur); }
  // jusqua : numéro du dernier message annoncé par la table (ou celui qu'on vient d'envoyer).
  async function chargerTchatDc(jusqua) {
    const T = tchatDc; if (!T || T.charge) return;
    T.charge = true;
    try {
      const r = await API.rpc("dc_messages", { p_code: T.code, p_joueur: joueurDefi(), p_apres: T.dernier });
      if (tchatDc !== T || !r || !r.ok) return;
      const neufs = r.messages.filter(m => m.id > T.dernier), premiere = !T.pret;
      T.messages = T.messages.concat(neufs).slice(-60); T.dernier = Math.max(T.dernier, jusqua || 0, ...neufs.map(m => m.id)); T.pret = true;
      if (neufs.length) rendreTchatDc(neufs.some(m => m.moi));
      const autres = neufs.filter(m => !m.moi);   // les messages déjà là à l'arrivée ne sont pas annoncés
      if (!premiere && autres.length) { annoncerMessageDc(autres[autres.length - 1]); effetCh("reaction"); }
    } catch (e) {} finally { T.charge = false; }
  }
  // Pendant la partie, la discussion est sous la table : le dernier message reçu s'affiche 4,5 s en haut du tapis.
  function annoncerMessageDc(m) {
    const d = $("dc-dit"), T = tchatDc; if (!d || !T) return;
    const sg = siegeDeDc(m.pseudo);
    d.innerHTML = `${sg >= 0 ? puceDc(sg) + " " : ""}<b>${esc(m.pseudo)}</b> ${esc(m.texte)}`;
    d.classList.remove("hidden", "neuf"); void d.offsetWidth; d.classList.add("neuf");
    clearTimeout(T.minuterie); T.minuterie = setTimeout(() => { const e = $("dc-dit"); if (e) e.classList.add("hidden"); }, 4500);
  }
  async function direDc() {
    const T = tchatDc, champ = $("dc-tchat-champ"); if (!T || !champ || T.envoi) return;
    const texte = champ.value.replace(/\s+/g, " ").trim(); if (!texte) return;
    const bouton = () => document.querySelector("#dc-tchat-form button");
    T.envoi = true; bouton().disabled = true; debloquerSonCh();
    try {
      const r = await API.rpc("dc_dire", { p_code: T.code, p_joueur: joueurDefi(), p_texte: texte });
      if (tchatDc !== T) return;
      if (r && r.ok) { T.brouillon = ""; const c = $("dc-tchat-champ"); if (c) c.value = ""; noteTchatDc(""); await chargerTchatDc(r.id); }
      else noteTchatDc(RAISONS_TCHAT[r && r.raison] || "Message non envoyé.");
    } catch (e) { if (tchatDc === T) noteTchatDc("Connexion impossible : message non envoyé."); }
    finally { T.envoi = false; const b = bouton(); if (b) b.disabled = false; }
  }
  // Joueurs de la table qu'on peut signaler : les membres, et les auteurs de messages partis depuis.
  function ciblesSalonDc() {
    const g = etatSalonDc; if (!g || !g.membre) return [];
    const l = g.membres.filter(m => !m.moi).map(m => ({ pseudo: m.pseudo, cible: { salon: g.code, pseudo: m.pseudo, jeu: "cartes", bloque: !!m.bloque } })), vus = new Set(g.membres.map(m => m.pseudo));
    (tchatDc ? tchatDc.messages : []).slice().reverse().forEach(m => { if (!m.moi && !vus.has(m.pseudo)) { vus.add(m.pseudo); l.push({ pseudo: m.pseudo, cible: { salon: g.code, message: m.id, jeu: "cartes" } }); } });
    return l;
  }
  function choisirJoueurDc() {
    const l = ciblesSalonDc();
    if (l.length === 1) return ouvrirJoueur(l[0].cible, l[0].pseudo);
    vueJoueur(l.length ? "Quel joueur ?" : "Signaler ou bloquer", l.length ? "" : "<p>Il n'y a pas d'autre joueur à cette table. Les robots 🤖 ne se signalent pas.</p>", l.map(x => [esc(x.pseudo), () => ouvrirJoueur(x.cible, x.pseudo)]).concat([["Annuler", fermerJoueur]]));
  }
  const htmlSignalerDc = () => `<div class="actions" style="margin-top:10px"><button type="button" class="lien-discret" id="dc-signaler">Signaler ou bloquer un joueur</button></div>`;
  window.addEventListener("resize", () => { if (partieDc && ecranCourant === "cartes" && !partieDc.anim) rendreMainDc(); });
