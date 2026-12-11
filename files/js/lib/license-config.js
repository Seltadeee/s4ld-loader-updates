/* S4LD loader — réglages de la licence (boutique Polar.sh, vrais paiements).
   Il n'y a volontairement plus de mode « licence coupée » ni de boutique de test dans les fichiers livrés :
   une config incomplète bloque le panneau (voir js/lib/license.js), elle ne le débloque jamais. */
(function () {
  window.S4LD_LICENSE = Object.freeze({
    organizationId: 'f6231561-7ac7-4b1c-88e3-1962485cf52c', // polar.sh > Settings > Identifiers > Organization ID
    benefitId: '86386843-f007-4d34-9ed8-6dc50206dc13',      // bénéfice « Licence S4LD loader » (License Keys, 1 activation)
    sandbox: false,
    buyUrl: 'https://buy.polar.sh/polar_cl_u2JPTOEB7l1rMuoOeHpzi3cp3an7i2DwLSZce4SmwtP', // lien d'achat (50 €)
    portalUrl: 'https://polar.sh/s4ld/portal',              // espace client : l'acheteur y trouve sa clé
    contentUrl: 'https://s4ld-api.epictony9494.workers.dev/v1/content', // serveur de contenu (Cloudflare Worker, voir server/LISEZMOI.md)
    graceDays: 7                                            // jours sans internet tolérés
  });
})();
