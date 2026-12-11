/* S4LD loader — licence : une clé = un PC.
   Clés vendues avec Polar.sh (API publique « customer-portal » : aucun jeton secret dans l'extension).
   - Activation : la clé est liée à l'empreinte de ce PC (ID machine Windows / UUID Mac) ; la limite
     d'activations (1) se règle dans Polar, sur le bénéfice « License Keys ».
   - Le fichier de licence local est signé avec cette empreinte : copié sur un autre PC, il ne vaut rien.
   - Revérifiée en ligne à chaque lancement puis toutes les 6 h ; hors ligne, tolérance de graceDays jours.
   - Tant que la licence n'est pas valide, Host.call refuse les actions After Effects (code LICENSE). */
(function (g) {
  'use strict';
  const { esc, toast } = UI;
  const CFG = Object.assign({ organizationId: '', benefitId: '', sandbox: false, buyUrl: '', portalUrl: '', graceDays: 7 }, g.S4LD_LICENSE || {});
  const API = 'https://api.polar.sh/v1'; // toujours la vraie boutique (plus de boutique de test dans les fichiers livrés)
  const os = Host.node('os'), crypto = Host.node('crypto'), cp = Host.node('child_process'), https = Host.node('https');
  const fs = Host.fs, path = Host.path;
  const FILE = (Store.root && path) ? path.join(Store.root, 'license.dat') : null;
  const LS_KEY = 's4ld-lic', PREVIEW_KEY = 's4ld-lic-preview';
  const SALT = 'S4LD.loader/lic/v1/7f3c91e2';
  const DAY = 864e5, RECHECK = 6 * 36e5;
  const ALWAYS = { ping: 1, labelColors: 1 };        // appels autorisés même verrouillé (état de la connexion à AE)
  const real = !!(Host.inCEP && os && crypto);        // vrai panneau dans AE (sinon aperçu navigateur)

  const MSG = {
    EMPTY: 'Colle ta clé de licence.',
    BAD_KEY: 'Clé inconnue. Copie-la exactement depuis ton espace client Polar.',
    LIMIT: 'Cette clé est déjà activée sur un autre PC (1 licence = 1 PC). Pour changer de PC, désactive-la d\'abord sur l\'ancien : Réglages > Licence.',
    DISABLED: 'Cette clé a été désactivée (remboursement ou partage).',
    WRONG_PRODUCT: 'Cette clé n\'est pas une licence S4LD loader.',
    NET: 'Pas de connexion à internet : impossible de vérifier la clé.',
    RATE: 'Trop d\'essais d\'un coup : réessaie dans une minute.',
    SERVER: 'Le serveur de licences ne répond pas, réessaie dans un moment.',
    REVOKED: 'Ta licence n\'est plus active sur ce PC : réactive-la avec ta clé.',
    OFFLINE: 'Connecte-toi à internet : S4LD loader vérifie ta licence au moins une fois tous les ' + CFG.graceDays + ' jours.',
    PREVIEW: 'Aperçu : l\'activation ne marche que dans After Effects.'
  };

  // ------------------------------------------------------------- empreinte du PC
  let fpCache = null;
  function machineId() {
    if (!cp) return '';
    try {
      if (Host.isWin) {
        const out = cp.execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid /reg:64', { encoding: 'utf8', windowsHide: true, timeout: 4000 });
        const m = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out);
        return m ? m[1].toLowerCase() : '';
      }
      const out = cp.execSync('ioreg -rd1 -c IOPlatformExpertDevice', { encoding: 'utf8', timeout: 4000 });
      const m = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out);
      return m ? m[1].toLowerCase() : '';
    } catch (e) { return ''; }
  }
  function fingerprint() {
    if (fpCache) return fpCache;
    const cpus = os.cpus() || [];
    const raw = [machineId() || os.hostname(), os.platform(), os.arch(), ((cpus[0] || {}).model || '').trim(), cpus.length].join('|');
    return (fpCache = crypto.createHash('sha256').update(SALT + raw).digest('hex').slice(0, 40));
  }
  const pcName = () => String((os && os.hostname()) || 'PC').slice(0, 60);
  const sign = r => crypto.createHmac('sha256', SALT + fingerprint()).update([r.key, r.aid, r.fp, r.ok, r.label].join('|')).digest('hex');

  // ------------------------------------------------------------- licence enregistrée sur ce PC
  const enc = s => btoa(unescape(encodeURIComponent(s)));
  const dec = s => decodeURIComponent(escape(atob(s)));
  function readRec() {
    let txt = null;
    try { if (fs && FILE && fs.existsSync(FILE)) txt = fs.readFileSync(FILE, 'utf8'); } catch (e) { /* illisible */ }
    if (!txt) { try { txt = localStorage.getItem(LS_KEY); } catch (e) { /* pas de stockage */ } }
    if (!txt) return null;
    try {
      const r = JSON.parse(dec(txt.trim()));
      if (!r || !r.key || !r.aid || r.fp !== fingerprint() || r.sig !== sign(r)) return null; // copiée d'un autre PC ou modifiée
      return r;
    } catch (e) { return null; }
  }
  function writeRec(r) {
    let txt = '';
    if (r) { r.sig = sign(r); txt = enc(JSON.stringify(r)); }
    try {
      if (fs && FILE) {
        if (txt) { Host.mkdirp(Store.root); fs.writeFileSync(FILE, txt, 'utf8'); }
        else if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
      }
    } catch (e) { console.warn('licence', e); }
    try { if (txt) localStorage.setItem(LS_KEY, txt); else localStorage.removeItem(LS_KEY); } catch (e) { /* pas de stockage */ }
  }

  // ------------------------------------------------------------- serveur Polar
  function post(route, body) {
    const data = JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (https) {
      return new Promise((resolve, reject) => {
        const u = new URL(API + route);
        headers['Content-Length'] = new TextEncoder().encode(data).length;
        const rq = https.request({ method: 'POST', hostname: u.hostname, path: u.pathname, headers, timeout: 12000 }, res => {
          let txt = '';
          res.setEncoding('utf8');
          res.on('data', c => { txt += c; });
          res.on('end', () => { let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) { /* pas du JSON */ } resolve({ status: res.statusCode, body: j }); });
        });
        rq.on('timeout', () => rq.destroy(new Error('timeout')));
        rq.on('error', () => reject(new Error('NET')));
        rq.end(data);
      });
    }
    return fetch(API + route, { method: 'POST', headers, body: data }).then(
      res => res.text().then(t => { let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* pas du JSON */ } return { status: res.status, body: j }; }),
      () => { throw new Error('NET'); });
  }
  function failCode(r) {
    const s = r.status, d = r.body ? String(r.body.detail || r.body.error || '') : '';
    if (s === 429) return 'RATE';
    if (!s || s >= 500) return 'SERVER';
    if (s === 403) return /revok|disabl|expir/i.test(d) ? 'DISABLED' : 'LIMIT';
    if (s === 400 || s === 404 || s === 422) return 'BAD_KEY';
    return 'SERVER';
  }

  // ------------------------------------------------------------- état
  let rec = null, state = 'boot', reason = '', waiters = [];
  const unlocked = () => state === 'ok' || state === 'preview'; // preview : seulement hors After Effects (aperçu navigateur)
  function setState(s, why) {
    state = s; reason = why || '';
    if (s === 'locked') showLock(); else hideLock();
    renderCard();
    if (unlocked()) { const w = waiters; waiters = []; w.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }
  }

  async function check() {
    if (!rec) return false;
    const body = { key: rec.key, organization_id: CFG.organizationId, activation_id: rec.aid };
    if (CFG.benefitId) body.benefit_id = CFG.benefitId;
    let r;
    try { r = await post('/customer-portal/license-keys/validate', body); } catch (e) { return offline(); }
    const v = r.body || {}, a = v.activation;
    if (r.status === 200 && a && a.id === rec.aid && a.meta && a.meta.fp === rec.fp) {
      rec.ok = Date.now(); writeRec(rec);
      if (state !== 'ok') setState('ok'); else renderCard();
      return true;
    }
    if (r.status === 429 || !r.status || r.status >= 500) return offline();
    writeRec(rec = null);                       // désactivée, remboursée, ou activation supprimée dans Polar
    setState('locked', 'REVOKED');
    return false;
  }
  function offline() {
    if (Date.now() - rec.ok > CFG.graceDays * DAY) { if (state !== 'locked' || reason !== 'OFFLINE') setState('locked', 'OFFLINE'); }
    else if (state !== 'ok') setState('ok');
    return false;
  }

  async function activate(key) {
    key = String(key || '').trim();
    if (!key) throw new Error('EMPTY');
    if (!real) throw new Error('PREVIEW');
    const fp = fingerprint();
    let r;
    try { r = await post('/customer-portal/license-keys/activate', { key, organization_id: CFG.organizationId, label: pcName(), meta: { fp } }); }
    catch (e) { throw new Error('NET'); }
    if (r.status !== 200 || !r.body || !r.body.id) throw new Error(failCode(r));
    const lk = r.body.license_key || {};
    if (CFG.benefitId && lk.benefit_id && lk.benefit_id !== CFG.benefitId) {
      post('/customer-portal/license-keys/deactivate', { key, organization_id: CFG.organizationId, activation_id: r.body.id }).catch(() => null);
      throw new Error('WRONG_PRODUCT');
    }
    rec = { key, aid: r.body.id, fp, ok: Date.now(), label: pcName() };
    writeRec(rec);
    setState('ok');
  }

  async function deactivate() {
    if (!rec) return;
    let r;
    try { r = await post('/customer-portal/license-keys/deactivate', { key: rec.key, organization_id: CFG.organizationId, activation_id: rec.aid }); }
    catch (e) { throw new Error('NET'); }
    if (r.status !== 204 && r.status !== 200 && r.status !== 404) throw new Error(failCode(r));
    writeRec(rec = null);
    setState('locked', '');
  }

  // ------------------------------------------------------------- écran de verrouillage
  let lockEl = null;
  function showLock() {
    if (!lockEl) { lockEl = document.createElement('div'); lockEl.className = 'lic'; document.body.appendChild(lockEl); }
    const retry = reason === 'OFFLINE' && !!rec;
    const links = (CFG.buyUrl ? '<button class="btn sm" data-url="' + esc(CFG.buyUrl) + '">Acheter une licence</button>' : '') +
      (CFG.portalUrl ? '<button class="btn sm ghost" data-url="' + esc(CFG.portalUrl) + '">Espace client</button>' : '') +
      (!real ? '<button class="btn sm ghost" id="licPreview">Continuer en aperçu</button>' : '');
    lockEl.innerHTML =
      '<div class="tt-card lic-card">' +
        '<div class="tt-avbig"><img src="assets/brand/avatar.jpg" alt=""></div>' +
        '<small class="tt-kicker">' + (retry ? 'Vérification' : 'Licence') + '</small>' +
        '<h2>' + (retry ? 'Vérifie ta licence' : 'Active S4LD loader') + '</h2>' +
        '<p>' + (retry ? esc(MSG.OFFLINE) : 'Colle la clé de ton achat : elle est dans ton <b>espace client Polar</b> (lien dans le mail de commande). Elle sera liée à <b>ce PC</b>.') + '</p>' +
        (retry ? '' : '<label class="lic-field"><input id="licKey" type="text" spellcheck="false" autocomplete="off" placeholder="Ta clé de licence"></label>') +
        '<p class="lic-msg" id="licMsg">' + (reason && reason !== 'OFFLINE' ? esc(MSG[reason] || reason) : '') + '</p>' +
        '<button class="btn primary wide" id="licGo">' + (retry ? 'Réessayer' : 'Activer') + '</button>' +
        (links ? '<div class="tt-btns">' + links + '</div>' : '') +
        '<small class="lic-note">1 licence = 1 PC. Pour la déplacer : Réglages &gt; Licence &gt; Désactiver ce PC.</small>' +
      '</div>';
    const go = lockEl.querySelector('#licGo'), input = lockEl.querySelector('#licKey'), msg = lockEl.querySelector('#licMsg');
    const say = (t, ok) => { msg.textContent = t; msg.classList.toggle('ok', !!ok); };
    async function run() {
      go.disabled = true; say(retry ? 'Vérification…' : 'Activation…', true);
      try {
        if (retry) { if (!(await check()) && lockEl.isConnected) say(MSG.NET); }
        else { await activate(input.value); toast('Licence activée sur ce PC. Bon édit !', 'ok'); }
      } catch (e) {
        say(MSG[e.message] || e.message);
        lockEl.classList.remove('shake'); void lockEl.offsetWidth; lockEl.classList.add('shake');
      } finally { go.disabled = false; }
    }
    go.addEventListener('click', run);
    if (input) {
      input.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
      setTimeout(() => input.focus(), 60);
    }
    lockEl.querySelectorAll('[data-url]').forEach(b => b.addEventListener('click', () => Host.openURL(b.dataset.url)));
    const pv = lockEl.querySelector('#licPreview');
    if (pv) pv.addEventListener('click', () => { try { localStorage.setItem(PREVIEW_KEY, '1'); } catch (e) { /* pas de stockage */ } setState('preview'); });
  }
  function hideLock() { if (lockEl) { lockEl.remove(); lockEl = null; } }

  // ------------------------------------------------------------- carte Réglages > Licence
  const mask = k => (k.length > 8 ? '••••' + k.slice(-6) : k);
  function ago(t) {
    const m = Math.round((Date.now() - t) / 6e4);
    if (m < 1) return 'à l\'instant';
    if (m < 60) return 'il y a ' + m + ' min';
    if (m < 1440) return 'il y a ' + Math.round(m / 60) + ' h';
    return 'il y a ' + Math.round(m / 1440) + ' j';
  }
  function renderCard() {
    const info = document.getElementById('licInfo');
    if (!info) return;
    let html;
    if (!real) html = 'Aperçu hors After Effects : la licence s\'active et se vérifie dans AE.';
    else if (rec) html = 'Clé <code>' + esc(mask(rec.key)) + '</code><br>Activée sur <b>' + esc(rec.label) + '</b><br>Dernière vérification : ' + ago(rec.ok);
    else html = 'Pas de licence active sur ce PC.';
    info.innerHTML = html;
    document.getElementById('licOff').hidden = !rec;
    document.getElementById('licPortal').hidden = !CFG.portalUrl;
  }
  function bindCard() {
    const off = document.getElementById('licOff'), portal = document.getElementById('licPortal');
    if (!off) return;
    off.addEventListener('click', async () => {
      const ok = await UI.confirmBox('Désactiver ce PC',
        'Ta licence sera libérée : tu pourras l\'activer sur un autre PC. Ici, le panneau sera verrouillé jusqu\'à ce que tu la réactives.', 'Désactiver', true);
      if (!ok) return;
      try { await deactivate(); toast('Licence désactivée sur ce PC.', 'ok'); }
      catch (e) { toast(MSG[e.message] || e.message, 'err', 7000); }
    });
    portal.addEventListener('click', () => Host.openURL(CFG.portalUrl));
  }

  // ------------------------------------------------------------- démarrage
  function start() {
    bindCard();
    if (!real) {
      let seen = false;
      try { seen = localStorage.getItem(PREVIEW_KEY) === '1'; } catch (e) { /* pas de stockage */ }
      return setState(seen ? 'preview' : 'locked', '');
    }
    if (!CFG.organizationId || !CFG.benefitId) return setState('locked', ''); // config incomplète : on bloque, on ne débloque jamais
    rec = readRec();
    if (!rec) return setState('locked', '');
    if (Date.now() - rec.ok > CFG.graceDays * DAY) setState('locked', 'OFFLINE'); else setState('ok');
    check();
    setInterval(() => { if (rec) check(); }, RECHECK);
  }

  g.License = {
    start, activate, deactivate, check,
    get state() { return state; },
    allow: fn => unlocked() || !!ALWAYS[fn],
    // clé + activation de ce PC, pour le serveur de contenu (js/lib/content.js) ; null tant que la licence n'est pas active
    creds: () => (state === 'ok' && rec ? { key: rec.key, aid: rec.aid, fp: rec.fp } : null),
    whenOk(fn) { if (unlocked()) fn(); else waiters.push(fn); }
  };
})(window);
