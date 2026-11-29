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
