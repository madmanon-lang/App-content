/* Espace client : onglets par défaut selon le type, et import de l'export de l'artefact Claude post par post
   (évite les limites d'envoi de l'hébergement). */
(() => {
  "use strict";
  // Changer de type coche les onglets habituels de ce type.
  const types = document.getElementById("fc-types"), tabs = document.getElementById("fc-tabs");
  if (types && tabs && window.FC_ADMIN && FC_ADMIN.types) {
    types.addEventListener("change", e => {
      const def = FC_ADMIN.types[e.target.value];
      if (!def) return;
      tabs.querySelectorAll("input[type=checkbox]").forEach(c => { c.checked = def.includes(c.value); });
    });
  }

  const btn = document.getElementById("fc-import-btn");
  const input = document.getElementById("fc-import-file");
  const out = document.getElementById("fc-import-status");
  if (!btn || !input || !window.FC_ADMIN) return;

  const say = (msg, err) => { out.textContent = msg; out.style.color = err ? "#b32d2e" : ""; };
  const call = async (path, opt) => {
    const r = await fetch(FC_ADMIN.rest + path, { method: "POST", credentials: "same-origin", headers: Object.assign({ "X-WP-Nonce": FC_ADMIN.nonce }, opt.headers || {}), body: opt.body });
    let d = null; try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error((d && d.message) || ("Erreur " + r.status));
    return d;
  };
  const toBlob = b64 => {
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const type = b64.startsWith("iVBOR") ? "image/png" : b64.startsWith("UklGR") ? "image/webp" : "image/jpeg";
    return new Blob([bytes], { type });
  };

  btn.addEventListener("click", async () => {
    const file = input.files && input.files[0];
    if (!file) { say("Choisis d'abord le fichier feed-export.json.", true); return; }
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { say("Ce fichier n'est pas un export valide.", true); return; }
    if (!data || !Array.isArray(data.tiles)) { say("Ce fichier n'est pas un export du feed.", true); return; }
    const feed = btn.dataset.feed;
    btn.disabled = true;
    const warnings = [];
    try {
      const s = data.settings || {};
      const patch = {};
      if (s.color) patch.color = s.color;
      if (s.ratio) patch.ratio = s.ratio;
      if (Array.isArray(s.months)) patch.months = s.months;
      if (Object.keys(patch).length) await call("feeds/" + feed + "/settings", { headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const reviews = data.reviews || {};
      let n = 0;
      for (const t of data.tiles) {
        n++;
        say("Import en cours… post " + n + " sur " + data.tiles.length);
        const form = new FormData();
        form.append("tile", JSON.stringify({ pos: t.pos, date: t.date, subject: t.subject, kind: t.kind, format: t.format, reel: t.reel, folder: t.folder }));
        if (reviews[t.id]) form.append("review", JSON.stringify(reviews[t.id]));
        if (t.media && t.media.data) {
          form.append("file", toBlob(t.media.data), "visuel.jpg");
          form.append("media_type", t.media.type || "image");
          form.append("media_name", t.media.name || "");
        }
        const res = await call("feeds/" + feed + "/import", { body: form });
        if (res && res.warning) warnings.push("« " + (t.subject || "post") + " » : " + res.warning);
      }
      say("Import terminé : " + n + " post" + (n > 1 ? "s" : "") + " ajouté" + (n > 1 ? "s" : "") + "." + (warnings.length ? " Visuels non importés : " + warnings.join(" ; ") : ""), !!warnings.length);
    } catch (e) {
      say("L'import s'est arrêté : " + e.message + ". Les posts déjà importés sont conservés.", true);
    } finally {
      btn.disabled = false;
    }
  });
})();
