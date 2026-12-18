// Platform 구현: 구글 앱스 스크립트의 Utilities를 쓴다.

function bytesToHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function makeGasPlatform() {
  var sha256Hex = function (str) {
    return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8));
  };
  return {
    sha256Hex: sha256Hex,
    // 무작위 UUID 여러 개를 섞어 해시한 값에서 필요한 길이만큼 쓴다.
    randomHex: function (bytes) {
      var out = '';
      while (out.length < bytes * 2) {
        out += sha256Hex(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
      }
      return out.slice(0, bytes * 2);
    },
    now: function () { return new Date(); },
  };
}
