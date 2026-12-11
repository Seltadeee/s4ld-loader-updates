/* Onglet Réglages — export 60 / 120 fps, calque d'effet, mode créateur, à propos */
(function (g) {
  'use strict';
  const { $, esc, toast, quick, seg, check } = UI;
  const VERSION = (g.Updater && Updater.current() !== '0') ? Updater.current() : '1.0.16'; // lue dans CSXS/manifest.xml
  let hostInfo = null;

  function about() {
    const lines = [
      '<b>S4LD loader</b> v' + VERSION + ' — toolkit d\'édits Valorant pour After Effects.',
      'After Effects : ' + (hostInfo ? esc(String(hostInfo.version).split('x')[0]) + ' (' + esc(hostInfo.lang) + ')' : (Host.inCEP ? 'connexion…' : 'non connecté (aperçu)')),
      'Réglages : ' + esc(Store.root || 'stockage local du panneau'),
      'Toutes les actions passent par Ctrl+Z (annulation groupée).'
    ];
    $('#aboutInfo').innerHTML = lines.join('<br>');
  }

  function setCreator(on) {
    document.body.classList.toggle('creator', !!on);
  }

  // ------------------------------------------------------------- export 60 / 120 fps
  // Le débit H.264 ne se règle pas par script : il vient du modèle « S4LD 60 fps » / « S4LD 120 fps ».
  // 1er export sur un PC : on guide le réglage d'« Options de format… » une fois, puis le modèle est enregistré.
  const EXPORTS = {
    60: { tpl: 'S4LD 60 fps', mbps: 50, level: '4.2' },
    120: { tpl: 'S4LD 120 fps', mbps: 240, level: '5.1' }
  };

  function showExportDir() {
    const d = Store.get('exportDir');
    $('#expDir').textContent = d || 'celui du projet';
    $('#expDir').title = d ? d : 'Le dossier du projet After Effects (le Bureau si le projet n\'est pas enregistré)';
  }

  async function pickExportDir() {
    const d = await Host.pickFolder('Dossier des exports');
    if (!d) return;
    Store.set('exportDir', d);
    showExportDir();
  }

  function setupHtml(fps, r) {
    const p = EXPORTS[fps];
    return '<p class="muted small">Premier export en ' + fps + ' fps sur ce PC : After Effects ne laisse pas une extension régler le débit H.264. ' +
      'Règle-le une seule fois, S4LD le retient pour les prochains exports.</p>' +
      '<ol class="small steps">' +
      '<li>Dans la <b>file de rendu</b>, sur la dernière ligne « ' + esc(r.comp) + ' », clique sur le texte bleu à côté de <b>Module de sortie</b>.</li>' +
      '<li>Clique <b>Options de format…</b> (partie vidéo). Onglet <b>Vidéo</b> : Performance <b>Codage matériel</b>, Niveau <b>' + p.level +
      '</b>, Encodage du débit <b>CBR</b>, Débit cible <b>' + p.mbps + '</b>.</li>' +
      '<li>Onglet <b>Audio</b> : <b>AAC</b>, débit <b>512</b>. Clique OK.</li>' +
      '<li>En bas de la fenêtre : <b>48,000 kHz</b>, <b>32 bits</b>, <b>Stéréo</b>. Clique OK.</li>' +
      '<li>Reviens ici et clique <b>C\'est réglé</b> : le rendu démarre.</li></ol>';
  }

  async function exportAs(fps) {
    const p = EXPORTS[fps];
    const r = await UI.task('Export en ' + fps + ' fps…', () =>
      Host.call('exportComp', { fps, tpl: p.tpl, dir: Store.get('exportDir') || '', render: true }));
    if (!r) return;
    if (r.rendered) return done(r);
    const ok = await UI.modal({
      title: 'Réglage de l\'export ' + fps + ' fps',
      html: setupHtml(fps, r),
      actions: [{ label: 'Plus tard', value: false }, { label: 'C\'est réglé', primary: true, value: true }]
    });
    if (!ok) { toast('L\'export reste dans la file de rendu d\'After Effects : règle-le et lance le rendu là-bas, ou supprime-le.', '', 7000); return; }
    const r2 = await UI.task('Export en ' + fps + ' fps…', () => Host.call('exportSaveTemplate', { path: r.path, tpl: p.tpl, render: true }));
    if (r2) done(r2, r2.saved ? ' Réglage « ' + p.tpl + ' » retenu pour les prochains exports.' : '');
  }

  function done(r, extra) {
    const name = Host.path ? Host.path.basename(r.path) : r.path;
    toast('Export terminé : ' + name + '.' + (extra || ''), 'ok', 7000);
    if (Host.path) Host.openFolder(Host.path.dirname(r.path));
  }

  function init() {
    seg('setAdjMode', Store.get('adjMode'), v => Store.set('adjMode', v));
    check('setTrim', Store.get('trim'), v => Store.set('trim', v));
    check('setCreator', Store.get('creator'), v => { Store.set('creator', v); setCreator(v); });
    setCreator(Store.get('creator'));
    $('#exp60').addEventListener('click', () => exportAs(60));
    $('#exp120').addEventListener('click', () => exportAs(120));
    $('#expDirBtn').addEventListener('click', pickExportDir);
    showExportDir();
    $('#setLibPath').textContent = Store.libDir || '—';
    $('#setTuto').addEventListener('click', () => Tuto.open());
    $('#setOpenLib').addEventListener('click', () => {
      if (!Store.libDir) return;
      Host.mkdirp(Store.libDir);
      Host.openFolder(Store.libDir);
    });
    $('#setExport').addEventListener('click', async () => {
      const ok = await UI.confirmBox('Intégrer à l\'extension',
        'Copie tous tes couteaux et effets perso (et leurs images) dans les dossiers data/ et assets/ de l\'extension, pour préparer la version que tu vends. Continuer ?', 'Intégrer');
      if (!ok) return;
      quick(() => {
        const n = Library.exportToExtension();
        toast('Bibliothèque intégrée (' + n + ' fichier(s) copié(s)). Ferme et rouvre le panneau pour recharger.', 'ok', 7000);
      });
    });
    about();
  }

  g.TabSettings = { init, setHost(info) { hostInfo = info; about(); }, VERSION };
})(window);
