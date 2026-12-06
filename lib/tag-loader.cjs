// webpack pre-loader: يعلّم مكوّنات القناة حتى نگدر نعدّل عناصرها بالتصدير مثل المعاينة
const { tagCode } = require('./tagger');
module.exports = function tagLoader(source) {
  return source + tagCode(String(source));
};
