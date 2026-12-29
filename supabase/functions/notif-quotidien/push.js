// Envoi d'une notification « Web Push » sans aucune bibliothèque : seulement les fonctions de chiffrement standard
// (Web Crypto), présentes dans l'environnement des fonctions Supabase comme dans Node (tests/test_notification.js).
// - jetonVapid : la signature qui prouve au service de notification que l'envoi vient bien de Quotidien (RFC 8292).
// - chiffrer : le message, lisible par le seul appareil du joueur (RFC 8291, « aes128gcm »).
// - envoyer : la requête vers l'adresse de l'abonnement.
const enc = new TextEncoder();
export const b64u = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deb64u = (t) => Uint8Array.from(atob(String(t).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const coller = (...parts) => { const r = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { r.set(p, i); i += p.length; } return r; };

// Paire de clés d'envoi, tirée une seule fois (première exécution de la fonction) puis gardée par la base.
export async function creerCles() {
  const paire = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { publique: b64u(await crypto.subtle.exportKey("raw", paire.publicKey)), privee: JSON.stringify(await crypto.subtle.exportKey("jwk", paire.privateKey)) };
}

// En-tête « Authorization » : un jeton signé, valable 12 heures, pour le service de notification visé.
export async function jetonVapid(endpoint, cles, contact, maintenant = Date.now()) {
  const cle = await crypto.subtle.importKey("jwk", JSON.parse(cles.privee), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const tete = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corps = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(maintenant / 1000) + 12 * 3600, sub: contact })));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, cle, enc.encode(tete + "." + corps));
  return `vapid t=${tete}.${corps}.${b64u(signature)}, k=${cles.publique}`;
}

// Message chiffré pour un appareil : p256dh et auth viennent de son abonnement.
export async function chiffrer(clair, p256dh, auth) {
  const cleAppareil = deb64u(p256dh), secretAppareil = deb64u(auth);
  const paire = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const clePublique = new Uint8Array(await crypto.subtle.exportKey("raw", paire.publicKey));
  const appareil = await crypto.subtle.importKey("raw", cleAppareil, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const partage = await crypto.subtle.deriveBits({ name: "ECDH", public: appareil }, paire.privateKey, 256);
  const deriver = async (secret, sel, info, bits) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sel, info },
    await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]), bits));
  const ikm = await deriver(partage, secretAppareil, coller(enc.encode("WebPush: info\0"), cleAppareil, clePublique), 256);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const cle = await deriver(ikm, sel, enc.encode("Content-Encoding: aes128gcm\0"), 128);
  const nonce = await deriver(ikm, sel, enc.encode("Content-Encoding: nonce\0"), 96);
  const aes = await crypto.subtle.importKey("raw", cle, "AES-GCM", false, ["encrypt"]);
  // Un seul enregistrement : le texte, puis l'octet 2 qui marque le dernier.
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, coller(clair, Uint8Array.of(2))));
  // En-tête : sel (16), taille d'enregistrement (4 octets, 4096), longueur de la clé (1), clé publique de l'envoi (65).
  return coller(sel, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(clePublique.length), clePublique, chiffre);
}

// Le « sujet » (Topic) d'un message : 32 caractères au plus, de l'alphabet base64 des adresses. Apple le lit vraiment comme du
// base64 et refuse tout l'envoi (400, BadWebPushTopic) si sa longueur ne va pas : « partie- » et un code de 6 caractères en font
// 13, et aucune invitation n'arrivait sur iPhone (29/12/2026). On complète donc à un multiple de 4.
export const sujetSur = (t) => { let s = String(t).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32); while (s.length % 4) s += "-"; return s; };

// Réponse : { ok } si le service a accepté, { mort } si l'appareil n'existe plus (abonnement à retirer), sinon { erreur }.
// reglages : { ttl, urgence, sujet } ; sans eux, ceux de la grille du jour.
export async function envoyer(appareil, message, cles, contact, requete = fetch, reglages = {}) {
  try {
    const partir = async (sujet) => requete(appareil.endpoint, { method: "POST", headers: {
      Authorization: await jetonVapid(appareil.endpoint, cles, contact),
      "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
      TTL: String(reglages.ttl || 43200),      // l'appareil éteint a ce temps (12 heures) pour le recevoir ; après, le message est abandonné
      Urgency: reglages.urgence || "normal", ...(sujet ? { Topic: sujet } : {}), // un message pas encore livré est remplacé par le suivant du même sujet
    }, body: await chiffrer(enc.encode(JSON.stringify(message)), appareil.p256dh, appareil.auth) });
    let r = await partir(reglages.sujet ? sujetSur(reglages.sujet) : "grille-du-jour");
    if (r.status === 400) r = await partir(null);   // un service qui refuse le sujet : mieux vaut un message sans sujet que pas de message
    if (r.status === 404 || r.status === 410) return { mort: true };
    if (r.status >= 200 && r.status < 300) return { ok: true };
    let raison = ""; try { raison = String(JSON.parse(await r.text()).reason || "").replace(/[^A-Za-z]/g, "").slice(0, 40); } catch (_) { /* pas de détail */ }
    return { erreur: raison ? `${r.status} ${raison}` : r.status };
  } catch (e) { return { erreur: String(e && e.message || e).slice(0, 80) }; }
}
