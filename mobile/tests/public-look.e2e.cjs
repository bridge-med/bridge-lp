// public-egress.e2e.cjs の中の「見た目:」の検査だけを走らせる。分けているのは、1 本の上限(300 秒)に余裕を持たせるため。
process.argv[2] ||= '^見た目:';
require('./public-egress.e2e.cjs');
