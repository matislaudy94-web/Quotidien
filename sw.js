// Service worker de Quotidien : uniquement la notification de la grille du jour (voir notification.js).
// Le navigateur le lance quand un message arrive, même si Quotidien est fermé. Il n'intercepte aucune requête et ne
// met rien en cache : le jeu se charge exactement comme avant, avec ou sans lui.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// Adresse ouverte par la notification : le lien personnel du joueur, avec « n=1 » pour que la visite soit classée
// « venue par la notification » et non « retour spontané ».
function adresse(p) {
  const id = String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return self.registration.scope + (id ? "?p=" + id + "&n=1" : "?n=1");
}

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  e.waitUntil(self.registration.showNotification(String(d.titre || "La grille du jour t'attend").slice(0, 60), {
    body: String(d.texte || "4 groupes à trouver. À toi de jouer !").slice(0, 160),
    icon: "icones/icone-192.png", badge: "icones/icone-192.png",
    tag: "grille-du-jour", // une seule notification à la fois : celle du jour remplace celle de la veille
    data: { url: adresse(d.p) },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenetres) => {
    // Quotidien déjà ouvert : on y revient et on recharge sur la grille du jour ; sinon on l'ouvre.
    const f = fenetres.find(c => c.url.indexOf(self.registration.scope) === 0);
    if (f && f.navigate) return f.navigate(url).then(c => (c || f).focus()).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
