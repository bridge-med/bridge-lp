/* 端末に残った古いページから呼ばれたときの入口。送る前の確認が入った、いまの版を読み込む。
   消すと、古いページを開いた人の画面が動かなくなる(mobile/scripts/patch-web-build.mjs が作る) */
globalThis.__EXPO_ROUTER_HYDRATE__ = false;
['/bridge-lp/daily-app/send-consent.js?v=e6ccef55', '/bridge-lp/daily-app/_expo/static/js/web/entry-9739ca41f438293461aaee8a7ed5233f.js'].forEach(function (src) {
  var s = document.createElement('script');
  s.src = src;
  s.async = false;
  document.head.appendChild(s);
});
