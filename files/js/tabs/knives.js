/* Onglet 4 — couteaux : un clic = slow + reverse (time remap) au curseur sur le clip sélectionné */
(function (g) {
  'use strict';
  const { $, $$, esc, icon, toast, quick, seg, check } = UI;
  const cfg = () => Store.get('knives');
  let query = '';

  const hasRemap = k => !!(k.remap && k.remap.keys && k.remap.keys.length >= 2);

  // ------------------------------------------------------------- courbes perso
  // Ne concerne que les couteaux « slow -> reverse » (3 clés avec courbes). Priorité :
  //   1) les courbes de CE couteau (bouton courbe sur sa vignette, Store knives.curvesBy[id])
  //   2) les courbes de tous les couteaux (bouton à droite de la phrase d'aide, Store knives.curves)
  //   3) les courbes d'origine du couteau (data/knives.js)
  const presets = () => (g.CFX_DATA && CFX_DATA.knifeCurves) || []; // lu à chaque fois : le contenu arrive du serveur après l'ouverture
  const okCurve = c => Array.isArray(c) && c.length === 4 && c.every(n => typeof n === 'number' && isFinite(n));
  const okPair = c => !!(c && okCurve(c.slow) && okCurve(c.reverse));
  const myCurves = () => { const c = cfg().curves; return okPair(c) ? c : null; };
  const knifeCurves = k => { const m = cfg().curvesBy || {}; return k && okPair(m[k.id]) ? m[k.id] : null; };
  const isRewind = keys => !!(keys && keys.length === 3 && keys[0].curve && keys[1].curve);
  const ownCurves = k => isRewind(k.remap && k.remap.keys) ? { slow: k.remap.keys[0].curve.slice(), reverse: k.remap.keys[1].curve.slice() } : null;
  // « Slow seul » (Store knives.reverse === false) : on garde l'aller (clés 1 → 2) sans le retour en arrière.
  // Entre marqueurs, le slow va alors jusqu'au marqueur suivant ; sinon le clip reprend à vitesse normale après.
  const slowOnly = () => cfg().reverse === false;
  function keysOf(k) {
    const keys = k.remap && k.remap.keys, c = knifeCurves(k) || myCurves();
    if (!isRewind(keys)) return keys;
    const out = [Object.assign({}, keys[0], c ? { curve: c.slow.slice() } : {}), Object.assign({}, keys[1], c ? { curve: c.reverse.slice() } : {}), Object.assign({}, keys[2])];
    if (!slowOnly()) return c ? out : keys;
    delete out[1].curve; // plus de segment après la clé 2
    return out.slice(0, 2);
  }
  const sameCurve = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 0.005);
  const presetIn = (list, c) => c && list.filter(p => sameCurve(p.slow, c.slow) && sameCurve(p.reverse, c.reverse))[0];
  const presetOf = c => presetIn(presets(), c);
  function syncCurveBtn() {
    const c = myCurves(), p = presetOf(c), b = $('#knifeCurves');
    b.classList.toggle('on', !!c);
    b.title = 'Changer les courbes des couteaux' + (c ? ' (en ce moment : ' + (p ? p.name : 'courbes perso') + ' sur tous les couteaux)' : '');
  }

  // Éditeur d'une courbe façon Flow : 2 poignées à glisser, du point (0,0) au point (1,1)
  function curveEditor(canvas, cur, onChange, onReset) {
    const PAD = 14;
    let drag = -1;
    function geo() {
      const r = canvas.getBoundingClientRect();
      return { w: r.width, h: r.height, X: x => PAD + x * (r.width - 2 * PAD), Y: y => r.height - PAD - y * (r.height - 2 * PAD), r };
    }
    function draw() {
      const { ctx, w, h } = UI.hiDPI(canvas), c = cur(), X = x => PAD + x * (w - 2 * PAD), Y = y => h - PAD - y * (h - 2 * PAD);
      ctx.fillStyle = '#100d0f'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(X(i / 4), Y(0)); ctx.lineTo(X(i / 4), Y(1)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(X(0), Y(i / 4)); ctx.lineTo(X(1), Y(i / 4)); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(1), Y(1)); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(237,198,202,.55)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(c[0]), Y(c[1])); ctx.moveTo(X(1), Y(1)); ctx.lineTo(X(c[2]), Y(c[3])); ctx.stroke();
      ctx.strokeStyle = '#dcaab0'; ctx.lineWidth = 2.2;
      ctx.shadowColor = 'rgba(220,170,176,.6)'; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.bezierCurveTo(X(c[0]), Y(c[1]), X(c[2]), Y(c[3]), X(1), Y(1)); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#f2eae9';
      [[0, 0], [1, 1]].forEach(p => { ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 2.5, 0, Math.PI * 2); ctx.fill(); });
      [[c[0], c[1]], [c[2], c[3]]].forEach((p, i) => {
        ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), drag === i ? 6.5 : 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#edc6ca'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#1d1316'; ctx.stroke();
      });
    }
    const clamp = n => Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
    function at(e) {
      const G = geo();
      return [(e.clientX - G.r.left - PAD) / (G.w - 2 * PAD), (G.r.bottom - e.clientY - PAD) / (G.h - 2 * PAD)];
    }
    // la poignée suit la souris à partir de sa place (pas de saut au clic) ;
    // Maj enfoncée = comme After Effects : déplacement bloqué à l'horizontale ou à la verticale (selon le sens le plus grand)
    let from = null, origin = null, last = null;
    canvas.addEventListener('pointerdown', e => {
      const c = cur(), p = at(e), G = geo();
      const d = i => Math.hypot(G.X(c[i * 2]) - G.X(p[0]), G.Y(c[i * 2 + 1]) - G.Y(p[1]));
      drag = d(0) <= d(1) ? 0 : 1;
      from = p; origin = [c[drag * 2], c[drag * 2 + 1]]; last = e;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* pointeur déjà relâché */ }
      draw();
    });
    function move(e, shift) {
      if (drag < 0) return;
      last = e;
      const p = at(e), c = cur().slice();
      let dx = p[0] - from[0], dy = p[1] - from[1];
      if (shift === undefined ? e.shiftKey : shift) {
        const G = geo();
        if (Math.abs(dx * (G.w - 2 * PAD)) >= Math.abs(dy * (G.h - 2 * PAD))) dy = 0; else dx = 0;
      }
      c[drag * 2] = clamp(origin[0] + dx); c[drag * 2 + 1] = clamp(origin[1] + dy);
      onChange(c);
    }
    canvas.addEventListener('pointermove', e => move(e));
    // Maj enfoncée ou relâchée pendant le glisser : la poignée se met à jour sans bouger la souris
    const onShift = e => { if (drag >= 0 && e.key === 'Shift' && last) move(last, e.type === 'keydown'); };
    document.addEventListener('keydown', onShift);
    document.addEventListener('keyup', onShift);
    const stop = () => { drag = -1; from = origin = last = null; draw(); };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    // double-clic = la courbe par défaut
    canvas.addEventListener('dblclick', () => { if (onReset) onReset(); });
    return { draw, dispose() { document.removeEventListener('keydown', onShift); document.removeEventListener('keyup', onShift); } };
  }

  // k absent = courbes de tous les couteaux ; k = courbes de ce couteau seulement
  async function editCurves(k) {
    const own = k ? ownCurves(k) : null;
    if (k && !own) return;
    const base = own || presets()[0] || { slow: [0.39, 0.59, 0.26, 1], reverse: [0.33, 0, 0.74, 0.8] }; // double-clic / « Par défaut »
    const models = own ? [{ id: 'own', name: 'D\'origine', note: k.name, slow: own.slow, reverse: own.reverse }].concat(presets()) : presets();
    const start = (k ? knifeCurves(k) || myCurves() : myCurves()) || base;
    const st = { slow: start.slow.slice(), reverse: start.reverse.slice() };
    const nums = id => '<div class="cnums">' + ['x1', 'y1', 'x2', 'y2'].map((n, i) =>
      '<label>' + n + '<input type="number" min="0" max="1" step="0.01" data-c="' + id + '" data-i="' + i + '"></label>').join('') + '</div>';
    const html =
      (k
        ? '<p class="muted small">Ces courbes ne changent que <b>« ' + esc(k.name) + ' »</b>, même si tu as réglé des courbes pour tous les couteaux. Glisse les poignées, tape les 4 nombres (comme dans Flow) ou pars d\'un modèle.</p>'
        : '<p class="muted small">Ces courbes remplacent celles de <b>tous les couteaux</b> (sauf ceux qui ont leurs propres courbes). Glisse les poignées, tape les 4 nombres (comme dans Flow) ou pars d\'un modèle.</p>') +
      '<p class="tip">Double-clic sur une courbe : elle revient ' + (k ? 'à celle d\'origine du couteau' : 'par défaut (Flickaway)') + '. Maintiens <b>Maj</b> en glissant : la poignée reste à l\'horizontale ou à la verticale, comme dans After Effects.</p>' +
      '<div class="chips wrap" id="cvPresets">' + models.map(p => '<button class="chip" data-p="' + esc(p.id) + '">' + esc(p.name) + (p.note ? ' <small>' + esc(p.note) + '</small>' : '') + '</button>').join('') + '</div>' +
      '<div class="cv-pair">' +
      '<div class="cv-box"><b>Slow</b><small>l\'aller, clé 1 → 2</small><canvas class="cv-ed" id="cvSlow"></canvas>' + nums('slow') + '</div>' +
      '<div class="cv-box"><b>Reverse</b><small>le retour, clé 2 → 3</small><canvas class="cv-ed" id="cvRev"></canvas>' + nums('reverse') + '</div>' +
      '</div>' +
      '<div class="mrow">Aperçu sur un couteau (vidéo en fonction du temps)<canvas class="cv-prev" id="cvPrev"></canvas></div>';
    const res = await UI.modal({
      title: k ? 'Courbes de « ' + k.name + ' »' : 'Courbes des couteaux',
      html,
      onOpen(w) {
        const sample = own ? k.remap.keys.map(x => ({ t: x.t, v: x.v })) : [{ t: 0, v: 0 }, { t: 0.166667, v: 0.3 }, { t: 0.216667, v: 0 }];
        let eds;
        const paint = () => {
          eds.slow.draw(); eds.reverse.draw();
          UI.drawRemap(w.querySelector('#cvPrev'), [Object.assign({}, sample[0], { curve: st.slow }), Object.assign({}, sample[1], { curve: st.reverse }), sample[2]]);
          w.querySelectorAll('.cnums input').forEach(inp => { if (document.activeElement !== inp) inp.value = st[inp.dataset.c][+inp.dataset.i].toFixed(2); });
          const p = presetIn(models, st);
          w.querySelectorAll('#cvPresets .chip').forEach(b => b.classList.toggle('on', !!p && b.dataset.p === p.id));
        };
        const set = id => c => { st[id] = c; paint(); };
        const def = id => () => set(id)(base[id].slice());
        eds = {
          slow: curveEditor(w.querySelector('#cvSlow'), () => st.slow, set('slow'), def('slow')),
          reverse: curveEditor(w.querySelector('#cvRev'), () => st.reverse, set('reverse'), def('reverse'))
        };
        // la fenêtre se ferme : on retire les écouteurs de la touche Maj
        const mo = new MutationObserver(() => { if (!w.querySelector('#cvSlow')) { eds.slow.dispose(); eds.reverse.dispose(); mo.disconnect(); } });
        mo.observe(w, { childList: true });
        w.querySelectorAll('.cnums input').forEach(inp => inp.addEventListener('input', () => {
          const n = parseFloat(String(inp.value).replace(',', '.'));
          if (!isFinite(n)) return;
          st[inp.dataset.c][+inp.dataset.i] = Math.max(0, Math.min(1, n));
          paint();
        }));
        w.querySelectorAll('#cvPresets .chip').forEach(b => b.addEventListener('click', () => {
          const p = models.filter(x => x.id === b.dataset.p)[0];
          if (p) { st.slow = p.slow.slice(); st.reverse = p.reverse.slice(); paint(); }
        }));
        requestAnimationFrame(paint);
      },
      actions: [
        { label: 'Par défaut', value: 'reset' },
        { label: 'Annuler', value: null },
        { label: 'Enregistrer', primary: true, value: () => 'save' }
      ]
    });
    if (!res) return;
    if (k) {
      const by = Object.assign({}, cfg().curvesBy || {});
      if (res === 'reset') {
        delete by[k.id];
        toast('« ' + k.name + ' » reprend ' + (myCurves() ? 'les courbes réglées pour tous les couteaux.' : 'ses courbes d\'origine.'), 'ok');
      } else {
        by[k.id] = { slow: st.slow.slice(), reverse: st.reverse.slice() };
        const p = presetIn(models, st);
        toast('Courbes ' + (p ? '« ' + p.name + ' » ' : 'perso ') + 'enregistrées pour « ' + k.name + ' ».', 'ok');
      }
      Store.patch('knives', { curvesBy: by });
      render();
      return;
    }
    if (res === 'reset') {
      Store.patch('knives', { curves: null });
      toast('Courbes par défaut : chaque couteau reprend les siennes.', 'ok');
    } else {
      Store.patch('knives', { curves: { slow: st.slow.slice(), reverse: st.reverse.slice() } });
      const p = presetOf(st);
      toast('Courbes « ' + (p ? p.name : 'perso') + ' » appliquées à tous les couteaux.', 'ok');
    }
    syncCurveBtn();
    render();
  }

  // Ordre d'affichage : d'abord les couteaux épinglés (pin 1, 2, 3… dans data/knives.js), puis tous les autres
  // par ordre alphabétique (chiffres avant lettres, « Champions 2022 » avant « Champions 2023 », sans tenir compte des majuscules).
  const byName = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
  function sortKnives(list) {
    return list.slice().sort((a, b) => {
      const pa = +a.pin || 0, pb = +b.pin || 0;
      if (pa !== pb) return !pa ? 1 : !pb ? -1 : pa - pb;
      return byName.compare(a.name || '', b.name || '');
    });
  }
  g.S4LD_sortKnives = sortKnives;

  function render() {
    const q = query.toLowerCase();
    const list = sortKnives(Library.list('knives').filter(k => !q || (k.name + ' ' + (k.style || '')).toLowerCase().indexOf(q) >= 0));
    const grid = $('#knifeGrid');
    const mine = myCurves(), minePreset = mine ? ((presetOf(mine) || {}).name || 'Courbes perso') : '';
    grid.innerHTML = list.map((k, i) => {
      const img = Library.url(k, 'image') || 'assets/knives/placeholder.svg';
      const hue = k.hue ? ' style="filter:hue-rotate(' + (+k.hue) + 'deg) saturate(1.25) drop-shadow(0 4px 6px rgba(0,0,0,.6))"' : '';
      let sub = k.style || (hasRemap(k) ? k.remap.keys.length + ' clés' : 'time remap à définir');
      const rw = isRewind(k.remap && k.remap.keys), kc = rw ? knifeCurves(k) : null;
      if (kc || (mine && rw)) { // courbes perso : le sous-titre le dit (la valeur +0XX reste)
        const m = /·\s*(\+\d+)/.exec(k.style || '');
        const own = kc && ownCurves(k), back = own && sameCurve(own.slow, kc.slow) && sameCurve(own.reverse, kc.reverse);
        sub = (kc ? (back ? 'D\'origine' : (presetOf(kc) || {}).name || 'Courbes perso') : minePreset) + (m ? ' · ' + m[1] : '');
      }
      const curveBtn = rw ? '<button class="kcurve' + (kc ? ' on' : '') + '" data-act="curve" title="Changer les courbes de ce couteau' + (kc ? ' (courbes perso)' : '') + '">' + icon('curve') + '</button>' : '';
      return '<div class="tile" tabindex="0" data-i="' + i + '" title="' + esc(k.name + (k.style ? ' — ' + k.style : '')) + '">' +
        '<div class="knife-art"><img' + (k.black ? ' class="on-black"' : '') + ' src="' + esc(img) + '" alt=""' + hue + '></div>' +
        '<canvas class="curve"></canvas>' +
        '<div class="lbl"><b>' + esc(k.name) + '</b><small>' + esc(sub) + '</small></div>' +
        curveBtn +
        (k.source === 'user' ? '<span class="badge user">perso</span>' : '') +
        '<div class="tools"><button data-act="edit" title="Modifier">' + icon('edit') + '</button>' +
        (k.source === 'user' ? '<button data-act="del" title="Supprimer">' + icon('trash') + '</button>' : '') + '</div></div>';
    }).join('') || '<div class="tpl-empty">' + (g.Content ? esc(Content.emptyText('Aucun couteau.')) : 'Aucun couteau.') + '</div>';
    $$('.tile', grid).forEach(t => {
      const k = list[+t.dataset.i];
      UI.drawRemap(t.querySelector('canvas'), keysOf(k));
      t.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (b) { e.stopPropagation(); if (b.dataset.act === 'curve') editCurves(k); else if (b.dataset.act === 'edit') edit(k); else del(k); return; }
        apply(k);
      });
      t.addEventListener('keydown', e => { if (e.key === 'Enter') apply(k); });
    });
  }

  function apply(k) {
    if (!hasRemap(k)) {
      toast('« ' + k.name + ' » n\'a pas encore de time remap.' + (Store.get('creator') ? ' Survole-le et clique sur le crayon.' : ''), 'warn');
      return;
    }
    return quick(async () => {
      const c = cfg();
      const fit = c.fit || 'marker';
      const r = await Host.call('applyRemap', {
        name: k.name, keys: keysOf(k), resume: k.remap.resume !== false, anchor: c.anchor || 'in', fit,
        scaleValues: !!k.remap.scaleValues,
        blend: c.blend, extend: c.extend, ripple: c.ripple, motionBlur: c.mb
      });
      const L = r.layers[0];
      const d = Math.abs(L.delta) > 0.001 ? ' (' + (L.delta > 0 ? '+' : '') + L.delta.toFixed(2) + ' s)' : '';
      let how = '';
      if (fit === 'marker') {
        const placed = r.layers.filter(x => x.placed).length;
        const mv = Math.abs(L.moved || 0) > 0.001 ? ' (glissé de ' + (L.moved > 0 ? '+' : '') + L.moved.toFixed(2) + ' s)' : '';
        how = r.layers.length > 1 ? ', ' + placed + '/' + r.layers.length + ' placé(s) entre 2 marqueurs'
          : (L.placed ? ', clip placé entre 2 marqueurs' + mv + ', clés étirées'
            : (L.marker !== null && L.marker !== undefined ? ', fin calée sur le marqueur' + d : ', aucun marqueur proche : étiré jusqu\'à la fin du clip'));
      } else if (fit === 'end') {
        how = ', étiré jusqu\'à la fin du clip';
      } else {
        how = d;
      }
      const mode = slowOnly() && isRewind(k.remap.keys) ? ' (slow seul)' : '';
      toast((r.layers.length > 1 ? k.name + mode + ' appliqué sur ' + r.layers.length + ' clips' : k.name + mode + ' appliqué sur « ' + L.name + ' »') + how + ' — Ctrl+Z pour annuler.', 'ok', 5000);
    });
  }

  // Clés : t croissants, première clé ramenée à (0, 0)
  function normalizeKeys(keys) {
    if (!Array.isArray(keys)) throw new Error('il faut une liste [ … ]');
    if (keys.length === 1) throw new Error('il faut au moins 2 clés');
    let last = -Infinity;
    keys.forEach((k, i) => {
      if (typeof k.t !== 'number' || typeof k.v !== 'number') throw new Error('clé ' + (i + 1) + ' : « t » et « v » doivent être des nombres');
      if (k.t <= last) throw new Error('clé ' + (i + 1) + ' : « t » doit augmenter');
      last = k.t;
    });
    if (!keys.length) return keys;
    const t0 = keys[0].t, v0 = keys[0].v;
    return keys.map(k => Object.assign({}, k, { t: +(k.t - t0).toFixed(4), v: +(k.v - v0).toFixed(4) }));
  }

  async function edit(k) {
    const isNew = !k;
    const item = k ? JSON.parse(JSON.stringify(k)) : { id: Library.slug('couteau'), name: '', style: '', image: '', remap: { keys: [], resume: true } };
    item.remap = item.remap || { keys: [], resume: true };
    let imgPath = null;
    const html =
      '<div class="mrow">Nom<input type="text" id="kName" value="' + esc(item.name) + '" placeholder="ex : Karambit"></div>' +
      '<div class="mrow">Sous-titre<input type="text" id="kStyle" value="' + esc(item.style || '') + '" placeholder="ex : Slow → Reverse"></div>' +
      '<div class="mrow">Image (PNG détouré)<div class="pick"><div class="thumb" id="kThumb"></div><button class="btn" id="kImg">' + icon('image') + 'Choisir…</button></div></div>' +
      '<div class="mrow">Time remap' +
      '<button class="btn" id="kCap">' + icon('target') + 'Capturer depuis le calque sélectionné</button>' +
      '<small class="muted">Sur un clip avec time remap : règle la zone de travail (B / N) autour de l\'effet, puis capture. ' +
      'Ou colle les clés : t = secondes depuis le départ, v = secondes de vidéo, curve = les 4 nombres de Flow pour le segment qui suit la clé, ease = easy / auto / hold, in / out = [vitesse, influence %].</small>' +
      '<textarea id="kKeys" spellcheck="false">' + esc(JSON.stringify(item.remap.keys, null, 1)) + '</textarea></div>' +
      '<label class="check"><input type="checkbox" id="kResume"' + (item.remap.resume !== false ? ' checked' : '') + '><span>Reprendre à vitesse normale après la dernière clé</span></label>' +
      '<label class="check"><input type="checkbox" id="kScale"' + (item.remap.scaleValues ? ' checked' : '') + '><span>Entre marqueurs : étirer aussi les valeurs (garder la vitesse)</span></label>';
    const res = await UI.modal({
      title: isNew ? 'Nouveau couteau' : 'Modifier « ' + item.name + ' »',
      html,
      onOpen(w) {
        const thumb = w.querySelector('#kThumb');
        const setThumb = u => { thumb.style.backgroundImage = u ? 'url("' + u + '")' : ''; };
        setThumb(Library.url(item, 'image'));
        w.querySelector('#kImg').addEventListener('click', async () => {
          const f = await Host.pickFile('Image du couteau (PNG ou icône .ico)', ['png', 'ico', 'webp', 'jpg', 'jpeg', 'gif', 'svg']);
          if (f) { imgPath = f; setThumb(Host.fileURL(f)); }
        });
        w.querySelector('#kCap').addEventListener('click', () => quick(async () => {
          const r = await Host.call('captureRemap');
          w.querySelector('#kKeys').value = JSON.stringify(r.keys, null, 1);
          toast(r.keys.length + ' clés capturées depuis « ' + r.layer + ' »', 'ok');
        }));
      },
      actions: [
        { label: 'Annuler', value: null },
        {
          label: 'Enregistrer', primary: true,
          validate: w => {
            try { normalizeKeys(JSON.parse(w.querySelector('#kKeys').value || '[]')); return true; }
            catch (e) { toast('Clés invalides : ' + e.message, 'err'); return false; }
          },
          value: w => ({
            name: w.querySelector('#kName').value.trim(), style: w.querySelector('#kStyle').value.trim(),
            keys: normalizeKeys(JSON.parse(w.querySelector('#kKeys').value || '[]')), resume: w.querySelector('#kResume').checked,
            scaleValues: w.querySelector('#kScale').checked
          })
        }
      ]
    });
    if (!res) return;
    quick(() => {
      item.name = res.name || 'Couteau';
      item.style = res.style;
      item.remap = { keys: res.keys, resume: res.resume, scaleValues: res.scaleValues };
      if (imgPath) item.image = Library.importAsset(imgPath, item.id, 'images');
      Library.saveUser('knives', item);
      render();
      toast('« ' + item.name + ' » enregistré dans ta bibliothèque', 'ok');
    });
  }

  async function del(k) {
    if (!(await UI.confirmBox('Supprimer', 'Supprimer « ' + k.name + ' » de ta bibliothèque ?', 'Supprimer', true))) return;
    Library.removeUser('knives', k.id);
    render();
  }

  function syncHint() {
    const c = cfg(), fit = c.fit || 'marker';
    $('#knifeHint').textContent = fit === 'marker'
      ? 'Sélectionne ton ou tes clips puis clique sur un couteau : chaque clip glisse entre deux marqueurs (sa 1re image ne change pas), puis ses clés sont étirées du début à la fin.'
      : (c.anchor === 'cti'
        ? 'Sélectionne ton clip, place le curseur là où l\'effet démarre, puis clique sur un couteau.'
        : 'Sélectionne ton ou tes clips puis clique sur un couteau : l\'effet démarre au début de chaque clip.');
  }

  function init() {
    const c = cfg();
    seg('knifeAnchor', c.anchor || 'in', v => { Store.patch('knives', { anchor: v }); syncHint(); });
    const syncFit = v => {
      $('#knifeExtendRow').hidden = v !== 'none';
      $('#knifeAnchorRow').hidden = v === 'marker'; // entre marqueurs : on part toujours du début du clip
      syncHint();
    };
    seg('knifeFit', c.fit || 'marker', v => { Store.patch('knives', { fit: v }); syncFit(v); });
    syncFit(c.fit || 'marker');
    seg('knifeMode', c.reverse === false ? 'slow' : 'rev', v => { Store.patch('knives', { reverse: v === 'rev' }); render(); });
    seg('knifeBlend', c.blend, v => Store.patch('knives', { blend: v }));
    check('knifeExtend', c.extend, v => Store.patch('knives', { extend: v }));
    check('knifeRipple', c.ripple, v => Store.patch('knives', { ripple: v }));
    check('knifeMB', c.mb, v => Store.patch('knives', { mb: v }));
    $('#knifeSearch').addEventListener('input', e => { query = e.target.value.trim(); render(); });
    $('#knifeAdd').addEventListener('click', () => edit(null));
    $('#knifeCurves').addEventListener('click', () => editCurves());
    syncCurveBtn();
    render();
  }

  g.TabKnives = { init, render };
})(window);
