/* Onglet 5 — bibliothèque d'effets avec aperçus : un clic = calque d'effet avec toute la pile d'effets */
(function (g) {
  'use strict';
  const { $, $$, esc, icon, toast, quick, seg, chips } = UI;
  const ALL = 'Tous';
  const CSS_PREVIEWS = ['shake', 'wobble', 'flash', 'zoom', 'blur', 'zoomblur', 'glow', 'punch', 'echo', 'lens', 'stutter', 'invert', 'rgb'];
  let query = '';

  function summary(fx) {
    const names = (fx.effects || []).map(e => e.name || e.match);
    return (names.length ? names.join(' + ') : (fx.ffx ? 'preset .ffx' : 'vide')) + (fx.duration ? ' · animé ' + (+fx.duration).toFixed(2) + ' s' : '');
  }

  function render() {
    const all = Library.list('effects');
    const cats = [ALL].concat(all.map(e => e.category || 'Autres').filter((c, i, a) => a.indexOf(c) === i));
    let cat = Store.get('effects').cat;
    if (cats.indexOf(cat) < 0) cat = ALL;
    chips($('#fxCats'), cats, cat, c => { Store.patch('effects', { cat: c }); render(); });
    const q = query.toLowerCase();
    const list = all.filter(e => (cat === ALL || (e.category || 'Autres') === cat) && (!q || (e.name + ' ' + (e.category || '')).toLowerCase().indexOf(q) >= 0));
    const grid = $('#fxGrid');
    grid.innerHTML = list.map((fx, i) => {
      const u = Library.url(fx, 'preview');
      let pv, cls = '';
      if (u && /\.(webm|mp4|mov)$/i.test(u)) pv = '<video src="' + esc(u) + '" muted loop preload="metadata"></video>';
      else if (u) pv = '<img src="' + esc(u) + '" alt="">';
      else { pv = '<div class="scene"></div>'; cls = ' css-' + (fx.css || 'zoom'); }
      const badge = fx.badge ? '<span class="need" style="background-image:url(&quot;' + esc(Library.url(fx, 'badge')) + '&quot;)" title="' + esc(fx.note || '') + '"></span>' : '';
      return '<div class="tile" tabindex="0" data-i="' + i + '" title="' + esc(fx.name + ' — ' + summary(fx) + (fx.note ? '\n' + fx.note : '')) + '">' +
        '<div class="fx-pv' + cls + '">' + pv + badge + '<span class="play">' + icon('play') + '</span></div>' +
        '<div class="lbl"><b>' + esc(fx.name) + '</b><small>' + esc((fx.category || 'Autres') + (fx.duration ? ' · ' + (+fx.duration).toFixed(2) + ' s' : '') + (fx.plugin ? ' · ' + fx.plugin : '')) + '</small>' +
        (fx.target === 'selected' ? '<small class="need-txt">À poser sur ton Roto Brush</small>' : '') + '</div>' +
        (fx.source === 'user' ? '<span class="badge user">perso</span>' : '') +
        '<div class="tools"><button data-act="edit" title="Modifier">' + icon('edit') + '</button>' +
        (fx.source === 'user' ? '<button data-act="del" title="Supprimer">' + icon('trash') + '</button>' : '') + '</div></div>';
    }).join('') || '<div class="tpl-empty">' + (q ? 'Aucun effet pour « ' + esc(query) + ' ».' : (g.Content ? esc(Content.emptyText('Aucun effet.')) : 'Aucun effet.')) + '</div>';
    $$('.tile', grid).forEach(t => {
      const fx = list[+t.dataset.i];
      t.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (b) { e.stopPropagation(); if (b.dataset.act === 'edit') editMeta(fx); else del(fx); return; }
        apply(fx);
      });
      t.addEventListener('keydown', e => { if (e.key === 'Enter') apply(fx); });
      const v = t.querySelector('video');
      if (v) {
        t.addEventListener('mouseenter', () => { const p = v.play(); if (p && p.catch) p.catch(() => null); });
        t.addEventListener('mouseleave', () => { v.pause(); v.currentTime = 0; });
      }
    });
  }

  // où poser l'effet : choix du sélecteur (calque d'effet ou clip sélectionné)
  function targetFor() {
    return Store.get('effects').target === 'selected' ? 'selected' : 'adjust';
  }

  function apply(fx) {
    const onLayer = targetFor(fx) === 'selected';
    // les effets qui animent le calque d'effet lui-même (flashs : opacité) ont besoin d'un calque d'effet
    if (onLayer && fx.layer) toast('« ' + fx.name + ' » anime son calque d\'effet : posé sur un calque d\'effet au-dessus de ton clip.', 'warn', 6000);
    return quick(async () => {
      let r;
      try {
        r = await Host.call('applyEffects', {
          // posé sur le clip : ses propres réglages (clip, ex. position) ; sur un calque d'effet : ceux du calque d'effet (layer)
          name: fx.name, effects: fx.effects || [], layer: (onLayer && !fx.layer ? fx.clip : fx.layer) || null, blend: fx.blend || null,
          ffx: fx.ffx ? Library.abs(fx, 'ffx') : null, duration: +fx.duration || 0,
          mode: Store.get('adjMode'), target: (onLayer && !fx.layer) ? 'selected' : 'adjust'
        });
      } catch (e) {
        if (e.message === 'NO_SEL' && fx.target === 'selected') throw new Error('NO_SEL_ROTO');
        if (e.message === 'NO_SEL') throw new Error('NO_SEL_CLIP');
        throw e;
      }
      if (r.missing.length) toast('Effet(s) manquant(s) : ' + r.missing.map(m => m.split('|')[0]).join(', ') + (fx.plugin ? ' — il faut ' + fx.plugin + ' dans After Effects.' : ' — plugin requis ?'), 'warn', 8000);
      else if (r.errors.length) toast('« ' + fx.name + ' » posé sur un calque d\'effet, ' + r.errors.length + ' réglage(s) ignoré(s) : ' + r.errors.slice(0, 2).join(' ; '), 'warn', 8000);
      else if (!(onLayer && fx.layer)) toast('« ' + fx.name + ' » posé ' + (onLayer ? (r.count > 1 ? 'sur ' + r.count + ' clips' : 'sur « ' + r.layer + ' »') : 'sur un calque d\'effet') + ' — Ctrl+Z pour annuler.', 'ok');
    });
  }

  // Mode créateur : nom / catégorie / aperçu, et (re)capture de la pile d'effets du calque sélectionné
  async function editMeta(existing) {
    let cap = null;
    if (!existing) {
      cap = await quick(() => Host.call('captureEffects'));
      if (!cap) return;
    }
    const item = existing ? JSON.parse(JSON.stringify(existing))
      : { id: Library.slug(cap.layerName || 'effet'), name: cap.layerName || 'Mon effet', category: 'Perso', css: 'zoom' };
    if (cap) Object.assign(item, { effects: cap.effects, layer: cap.layer, blend: cap.blend, duration: cap.duration });
    let pvPath = null;
    const cats = Library.list('effects').map(e => e.category).filter((c, i, a) => c && a.indexOf(c) === i);
    const html =
      '<div class="mrow">Nom<input type="text" id="fName" value="' + esc(item.name) + '"></div>' +
      '<div class="mrow">Catégorie<input type="text" id="fCat" list="fCatList" value="' + esc(item.category || 'Perso') + '">' +
      '<datalist id="fCatList">' + cats.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist></div>' +
      '<div class="mrow">Aperçu (GIF / WebM / PNG rendu depuis AE)<div class="pick"><div class="thumb" id="fThumb"></div><button class="btn" id="fPv">' + icon('image') + 'Choisir…</button></div></div>' +
      '<div class="mrow">Animation d\'aperçu si pas de fichier<select id="fCss">' +
      CSS_PREVIEWS.map(c => '<option' + (c === (item.css || 'zoom') ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></div>' +
      '<div class="mrow">Contenu<small class="muted" id="fSum">' + esc(summary(item)) + '</small>' +
      '<button class="btn" id="fRecap">' + icon('target') + 'Recapturer depuis le calque sélectionné</button></div>';
    const res = await UI.modal({
      title: existing ? 'Modifier « ' + item.name + ' »' : 'Nouvel effet capturé',
      html,
      onOpen(w) {
        const thumb = w.querySelector('#fThumb');
        const setThumb = u => { thumb.style.backgroundImage = u && !/\.(webm|mp4|mov)$/i.test(u) ? 'url("' + u + '")' : ''; thumb.textContent = u && /\.(webm|mp4|mov)$/i.test(u) ? 'vidéo' : ''; };
        setThumb(Library.url(item, 'preview'));
        w.querySelector('#fPv').addEventListener('click', async () => {
          const f = await Host.pickFile('Aperçu de l\'effet', ['gif', 'webm', 'mp4', 'png', 'jpg', 'jpeg', 'webp']);
          if (f) { pvPath = f; setThumb(Host.fileURL(f)); }
        });
        w.querySelector('#fRecap').addEventListener('click', () => quick(async () => {
          const c = await Host.call('captureEffects');
          Object.assign(item, { effects: c.effects, layer: c.layer, blend: c.blend, duration: c.duration });
          w.querySelector('#fSum').textContent = summary(item);
          toast((c.effects || []).length + ' effet(s) capturé(s) depuis « ' + c.layerName + ' »', 'ok');
        }));
      },
      actions: [
        { label: 'Annuler', value: null },
        { label: 'Enregistrer', primary: true, value: w => ({ name: w.querySelector('#fName').value.trim(), category: w.querySelector('#fCat').value.trim(), css: w.querySelector('#fCss').value }) }
      ]
    });
    if (!res) return;
    quick(() => {
      item.name = res.name || 'Mon effet';
      item.category = res.category || 'Perso';
      item.css = res.css;
      if (pvPath) item.preview = Library.importAsset(pvPath, item.id, 'previews');
      Library.saveUser('effects', item);
      render();
      toast('« ' + item.name + ' » enregistré dans ta bibliothèque', 'ok');
    });
  }

  async function del(fx) {
    if (!(await UI.confirmBox('Supprimer', 'Supprimer « ' + fx.name + ' » de ta bibliothèque ?', 'Supprimer', true))) return;
    Library.removeUser('effects', fx.id);
    render();
  }

  function init() {
    seg('fxTarget', targetFor(), v => Store.patch('effects', { target: v }));
    $('#fxSearch').addEventListener('input', e => { query = e.target.value.trim(); render(); });
    $('#fxAdd').addEventListener('click', () => editMeta(null));
    render();
  }

  g.TabEffects = { init, render };
})(window);
