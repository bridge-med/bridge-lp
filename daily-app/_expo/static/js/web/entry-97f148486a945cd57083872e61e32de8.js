/* 端末に残った古いページから呼ばれたときの入口。送る前の確認が入った、いまの版を読み込む。
   消すと、古いページを開いた人の画面が動かなくなる(mobile/scripts/patch-web-build.mjs が作る) */
globalThis.__EXPO_ROUTER_HYDRATE__ = false;
['/bridge-lp/daily-app/send-consent.js?v=3e9010b3', '/bridge-lp/daily-app/_expo/static/js/web/entry-780ded1d630f0ec23c2d37feb690cacb.js'].forEach(function (src) {
  var s = document.createElement('script');
  s.src = src;
  s.async = false;
  document.head.appendChild(s);
});
