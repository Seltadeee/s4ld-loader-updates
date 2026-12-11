/* Onglet 6 — green screens : un clic = la vidéo posée au curseur dans la timeline, avec ses effets déjà réglés */
(function (g) {
  'use strict';
  const { $, $$, esc, icon, toast, quick } = UI;
  const byName = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
  let query = '';

  const all = () => ((g.CFX_DATA && g.CFX_DATA.greenscreens) || []).slice().sort((a, b) => byName.compare(a.name || '', b.name || ''));
  const summary = gs => (gs.effects || []).map(e => e.name || e.match).join(' + ') || 'sans effet';

  function render() {
    const q = query.toLowerCase();
    const list = all().filter(gs => !q || (gs.name + ' ' + summary(gs)).toLowerCase().indexOf(q) >= 0);
    const grid = $('#gsGrid');
    grid.innerHTML = list.map((gs, i) =>
      '<div class="tile" tabindex="0" data-i="' + i + '" title="' + esc(gs.name + ' — ' + summary(gs)) + '">' +
      '<div class="fx-pv gs-pv"><video src="' + esc(gs.file) + '"' + (gs.thumb ? ' poster="' + esc(gs.thumb) + '"' : '') +
      ' muted loop playsinline preload="none"></video><span class="play">' + icon('play') + '</span></div>' +
      '<div class="lbl"><b>' + esc(gs.name) + '</b><small>' + esc(summary(gs)) + '</small></div></div>'
    ).join('') || '<div class="tpl-empty">' + (q ? 'Aucun green screen pour « ' + esc(query) + ' ».' : (g.Content ? esc(Content.emptyText('Aucun green screen.')) : 'Aucun green screen.')) + '</div>';
    $$('.tile', grid).forEach(t => {
      const gs = list[+t.dataset.i];
      t.addEventListener('click', () => apply(gs));
      t.addEventListener('keydown', e => { if (e.key === 'Enter') apply(gs); });
      const v = t.querySelector('video');
      t.addEventListener('mouseenter', () => { const p = v.play(); if (p && p.catch) p.catch(() => null); });
      t.addEventListener('mouseleave', () => { v.pause(); try { v.currentTime = 0; } catch (e) {} });
    });
  }

  function apply(gs) {
    return quick(async () => {
      const r = await Host.call('placeGreenScreen', { name: gs.name, file: Host.extFile(gs.file), effects: gs.effects || [], fit: !!gs.fit });
      if (r.missing.length) toast('« ' + gs.name + ' » posé, mais effet(s) introuvable(s) dans After Effects : ' + r.missing.join(', '), 'warn', 9000);
      else if (r.errors.length) toast('« ' + gs.name + ' » posé, ' + r.errors.length + ' réglage(s) non appliqué(s) : ' + r.errors.slice(0, 3).join(' ; '), 'warn', 10000);
      else toast('« ' + gs.name + ' » posé au curseur avec ' + summary(gs) + (r.imported ? ' (vidéo importée dans « S4LD green screens »)' : '') + ' — Ctrl+Z pour annuler.', 'ok');
      UI.status('« ' + gs.name + ' » posé sur « ' + r.layer + ' »');
    });
  }

  function init() {
    $('#gsSearch').addEventListener('input', e => { query = e.target.value.trim(); render(); });
    render();
  }

  g.TabGreen = { init, render };
})(window);
