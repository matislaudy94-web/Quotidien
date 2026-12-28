// Fonction d'envoi des notifications : la grille du jour (voir sql/2026-12-22_notifications.sql), et depuis le 28/12/2026
// les invitations et les tours de jeu entre amis (corps { "genre": "parties" }, voir sql/2026-12-28_notifications_amis.sql).
// Grille du jour : appelée toutes les heures par la base, qui présente le secret dans l'en-tête « x-notif-secret ». Elle demande à la
// base qui prévenir (n_a_envoyer : personne en dehors de l'heure choisie), envoie, puis rend compte (n_resultat).
// Elle ne garde aucun secret : les clés d'envoi sont dans la base (table privée notif_reglages), créées ici au premier
// appel. Corps facultatif { "essai": "IDENTIFIANT" } : envoi d'essai aux appareils de ce joueur, sans trace.
// À déployer sans contrôle de jeton (« verify_jwt » désactivé) : c'est le secret qui autorise l'appel.
import { creerCles, envoyer } from "./push.js";

const BASE = Deno.env.get("SUPABASE_URL") || "https://xxadgyslanxfzzszsbab.supabase.co";
const CLE = "sb_publishable_ANnBVBUMDUfcZrmmfEVtbw_B6Zo-8Jh"; // clé publique, la même que config.js
// Pas de « Quotidien » dans le titre : le téléphone affiche déjà le nom du jeu à côté (iPhone : « from Quotidien »).
const MESSAGE = { titre: "La grille du jour t'attend", texte: "4 groupes à trouver. À toi de jouer !" };

// Une invitation n'a de sens que dans la demi-heure ; « à toi de jouer » peut attendre que le téléphone se rallume.
const DUREE: Record<string, number> = { invitation: 1800, attend: 1800, tour: 43200, rejouer: 1800 };
type Appareil = { endpoint: string; p256dh: string; auth: string; p: string; titre?: string; texte?: string; genre?: string; jeu?: string; code?: string };

async function rpc(nom: string, params: Record<string, unknown>) {
  const r = await fetch(`${BASE}/rest/v1/rpc/${nom}`, { method: "POST",
    headers: { "Content-Type": "application/json", apikey: CLE, Authorization: `Bearer ${CLE}` }, body: JSON.stringify(params) });
  if (!r.ok) throw new Error(`${nom} : ${r.status}`);
  return await r.json();
}
const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const secret = req.headers.get("x-notif-secret") || "";
  if (req.method !== "POST" || secret.length < 32) return reponse({ ok: false }, 401);
  let demande: { essai?: string; genre?: string } = {};
  try { demande = await req.json(); } catch (_) { demande = {}; }
  try {
    let cles = await rpc("n_cles", { p_secret: secret });
    if (!cles || !cles.ok) return reponse({ ok: false }, 401);
    if (!cles.publique || !cles.privee) {
      const neuves = await creerCles();
      cles = await rpc("n_cles", { p_secret: secret, p_publique: neuves.publique, p_privee: neuves.privee });
    }
    const essai = typeof demande.essai === "string" && demande.essai ? demande.essai : null, parties = demande.genre === "parties";
    const liste = parties ? await rpc("n_parties", { p_secret: secret }) : await rpc("n_a_envoyer", { p_secret: secret, p_essai: essai });
    const appareils: Appareil[] = (liste && liste.appareils) || [];
    const envoyees: string[] = [], mortes: string[] = [], erreurs: unknown[] = [];
    for (let i = 0; i < appareils.length; i += 10) { // dix envois à la fois
      await Promise.all(appareils.slice(i, i + 10).map(async (a) => {
        const message = parties ? { titre: a.titre, texte: a.texte, p: a.p, genre: "parties", jeu: a.jeu, code: a.code } : { ...MESSAGE, p: a.p };
        const r = await envoyer(a, message, cles, cles.contact, fetch, parties ? { ttl: DUREE[a.genre || ""], urgence: "high", sujet: a.code ? "partie-" + a.code : "parties" } : {});
        if (r.ok) envoyees.push(a.endpoint); else if (r.mort) mortes.push(a.endpoint); else erreurs.push(r.erreur);
      }));
    }
    if (envoyees.length || mortes.length) {
      if (parties) await rpc("n_parties_resultat", { p_secret: secret, p_envoyees: envoyees, p_mortes: mortes });
      else await rpc("n_resultat", { p_secret: secret, p_envoyees: envoyees, p_mortes: mortes, p_essai: !!essai });
    }
    return reponse({ ok: true, envoyees: envoyees.length, mortes: mortes.length, erreurs });
  } catch (e) {
    return reponse({ ok: false, erreur: String((e as Error).message || e).slice(0, 120) }, 500);
  }
});
