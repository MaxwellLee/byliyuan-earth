// Shared by the independent static pages. Preserve the live recording and
// account nodes so map selection, sign-in handlers and deep links survive.
(() => {
  const main = document.querySelector('main');
  let mast = document.querySelector('body > header.mast, body > header');
  if (!main || mast?.classList.contains('hn')) return;
  const drama = !!document.querySelector('main > nav .station');
  if (!mast) {
    if (!drama) return;
    mast = document.createElement('header');
    main.before(mast);
  }
  const record = document.getElementById('contribute-here');
  const account = document.getElementById('account');
  const map = document.getElementById('map-link');
  const onCommunity = !!(account || map || document.getElementById('upload-form'));
  const file = location.pathname.split('/').pop().replace(/\.html$/, '');
  const current = drama ? 'radio-play' : onCommunity ? 'community' :
    file === 'tune' || file === 'exam' ? file : 'index';
  const titleTag = !main.querySelector('h1') && mast.querySelector('h1') ? 'h1' : 'span';

  // Four tiny illustrated vignettes, drawn for this set of buttons.
  const icons = {
    index: `<path fill="#a6e0c6" d="m2.8 12 10-4 11 4 10-4 2 21-10 4-12-4-11 4z"/>
      <path fill="#fff8ca" d="m13 8 11 4 1.8 21-12-4z"/>
      <path fill="none" d="m6 25 5-3m-1.7-7 .7 3m17 7 5-3"/>
      <g class="hn-hop"><path fill="#ff7955" d="M28 11c0 5-8.5 12.8-8.5 12.8S11 16 11 11a8.5 8.5 0 1 1 17 0Z"/>
      <circle fill="#fffaf1" cx="19.5" cy="10.8" r="3"/></g>`,
    tune: `<g transform="rotate(-9 19 18)"><path d="M5 24v-6a14 14 0 0 1 28 0v6h-4v-6a10 10 0 0 0-20 0v6Z" fill="#ffcb50"/>
      <rect x="2" y="17" width="10" height="14" rx="4" fill="#52c4b6"/><rect x="26" y="17" width="10" height="14" rx="4" fill="#52c4b6"/>
      <path d="M7 18v12m24-12v12M15 24v3m4-8v13m4-10v7" fill="none" class="hn-hop"/></g>`,
    'radio-play': `<g class="hn-hop"><path d="M6 12Q0 5 7 6q3-7 6 0 7-4 3 5" fill="#f7775a"/>
      <path fill="#fff" d="M3 29V18a8 8 0 0 1 16 0v11q-4 5-16 0Z"/>
      <path fill="#ffae45" d="m17 18 6 3-6 3Z"/><path d="M12.5 17v1"/></g>
      <path fill="#ffce4f" d="M23 30V19a6.4 6.4 0 0 1 12.8 0l-.2 11Q32 34 23 30Z"/>
      <path fill="#ff8562" d="M25 21q-7 4-8 1-1 6 9 4"/><path d="M29 19v1m-9-10 2-5m2 6 4-3"/>`,
    exam: `<g transform="rotate(9 19 18)">
      <rect x="2" y="6" width="34" height="25" rx="4" fill="#fa8d70"/>
      <path d="M6 11h26v12H6z" fill="#fff3cc"/>
      <path fill="#ffcd46" d="m9 31 2-5h16l2 5Z"/>
      <g class="hn-hop"><circle cx="12" cy="17" r="3.2" fill="#fff"/><circle cx="26" cy="17" r="3.2" fill="#fff"/>
      <path d="M18 19q1 1.5 2 0" fill="none"/></g></g>`,
    mic: `<g transform="rotate(18 19 18)"><rect x="12" y="2" width="14" height="22" rx="7" fill="#ffcc53"/>
      <path d="M12 10h4m6 0h4m-14 5h4m6 0h4"/><path d="M7 17a12 12 0 0 0 24 0M19 29v5m-6 0h12" stroke="#fff7d5" fill="none"/></g>`
  };
  const icon = k => `<svg class="hn-art" viewBox="0 0 38 36" aria-hidden="true">${icons[k]}</svg>`;
  const entries = [['index','方言地图'],['tune','听声辩位'],['radio-play','鸡同鸭讲'],['exam','听力测试']];
  const links = entries.map(([k,label]) =>
    `<a class="hn-tab hn-${k}${k === 'exam' ? ' exam-entry' : ''}" href="${k}.html"${k === current ? ' aria-current="page"' : ''}>${icon(k)}<span>${label}</span></a>`
  );
  if (drama) document.querySelector('main > nav')?.remove();
  mast.classList.add('mast','hn');
  mast.innerHTML = `<a class="hn-logo" href="index.html">
      <img class="hn-speaker" width="60" height="60" alt="" src="assets/atlas-icon-v1.webp">
      <${titleTag} class="hn-title"><img class="hn-word" width="780" height="247" alt="方言中国" src="assets/voice-wordmark.webp"></${titleTag}>
    </a>
    <nav class="hn-tabs" aria-label="方言中国频道">${links.join('')}</nav>
    <div class="hn-actions">
      <a class="hn-me" href="https://byliyuan.com/" title="李元胡闹AI · 回到李元的主页" aria-label="李元胡闹AI，回到李元的个人主页">
        <img src="assets/liyuan.jpg" width="44" height="44" alt="李元">
      </a>
    </div>`;
  const logo = mast.querySelector('.hn-logo');
  if (map) {
    map.className = 'hn-logo';
    map.replaceChildren(...logo.childNodes);
    logo.replaceWith(map);
  }
  const actions = mast.querySelector('.hn-actions');
  if (account) {
    actions.prepend(account);
  } else {
    const button = record || document.createElement('a');
    button.classList.add('hn-record');
    if (!record) button.href = 'community.html?tab=submit';
    button.innerHTML = icon('mic') + '<span>录一句家乡话</span>';
    actions.prepend(button);
  }
})();
