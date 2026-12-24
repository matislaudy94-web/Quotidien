// Faux Supabase Realtime pour tests/serveur_test.js : assez de WebSocket (RFC 6455, textes courts) pour rejoindre un sujet,
// battre et diffuser un message aux autres. La vraie passerelle n'est pas joignable d'ici : voir README, « Le direct ».
const crypto = require("crypto");
module.exports = (serveur) => {
  const clients = new Set();
  const envoyer = (s, o) => { const d = Buffer.from(JSON.stringify(o)), t = d.length < 126 ? Buffer.from([0x81, d.length]) : Buffer.from([0x81, 126, d.length >> 8, d.length & 255]); try { s.write(Buffer.concat([t, d])); } catch (e) {} };
  serveur.on("upgrade", (req, s) => {
    if (!req.url.startsWith("/realtime/v1/websocket") || !/apikey=/.test(req.url)) return s.destroy();
    s.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
    const c = { s, sujets: new Set() }; clients.add(c); let tampon = Buffer.alloc(0);
    const fin = () => clients.delete(c); s.on("close", fin); s.on("error", fin); s.on("end", () => s.end());
    s.on("data", (b) => {
      tampon = Buffer.concat([tampon, b]);
      while (tampon.length >= 6) {
        let n = tampon[1] & 127, d = 2; if (n === 126) { if (tampon.length < 8) return; n = tampon.readUInt16BE(2); d = 4; }
        if (tampon.length < d + 4 + n) return; const op = tampon[0] & 15, cle = tampon.subarray(d, d + 4), corps = Buffer.from(tampon.subarray(d + 4, d + 4 + n)); tampon = tampon.subarray(d + 4 + n);
        for (let i = 0; i < n; i++) corps[i] ^= cle[i % 4];
        if (op === 8) { fin(); return s.end(); } if (op !== 1) continue;
        const m = JSON.parse(corps.toString());
        if (m.event === "heartbeat" || m.event === "phx_join") { if (m.event === "phx_join") c.sujets.add(m.topic); envoyer(s, { topic: m.topic, event: "phx_reply", payload: { status: "ok", response: {} }, ref: m.ref }); }
        else if (m.event === "broadcast" && c.sujets.has(m.topic)) clients.forEach(x => { if (x !== c && x.sujets.has(m.topic)) envoyer(x.s, { topic: m.topic, event: "broadcast", payload: m.payload, ref: null }); });
      }
    });
  });
};
