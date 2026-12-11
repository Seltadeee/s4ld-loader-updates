/* S4LD loader — contenu (couteaux, courbes, effets, green screens) envoyé par le serveur S4LD
   (server/worker.template.js), et seulement à une licence active : le serveur vérifie la clé, l'activation ET l'empreinte
   de ce PC auprès de Polar. Sans licence valide, le panneau n'a aucun couteau / effet / green screen.
   - Gardé en cache chiffré sur ce PC (content.dat, lié à l'empreinte du PC) : marche hors ligne tant que la
     licence est valide (7 jours sans internet, voir license.js).
   - Copie de développement (fichier .debug) ou aperçu navigateur : les fichiers data/*.js locaux sont chargés.
   - Ailleurs, ils ne sont jamais chargés (ni livrés) : des data/*.js restés sur le disque d'une ancienne version sont ignorés. */
(function (g) {
  'use strict';
  const KINDS = ['knives', 'knifeCurves', 'effects', 'greenscreens'];
  const fs = Host.fs, path = Host.path, crypto = Host.node('crypto'), https = Host.node('https');
  const Buffer = (Host.node('buffer') || {}).Buffer || g.Buffer;
  const FILE = Store.root && path ? path.join(Store.root, 'content.dat') : null;
  const dev = !Host.inCEP || !!(fs && fs.existsSync(Host.extFile('.debug')));
  const url = () => (g.S4LD_LICENSE && g.S4LD_LICENSE.contentUrl) || '';

  g.CFX_DATA = g.CFX_DATA || {};
  // local | waiting | ok | denied | otherpc | offline | error
  let state = dev ? 'local' : 'waiting', warned = false;
  if (!dev) KINDS.forEach(k => { g.CFX_DATA[k] = []; });
  // copie de développement / aperçu : fichiers locaux, chargés tout de suite (avant les onglets, comme avant)
  else if (g.document && document.readyState === 'loading') ['knives', 'effects', 'greenscreens'].forEach(n => document.write('<script src="data/' + n + '.js"><\/script>'));

  const MSG = {
    waiting: 'Chargement du contenu…',
    denied: 'Contenu refusé : ta licence n\'est pas valide.',
    otherpc: 'Contenu refusé : cette licence a été activée sur un autre PC. Désactive-la là-bas puis réactive-la ici (Réglages > Licence).',
    offline: 'Connecte-toi à internet une fois pour télécharger le contenu (couteaux, effets, green screens).',
    error: 'Le serveur de contenu ne répond pas, réessaie dans un moment.'
  };

  // ------------------------------------------------------------- cache chiffré (AES-256-GCM, clé liée au PC)
  const keyOf = fp => crypto.createHash('sha256').update('S4LD.content/v1|' + fp).digest();
  function readCache(fp) {
    try {
      if (!FILE || !fs.existsSync(FILE)) return null;
      const raw = Buffer.from(fs.readFileSync(FILE, 'utf8'), 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', keyOf(fp), raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(12, 28));
      const j = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
      return j && j.v && valid(j.content) ? j : null;
    } catch (e) { return null; } // copié d'un autre PC, modifié ou illisible
  }
  function writeCache(fp, obj) {
    try {
      const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyOf(fp), iv);
      const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
      Host.mkdirp(Store.root);
      fs.writeFileSync(FILE, Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'), 'utf8');
    } catch (e) { console.warn('contenu', e); }
  }
  function clearCache() { try { if (FILE && fs.existsSync(FILE)) fs.unlinkSync(FILE); } catch (e) { /* rien */ } }
  const valid = c => !!(c && KINDS.every(k => Array.isArray(c[k])));

  // ------------------------------------------------------------- réseau
  function post(u, body) {
    return new Promise((resolve, reject) => {
      if (!https) return reject(new Error('NET'));
      const data = JSON.stringify(body), p = new URL(u);
      const rq = https.request({
        method: 'POST', hostname: p.hostname, port: p.port || undefined, path: p.pathname, timeout: 20000,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': Buffer.byteLength(data), 'User-Agent': 'S4LD-loader' }
      }, res => {
        const parts = []; let size = 0;
        res.on('data', c => { size += c.length; if (size > 8 * 1024 * 1024) rq.destroy(new Error('trop gros')); else parts.push(c); });
        res.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch (e) { /* pas du JSON */ } resolve({ status: res.statusCode, body: j }); });
      });
      rq.on('timeout', () => rq.destroy(new Error('timeout')));
      rq.on('error', () => reject(new Error('NET')));
      rq.end(data);
    });
  }

  // ------------------------------------------------------------- appliquer
  function apply(content) {
    KINDS.forEach(k => { g.CFX_DATA[k] = content ? content[k] : []; });
    ['TabKnives', 'TabEffects', 'TabGreen'].forEach(t => { try { if (g[t] && g[t].render) g[t].render(); } catch (e) { console.error(e); } });
  }
  let busy = null;
  function load() {
    if (dev || busy) return busy || Promise.resolve(state);
    busy = (async () => {
      const c = g.License && g.License.creds && g.License.creds();
      if (!c) return state;
      const cached = readCache(c.fp);
      if (cached) { state = 'ok'; apply(cached.content); }
      if (!url()) { if (!cached) fail('error'); return state; }
      let r;
      try { r = await post(url(), { key: c.key, activation_id: c.aid, fp: c.fp, have: cached ? cached.v : '' }); }
      catch (e) { if (!cached) fail('offline'); return state; }
      const b = r.body || {};
      if (r.status === 200 && b.ok && b.same && cached) return state;
      if (r.status === 200 && b.ok && valid(b.content)) {
        writeCache(c.fp, { v: b.v, content: b.content });
        state = 'ok'; apply(b.content);
        return state;
      }
      if (r.status === 403) { clearCache(); fail(b.error === 'OTHER_PC' ? 'otherpc' : 'denied'); return state; } // licence refusée par le serveur
      if (!cached) fail(r.status === 400 ? 'denied' : 'error');
      return state;
    })().finally(() => { busy = null; });
    return busy;
  }
  function fail(s) {
    state = s; apply(null);
    if (!warned && g.UI && UI.toast) { warned = true; UI.toast(MSG[s] || MSG.error, s === 'offline' ? 'warn' : 'err', 6000); }
  }

  // message à afficher dans une grille vide (couteaux, effets, green screens)
  const emptyText = def => MSG[state] || def;

  if (g.License && g.License.whenOk) g.License.whenOk(() => { load(); });
  g.Content = { load, emptyText, get state() { return state; }, isLocal: () => dev };
})(window);
