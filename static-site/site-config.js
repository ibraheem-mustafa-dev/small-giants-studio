// Site settings. This file is the only thing to edit after uploading.
window.SGS_SITE = {
  live: true,
  // Where the contact form posts its message, as JSON: { name, email, phone, found, message, interests: [...], website }.
  // "website" is a hidden field real people leave empty. The endpoint should answer { "ok": true }.
  // Leave it empty and the form opens the visitor's own email app with the message already written.
  formEndpoint: '/api/contact',
  // Google Tag Manager container. It loads only after a visitor accepts analytics cookies in the banner (sgs-scenes.js).
  gtmId: 'GTM-TVZZV596',
  // Section links from the old site that changed name.
  hashAlias: { 'website-development': 'websites', 'seo-marketing': 'seo-geo', 'marketing-strategy': 'business-strategy', 'approach': 'how-i-work', 'main-content': 'main' }
};
// Where the page runtime (support.js) finds each component: from the site root, so a 404 at any depth still draws, and at
// the address Vercel serves without a redirect. A component missing from this list is looked for beside the page instead.
window.__resources = {};
['HomePage', 'ServicesPage', 'WorkPage', 'MamasMunchesPage', 'AboutPage', 'ContactPage', 'SustainabilityPage', 'MicPage',
  'PrivacyPage', 'TermsPage', 'NotFoundPage', 'SiteHeader', 'SiteFooter', 'Logo', 'Button', 'CtaBand', 'BookCall', 'Giant2D'
].forEach(function (name) { window.__resources['./' + name + '.dc.html'] = '/' + name + '.dc'; });
// Safety net for a slow or broken connection: if the drawn page has not arrived 4 seconds in, show the plain copy of the page
// (static.css hides it only while <html> has the class "js"), and swap to the drawn page if it then arrives.
(function () {
  var html = document.documentElement, start = Date.now();
  var timer = setInterval(function () {
    var page = document.querySelector('#dc-root>.sc-host>.sc-host');
    if (page && page.firstElementChild && !page.firstElementChild.classList.contains('sc-placeholder')) {
      html.classList.add('js');
      clearInterval(timer);
    } else if (Date.now() - start > 4000) html.classList.remove('js');
  }, 200);
})();
