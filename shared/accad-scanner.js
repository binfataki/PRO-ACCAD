/*!
 * ACCAD TRACE PRO — lecture du QR par la caméra (hors ligne).
 * Utilise BarcodeDetector quand le navigateur le fournit, sinon vendor/jsQR.js.
 * Usage :
 *   const stop = AccadScanner.start(videoElement, (texte) => { ... });
 *   stop();   // libère la caméra
 */
(function (root, factory) { root.AccadScanner = factory(root.jsQR); })(this, function (jsQR) {
  'use strict';

  function start(video, onText, opt) {
    opt = opt || {};
    var stopped = false, stream = null, last = '', lastAt = 0;
    var detector = ('BarcodeDetector' in window) ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
    var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });

    function emit(text) {
      var t = Date.now();
      if (text === last && t - lastAt < (opt.repeatMs || 2500)) return;   // évite 20 lectures du même QR
      last = text; lastAt = t; onText(text);
    }
    function tick() {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth) {
        var job;
        if (detector) job = detector.detect(video).then(function (r) { if (r.length) emit(r[0].rawValue); });
        else {
          var w = Math.min(video.videoWidth, 720), h = Math.round(video.videoHeight * w / video.videoWidth);
          canvas.width = w; canvas.height = h; ctx.drawImage(video, 0, 0, w, h);
          var img = ctx.getImageData(0, 0, w, h), code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
          if (code) emit(code.data);
          job = Promise.resolve();
        }
        job.catch(function () {}).then(function () { setTimeout(tick, 120); });
      } else setTimeout(tick, 120);
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (s) {
      if (stopped) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; video.srcObject = s; video.setAttribute('playsinline', '');
      var track = s.getVideoTracks()[0], capabilities = track && track.getCapabilities ? track.getCapabilities() : {};
      if (opt.onReady) opt.onReady({hasTorch: !!capabilities.torch, toggleTorch: function () { if (!track || !capabilities.torch) return false; var enabled = !track.__accadTorch; track.applyConstraints({advanced: [{torch: enabled}]}).then(function () { track.__accadTorch = enabled; }).catch(function () {}); return enabled; }});
      return video.play();
    }).then(tick).catch(function (e) { if (opt.onError) opt.onError(e); });

    return function stop() {
      stopped = true;
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      video.srcObject = null;
    };
  }
  return { start: start };
});
