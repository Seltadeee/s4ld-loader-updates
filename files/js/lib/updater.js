/* S4LD loader — mises à jour automatiques, directement dans After Effects (sans nouveau ZIP).
   - RÉSERVÉES AUX LICENCES ACTIVES : le panneau demande la dernière version au serveur S4LD avec sa clé, son activation
     et l'empreinte de ce PC (server/worker.template.js). Sans licence valide sur ce PC : aucune mise à jour.
   - La description de la version (numéro, nouveautés, empreinte SHA-256 de chaque fichier) est SIGNÉE (Ed25519) :
     le panneau refuse toute mise à jour qui n'a pas été signée avec la clé secrète de l'éditeur
     (Documents\S4LD - Sources\Secret), même si elle vient du serveur.
   - Seuls les fichiers qui ont changé sont téléchargés ; chacun est vérifié (taille + SHA-256) avant d'être installé.
   - Copie de développement (fichier .debug présent) : on regarde s'il y a une nouvelle version, mais on n'installe
     jamais rien (sinon le dossier des sources serait écrasé).
   - Mise à jour obligatoire : si latest.json contient « min » et que la version installée est plus ancienne,
     le panneau est bloqué jusqu'à l'installation (même hors ligne, la dernière exigence connue est retenue). */
(function (g) {
  'use strict';
  const SERVER = 'https://s4ld-api.epictony9494.workers.dev';
  const PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAxMMq4iURFsY4Jo+ojzOSqfzgOXS7MreMwRxEbLJKb08=\n-----END PUBLIC KEY-----\n';
  const BASE_OK = /^https:\/\/s4ld-api\.epictony9494\.workers\.dev\/v1\/file\/$/; // fichiers : <base><sha256>

  const fs = Host.fs, pathM = Host.path;
  const crypto = Host.node('crypto'), https = Host.node('https');

  // ------------------------------------------------------------- version installée
  function current() {
    try {
      const xml = fs.readFileSync(Host.extFile('CSXS/manifest.xml'), 'utf8');
      const m = xml.match(/ExtensionBundleVersion="([\d.]+)"/);
      if (m) return m[1];
    } catch (e) { /* aperçu navigateur */ }
    return '0';
  }
  const isDev = () => !!(fs && fs.existsSync(Host.extFile('.debug')));
  function newer(a, b) { // a > b ?
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    }
    return false;
  }

  // ------------------------------------------------------------- réseau
  const Buf = () => Host.node('buffer').Buffer;
  let ticket = null; // autorisation de téléchargement donnée par le serveur avec la dernière version (1 h)

  function get(url, hops) {
    return new Promise((res, rej) => {
      if (!https) return rej(new Error('NO_NODE'));
      if ((hops || 0) > 5) return rej(new Error('UPD_NET|trop de redirections'));
      const req = https.get(url, { headers: { 'User-Agent': 'S4LD-loader', 'Cache-Control': 'no-cache', 'X-S4LD-Ticket': ticket || '' } }, r => {
        if ([301, 302, 303, 307, 308].indexOf(r.statusCode) >= 0 && r.headers.location) {
          r.resume();
          return get(new URL(r.headers.location, url).toString(), (hops || 0) + 1).then(res, rej);
        }
        if (r.statusCode === 403) { r.resume(); return rej(new Error('UPD_LIC')); }
        if (r.statusCode !== 200) { r.resume(); return rej(new Error('UPD_NET|code ' + r.statusCode)); }
        const parts = [];
        r.on('data', c => parts.push(c));
        r.on('end', () => res(Host.node('buffer').Buffer.concat(parts)));
        r.on('error', e => rej(new Error('UPD_NET|' + e.message)));
      });
      req.on('error', e => rej(new Error('UPD_NET|' + e.message)));
      req.setTimeout(30000, () => req.destroy(new Error('pas de réponse')));
    });
  }

  function post(url, body) {
    return new Promise((res, rej) => {
      if (!https) return rej(new Error('NO_NODE'));
      const data = JSON.stringify(body), u = new URL(url);
      const req = https.request({ method: 'POST', hostname: u.hostname, path: u.pathname, headers: { 'Content-Type': 'application/json', 'Content-Length': Buf().byteLength(data), 'User-Agent': 'S4LD-loader' } }, r => {
        const parts = [];
        r.on('data', c => parts.push(c));
        r.on('end', () => { let j = null; try { j = JSON.parse(Buf().concat(parts).toString('utf8')); } catch (e) { /* pas du JSON */ } res({ status: r.statusCode, body: j }); });
        r.on('error', e => rej(new Error('UPD_NET|' + e.message)));
      });
      req.on('error', e => rej(new Error('UPD_NET|' + e.message)));
      req.setTimeout(30000, () => req.destroy(new Error('pas de réponse')));
      req.end(data);
    });
  }

  // dernière version (serveur S4LD, licence obligatoire) -> { version, notes, base, files: { chemin: [sha256, taille] } } ou null
  async function fetchLatest() {
    const c = g.License && g.License.creds && g.License.creds();
    if (!c) throw new Error('UPD_LIC');
    const r = await post(SERVER + '/v1/update', { key: c.key, activation_id: c.aid, fp: c.fp });
    if (r.status === 403 || r.status === 400) throw new Error('UPD_LIC');
    if (r.status !== 200 || !r.body || !r.body.ok) throw new Error('UPD_NET|code ' + r.status);
    const doc = r.body.latest;
    if (!doc) return null; // aucune version publiée sur le serveur
    ticket = r.body.ticket || null;
    if (!doc || typeof doc.data !== 'string' || typeof doc.sig !== 'string' || !crypto || !crypto.verify) throw new Error('UPD_SIG');
    let ok = false;
    try { ok = crypto.verify(null, Buf().from(doc.data, 'utf8'), PUBLIC_KEY, Buf().from(doc.sig, 'base64')); }
    catch (e) { ok = false; }
    if (!ok) throw new Error('UPD_SIG');
    const d = JSON.parse(doc.data);
    if (d.app !== 's4ld-loader' || !d.version || !BASE_OK.test(d.base || '') || !d.files) throw new Error('UPD_SIG');
    Object.keys(d.files).forEach(p => { if (!safeRel(p) || !/^[0-9a-f]{64}$/.test(String(d.files[p][0]))) throw new Error('UPD_SIG'); });
    return d;
  }
  // chemin relatif propre, dans le dossier de l'extension (jamais « .. », jamais absolu, jamais .debug)
  const safeRel = p => /^[\w\-. /]+$/.test(p) && !/(^|\/)\.\.(\/|$)/.test(p) && !/^\//.test(p) && p !== '.debug';

  const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
  function localSha(rel) {
    try { return sha(fs.readFileSync(Host.extFile(rel))); } catch (e) { return null; }
  }

  // ------------------------------------------------------------- vérifier / installer
  let latest = null;

  // vérifiée à chaque ouverture du panneau (latest.json fait quelques Ko)
  async function check() {
    if (!Host.inCEP && !g.S4LD_UPDATER_TEST) return null;
    if (!(g.License && g.License.creds && g.License.creds())) return null; // pas de licence active : pas de mise à jour
    const d = await fetchLatest();
    if (!d) return null;
    Store.set('updCheck', Date.now());
    // « min » (facultatif) : plus petite version autorisée. Ignorée si elle dépasse la version publiée (sinon blocage sans issue).
    const min = typeof d.min === 'string' && /^\d+(\.\d+){0,3}$/.test(d.min) && !newer(d.min, d.version) ? d.min : null;
    Store.set('updMin', min); // retenue : le blocage reste actif hors ligne
    latest = d;
    return newer(d.version, current()) ? d : null;
  }

  // ------------------------------------------------------------- mise à jour obligatoire
  // Version installée < « min » du dernier latest.json signé : le panneau est bloqué (écran par-dessus tout,
  // actions After Effects refusées) jusqu'à ce que la mise à jour soit installée.
  const required = () => { const m = Store.get('updMin'); return !!(m && newer(m, current())); };
  let reqEl = null;
  function showRequired() {
    if (!required()) { if (reqEl) { reqEl.remove(); reqEl = null; } return; }
    if (!reqEl) { reqEl = document.createElement('div'); reqEl.className = 'lic upd-req'; document.body.appendChild(reqEl); }
    const d = latest && newer(latest.version, current()) ? latest : null;
    reqEl.innerHTML =
      '<div class="tt-card lic-card">' +
        '<div class="tt-avbig"><img src="assets/brand/avatar.jpg" alt=""></div>' +
        '<small class="tt-kicker">Mise à jour obligatoire</small>' +
        '<h2>' + (d ? 'Installe la ' + esc(d.version) : 'Mise à jour nécessaire') + '</h2>' +
        '<p>Ta version de S4LD loader (' + esc(current()) + ') n\'est plus utilisable. ' +
          (d ? 'Installe la mise à jour pour continuer : seuls les fichiers modifiés sont téléchargés, ta licence et tes réglages ne changent pas.'
            : 'Connecte-toi à Internet puis clique sur « Réessayer » pour la télécharger.') + '</p>' +
        (d && d.notes ? '<p class="muted small">' + esc(d.notes).replace(/\n/g, '<br>') + '</p>' : '') +
        '<p class="lic-msg" id="updReqMsg"></p>' +
        '<button class="btn primary wide" id="updReqGo">' + (d ? 'Installer la ' + esc(d.version) : 'Réessayer') + '</button>' +
      '</div>';
    const go = reqEl.querySelector('#updReqGo'), msg = reqEl.querySelector('#updReqMsg');
    const say = (t, ok) => { msg.textContent = t; msg.classList.toggle('ok', !!ok); };
    go.addEventListener('click', async () => {
      go.disabled = true;
      try {
        if (!d) { say('Vérification…', true); await run(false); if (reqEl && !latest) say(UI.errText(new Error('UPD_NET|pas de connexion'))); return; }
        const r = await install(d, t => say(t, true));
        Store.flush();
        say('S4LD loader ' + r.version + ' installé, redémarrage du panneau…', true);
        setTimeout(() => location.reload(), 600);
      } catch (e) {
        say(UI.errText(e));
      } finally { if (go.isConnected) go.disabled = false; }
    });
  }

  // onStep(texte) ; -> { version, files: n }
  async function install(d, onStep) {
    if (isDev()) throw new Error('UPD_DEV');
    await fetchLatest(); // nouveau ticket de téléchargement (celui de l'ouverture du panneau a pu expirer)
    const todo = Object.keys(d.files).filter(rel => localSha(rel) !== d.files[rel][0]);
    const total = todo.reduce((a, rel) => a + d.files[rel][1], 0);
    const os = Host.node('os');
    const stage = pathM.join(os.tmpdir(), 's4ld-update-' + d.version);
    Host.mkdirp(stage);
    // 1) tout télécharger et vérifier AVANT de toucher à l'extension
    let got = 0;
    for (let i = 0; i < todo.length; i++) {
      const rel = todo[i], want = d.files[rel];
      onStep('Téléchargement de la ' + d.version + '… ' + (total ? Math.floor(got / total * 100) : 100) + ' %');
      const buf = await get(d.base + want[0]);
      if (buf.length !== want[1] || sha(buf) !== want[0]) throw new Error('UPD_HASH|' + rel);
      const f = pathM.join(stage, rel);
      Host.mkdirp(pathM.dirname(f));
      fs.writeFileSync(f, buf);
      got += want[1];
    }
    // 2) remplacer les fichiers (écrit à côté puis renommé : jamais de fichier à moitié écrit)
    onStep('Installation de la ' + d.version + '…');
    todo.forEach(rel => {
      const dest = Host.extFile(rel), tmp = dest + '.s4ldnew';
      try {
        Host.mkdirp(pathM.dirname(dest));
        fs.copyFileSync(pathM.join(stage, rel), tmp);
        fs.renameSync(tmp, dest);
      } catch (e) {
        try { fs.unlinkSync(tmp); } catch (e2) { /* rien */ }
        throw new Error('UPD_WRITE|' + rel + ' (' + e.code + ')');
      }
    });
    try { fs.rmSync ? fs.rmSync(stage, { recursive: true, force: true }) : null; } catch (e) { /* dossier temporaire */ }
    return { version: d.version, files: todo.length };
  }

  // ------------------------------------------------------------- interface
  const { $, esc, toast, task } = UI;

  function showBar(d) {
    const bar = $('#updBar');
    if (!bar) return;
    bar.hidden = !d;
    if (d) $('#updBarText').textContent = 'Mise à jour ' + d.version + ' disponible';
  }
  function info(msg) { const el = $('#updInfo'); if (el) el.innerHTML = msg; }
  function refreshInfo(d, err) {
    const v = current();
    if (err) return info('Version installée : <b>' + esc(v) + '</b><br>Impossible de vérifier les mises à jour : ' + esc(UI.errText(err)));
    if (d) return info('Version installée : <b>' + esc(v) + '</b> — la <b>' + esc(d.version) + '</b> est disponible.');
    const lic = !!(g.License && g.License.creds && g.License.creds());
    info('Version installée : <b>' + esc(v) + '</b>' + (latest ? ' — à jour.' : '') + (isDev() ? '<br>Copie de développement : les mises à jour ne s\'installent pas ici.' : (lic ? '' : '<br>Les mises à jour arrivent ici dès que ta licence est active.')));
    const b = $('#updInstall'); if (b) b.hidden = true;
  }

  async function offer(d) {
    const notes = d.notes ? '<p class="muted small">' + esc(d.notes).replace(/\n/g, '<br>') + '</p>' : '';
    const ok = await UI.modal({
      title: 'Mise à jour ' + d.version,
      html: notes + '<p class="muted small">Seuls les fichiers modifiés sont téléchargés, puis le panneau se recharge. Ta licence et tes réglages ne changent pas.</p>',
      actions: [{ label: 'Plus tard', value: false }, { label: 'Installer', primary: true, value: true }]
    });
    if (!ok) return;
    const r = await task('Mise à jour…', step => install(d, step));
    if (!r) return;
    Store.flush();
    toast('S4LD loader ' + r.version + ' installé.', 'ok');
    setTimeout(() => location.reload(), 600);
  }

  async function run(force) {
    try {
      const d = await check();
      showBar(d);
      refreshInfo(d);
      const b = $('#updInstall');
      if (b) { b.hidden = !d || isDev(); if (d) b.lastChild.textContent = 'Installer la ' + d.version; }
      if (force && !d) toast(latest ? 'S4LD loader est à jour (' + current() + ').' : 'Vérification faite.', 'ok');
      showRequired();
      return d;
    } catch (e) {
      refreshInfo(null, e);
      if (force) toast(UI.errText(e), 'err');
      showRequired();
      return null;
    }
  }

  function init() {
    // mise à jour obligatoire en attente : actions After Effects refusées (sauf l'état de la connexion)
    if (g.License && typeof g.License.allow === 'function') {
      const allow = g.License.allow;
      g.License.allow = fn => (fn === 'ping' || !required()) && allow(fn);
    }
    showRequired(); // déjà connue (dernière vérification) : bloqué tout de suite, même hors ligne
    refreshInfo(null);
    const go = () => latest && newer(latest.version, current()) && !isDev() ? offer(latest) : toast(isDev() ? UI.errText(new Error('UPD_DEV')) : 'Aucune mise à jour à installer.', isDev() ? 'err' : '');
    if ($('#updBarBtn')) $('#updBarBtn').addEventListener('click', go);
    if ($('#updInstall')) $('#updInstall').addEventListener('click', go);
    if ($('#updCheck')) $('#updCheck').addEventListener('click', () => run(true));
    if ($('#updBarClose')) $('#updBarClose').addEventListener('click', () => showBar(null));
    // au démarrage, une fois la licence active, sans gêner le chargement du panneau ; silencieux si pas d'internet
    const later = () => setTimeout(() => run(false), 4000);
    if (g.License && g.License.whenOk) g.License.whenOk(later); else later();
  }

  g.Updater = { init, check, install, current, newer, fetchLatest, isDev, required };
})(window);
