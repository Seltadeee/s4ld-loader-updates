/* S4LD loader — utilitaires d'interface : sélecteurs, erreurs, toasts, chargement, modale, contrôles, petits dessins */
(function (g) {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls) => '<svg class="i ' + (cls || '') + '"><use href="#i-' + name + '"/></svg>';

  // ------------------------------------------------------------- erreurs (codes du moteur ExtendScript)
  const ERR = {
    NO_HOST: 'Aperçu hors After Effects : ouvre le panneau dans AE (Fenêtre > Extensions > S4LD loader).',
    LICENSE: 'Licence non activée : active S4LD loader avec ta clé pour utiliser cette action.',
    NO_PROJECT:'Aucun projet ouvert dans After Effects.',
    NO_COMP: 'Aucune composition active : clique dans ta timeline puis réessaie.',
    COMP_GONE: 'La composition a été fermée ou supprimée.',
    LAYER_GONE: 'Calque introuvable : {0}. Relance l\'analyse.',
    NO_SEL: 'Sélectionne d\'abord ton (tes) calque(s) dans la timeline.',
    ONE_LAYER: 'Sélectionne un seul calque.',
    NO_SEL_TEXT: 'Preset texte : sélectionne d\'abord ton calque texte.',
    NO_SEL_LAYER: 'Ce preset anime le calque lui-même : sélectionne ton clip.',
    NO_SEL_CLIP: 'Mode « Clip sélectionné » : sélectionne d\'abord ton (tes) clip(s) dans la timeline, ou repasse en « Calque d\'effet ».',
    NO_SEL_ROTO: 'Cet effet se pose sur ton calque Roto Brush : sélectionne-le dans la timeline, puis reclique.',
    FILE_MISSING: 'Fichier introuvable : {0}',
    NO_AUDIO: '« {0} » n\'a pas de piste audio.',
    NO_NODE: 'Node.js est désactivé dans ce panneau (vérifie le manifest).',
    ITEM_GONE: 'La source du calque est introuvable dans le projet.',
    NO_AIFF: 'Modèle de sortie « AIFF » introuvable dans After Effects.',
    RENDER_FAIL: 'After Effects n\'a pas pu extraire l\'audio (file de rendu occupée ?).',
    NO_COMP_MARKERS: 'Ta version d\'After Effects ne gère pas les marqueurs de composition par script.',
    KILL_NO_MARKER: 'Aucun marqueur sur « {0} » : sélectionne le clip, mets le curseur sur le kill et appuie sur * (pavé numérique).',
    KILL_END: 'Le marqueur est sur la toute fin du clip : place-le sur le kill.',
    KILL_NOT_VIDEO: '« {0} » n\'est pas une vidéo.',
    KILL_CUT_FAIL: 'Découpe du clip impossible ({0}).',
    CTI_OUT: 'Place le curseur SUR le clip sélectionné, là où le slow doit démarrer.',
    CANT_REMAP: '« {0} » ne peut pas recevoir de time remap.',
    STRETCH: '« {0} » est étiré (stretch ≠ 100 %). Remets-le à 100 % avant.',
    NO_REMAP_KEYS: 'Ce couteau n\'a pas encore de time remap.',
    NO_TR: '« {0} » n\'a pas de time remap activé (Ctrl+Alt+T).',
    WA_KEYS: 'Mets au moins 2 clés de time remap dans la zone de travail (touches B et N).',
    NO_FX: 'Ce calque n\'a aucun effet à capturer.',
    SCRIPT_ERROR: 'Le moteur After Effects ne répond pas. Ferme et rouvre le panneau.',
    JSX_LOAD: 'Chargement du moteur impossible : {0}',
    AIFF_BAD: 'Fichier audio temporaire illisible.',
    IB_NOT_VIDEO: '« {0} » n\'est pas un fichier vidéo (précompo, image ou son) : sélectionne la vidéo de l\'edit à copier.',
    VIDEO_READ: 'Impossible de lire la vidéo ({0}). Installe ffmpeg, ou exporte-la en MP4 (H.264).',
    TXT_NO_EXE: 'Moteur de paroles absent de l\'extension (dossier bin/whisper) : réinstalle S4LD loader.',
    TXT_DL: 'Téléchargement du modèle impossible ({0}). Vérifie ta connexion puis réessaie.',
    TXT_RUN: 'La transcription a échoué : {0}',
    TXT_SHORT: 'Le passage visible du calque est trop court pour être transcrit.',
    TXT_CANCEL: 'Transcription annulée.',
    UPD_NET: 'Serveur de mises à jour injoignable ({0}). Vérifie ta connexion et réessaie.',
    UPD_SIG: 'Mise à jour refusée : elle n\'est pas signée par S4LD (fichier modifié ou faux).',
    UPD_HASH: 'Mise à jour interrompue : un fichier téléchargé est abîmé ({0}). Rien n\'a été changé, réessaie.',
    UPD_WRITE: 'Mise à jour incomplète : impossible de remplacer {0}. Ferme After Effects puis rouvre-le, et relance la mise à jour.',
    UPD_DEV: 'Copie de développement : les mises à jour automatiques ne s\'installent pas ici.',
    UPD_LIC: 'Les mises à jour sont réservées aux licences actives sur ce PC.',
    EXPORT_NO_H264: 'Le format H.264 n\'est pas disponible dans cet After Effects (il faut After Effects 2023 ou plus récent).',
    EXPORT_FPS: 'Impossible de régler le rendu à {0} i/s : passe ta compo en {0} i/s (Composition > Paramètres de composition), puis réessaie.',
    EXPORT_DIR: 'Dossier d\'export inaccessible : {0}. Choisis-en un autre.',
    EXPORT_GONE: 'L\'élément d\'export a été retiré de la file de rendu : relance l\'export.',
    FONT_MISSING:'Police introuvable dans After Effects : {0}. Choisis-en une autre dans la liste.'
  };
  function errText(e) {
    const raw = e && e.message ? e.message : String(e);
    const parts = raw.split('|'), code = parts.shift();
    return ERR[code] ? ERR[code].replace('{0}', parts.join('|')) : raw;
  }

  // ------------------------------------------------------------- retours visuels
  function status(msg) { const s = $('#statusbar'); if (s) s.textContent = msg; }
  function toast(msg, type, ms) {
    const box = $('#toasts'), t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    box.appendChild(t);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms || (type === 'err' ? 6500 : 3200));
    if (type !== 'err') status(msg);
  }
  function busy(on, msg) {
    $('#busy').hidden = !on;
    if (msg) $('#busyMsg').textContent = msg;
  }
  // Tâche longue : écran de chargement + gestion d'erreur
  async function task(label, fn) {
    busy(true, label);
    status(label);
    try { return await fn(m => { $('#busyMsg').textContent = m; status(m); }); }
    catch (e) { console.error(e); toast(errText(e), 'err'); status('Erreur : ' + errText(e)); return undefined; }
    finally { busy(false); }
  }
  // Action rapide (clic sur un couteau, un effet…) : pas d'écran de chargement
  async function quick(fn) {
    try { return await fn(); }
    catch (e) { console.error(e); toast(errText(e), 'err'); return undefined; }
  }

  // ------------------------------------------------------------- modale
  function modal(opts) {
    return new Promise(resolve => {
      const wrap = $('#modal');
      wrap.innerHTML = '<div class="modal"><h3>' + esc(opts.title) + '</h3><div class="mbody">' + (opts.html || '') + '</div><div class="actions"></div></div>';
      const acts = $('.actions', wrap);
      function onKey(e) { if (e.key === 'Escape') close(null); }
      function close(v) {
        wrap.hidden = true;
        wrap.innerHTML = '';
        document.removeEventListener('keydown', onKey);
        resolve(v);
      }
      (opts.actions || [{ label: 'OK', primary: true, value: true }]).forEach(a => {
        const b = document.createElement('button');
        b.className = 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : '');
        b.textContent = a.label;
        b.addEventListener('click', async () => {
          if (a.validate && !(await a.validate(wrap))) return;
          close(typeof a.value === 'function' ? a.value(wrap) : a.value);
        });
        acts.appendChild(b);
      });
      document.addEventListener('keydown', onKey);
      wrap.onclick = e => { if (e.target === wrap) close(null); };
      wrap.hidden = false;
      if (opts.onOpen) opts.onOpen(wrap, close);
      const first = wrap.querySelector('input[type=text],textarea');
      if (first) first.focus();
    });
  }
  const confirmBox = (title, text, okLabel, danger) => modal({
    title, html: '<p class="muted small">' + esc(text) + '</p>',
    actions: [{ label: 'Annuler', value: false }, { label: okLabel || 'OK', primary: !danger, danger: !!danger, value: true }]
  });

  // ------------------------------------------------------------- contrôles
  function seg(id, value, onChange) {
    const root = $('#' + id), btns = $$('button', root);
    const set = v => btns.forEach(b => b.classList.toggle('on', b.dataset.v === v));
    set(value);
    btns.forEach(b => b.addEventListener('click', () => { set(b.dataset.v); if (onChange) onChange(b.dataset.v); }));
    return { set, get: () => { const b = btns.filter(x => x.classList.contains('on'))[0]; return b ? b.dataset.v : null; } };
  }
  function range(id, value, fmt, onInput, onChange) {
    const r = $('#' + id), out = $('#' + id + 'Out');
    const paint = () => {
      r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%');
      if (out) out.textContent = fmt(+r.value);
    };
    r.value = value;
    paint();
    r.addEventListener('input', () => { paint(); if (onInput) onInput(+r.value); });
    r.addEventListener('change', () => { if (onChange) onChange(+r.value); });
    return { set(v) { r.value = v; paint(); }, get: () => +r.value };
  }
  function check(id, value, onChange) {
    const c = $('#' + id);
    c.checked = !!value;
    c.addEventListener('change', () => onChange(c.checked));
    return c;
  }
  function chips(root, list, current, onPick) {
    root.innerHTML = list.map(c => '<button class="chip' + (c === current ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>').join('');
    $$('.chip', root).forEach(b => b.addEventListener('click', () => onPick(b.dataset.c)));
  }

  // ------------------------------------------------------------- petits dessins
  function hiDPI(canvas) {
    const r = canvas.getBoundingClientRect(), d = g.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * d));
    canvas.height = Math.max(1, Math.round(r.height * d));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }

  // Poignées de Bézier d'un segment a -> b (mêmes règles que le moteur : courbe Flow, sinon in/out, sinon ease)
  function remapHandles(a, b) {
    const dt = b.t - a.t, dv = b.v - a.v;
    if (a.curve) return [[a.t + a.curve[0] * dt, a.v + a.curve[1] * dv], [a.t + a.curve[2] * dt, a.v + a.curve[3] * dv]];
    const outE = a.out || ((a.ease === 'easy' || a.ease === 'easyOut') ? [0, 33.33] : null);
    const inE = b.in || ((b.ease === 'easy' || b.ease === 'easyIn') ? [0, 33.33] : null);
    return [
      outE ? [a.t + outE[1] / 100 * dt, a.v + outE[0] * outE[1] / 100 * dt] : [a.t + dt / 3, a.v + dv / 3],
      inE ? [b.t - inE[1] / 100 * dt, b.v - inE[0] * inE[1] / 100 * dt] : [b.t - dt / 3, b.v - dv / 3]
    ];
  }

  // Courbe du time remap : temps vidéo en fonction du temps compo (pointillés = vitesse normale)
  function drawRemap(canvas, keys) {
    const { ctx, w, h } = hiDPI(canvas);
    ctx.fillStyle = '#100d0f';
    ctx.fillRect(0, 0, w, h);
    if (!keys || keys.length < 2) return;
    const segs = [];
    for (let i = 0; i < keys.length - 1; i++) segs.push(remapHandles(keys[i], keys[i + 1]));
    const T = keys[keys.length - 1].t || 1;
    let vmin = 0, vmax = 0;
    keys.forEach(k => { vmin = Math.min(vmin, k.v); vmax = Math.max(vmax, k.v); });
    segs.forEach(s => s.forEach(p => { vmin = Math.min(vmin, p[1]); vmax = Math.max(vmax, p[1]); }));
    vmax = Math.max(vmax, vmin + 0.05);
    const X = t => 4 + (t / T) * (w - 8), Y = v => h - 3 - ((v - vmin) / (vmax - vmin)) * (h - 6);
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(Math.min(T, vmax)), Y(Math.min(T, vmax))); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#dcaab0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(X(keys[0].t), Y(keys[0].v));
    for (let i = 0; i < segs.length; i++) {
      const a = keys[i], b = keys[i + 1], s = segs[i];
      if (a.ease === 'hold') { ctx.lineTo(X(b.t), Y(a.v)); ctx.lineTo(X(b.t), Y(b.v)); }
      else ctx.bezierCurveTo(X(s[0][0]), Y(s[0][1]), X(s[1][0]), Y(s[1][1]), X(b.t), Y(b.v));
    }
    ctx.stroke();
    ctx.fillStyle = '#f2eae9';
    keys.forEach(k => { ctx.beginPath(); ctx.arc(X(k.t), Y(k.v), 1.6, 0, Math.PI * 2); ctx.fill(); });
  }

  const fmt = {
    s: v => v.toFixed(v < 1 ? 2 : 1) + ' s',
    pct: v => Math.round(v) + ' %',
    n: v => (v ? String(v) : '∞'),
    time: s => { const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(2); }
  };

  g.UI = { $, $$, esc, icon, errText, status, toast, busy, task, quick, modal, confirmBox, seg, range, check, chips, hiDPI, drawRemap, fmt };
})(window);
