// Google AdSense ad unit in the player page footer. The AdSense script itself is in index.html <head>
// (Google checks it there to verify the site). The unit shows once ADSENSE_SLOT is filled in
// (AdSense: Ads → By ad unit → Display ads → data-ad-slot).
const ADSENSE_CLIENT = 'ca-pub-7426265962201246';
const ADSENSE_SLOT = '';   // 'XXXXXXXXXX'

const slot = document.getElementById('ad-slot');
if (slot && ADSENSE_SLOT) {
  const ins = document.createElement('ins');
  ins.className = 'adsbygoogle';
  ins.style.display = 'block';
  Object.assign(ins.dataset, { adClient: ADSENSE_CLIENT, adSlot: ADSENSE_SLOT, adFormat: 'auto', fullWidthResponsive: 'true' });
  slot.append(ins);
  slot.hidden = false;
  (window.adsbygoogle = window.adsbygoogle || []).push({});
}
