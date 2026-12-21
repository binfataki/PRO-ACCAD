(function () {
  const form = document.querySelector('#form');
  const input = document.querySelector('[name="receipt"]');
  if (!form || !input || !window.AccadScanner) return;
  const actions = form.querySelector('.actions') || form;
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'secondary'; button.textContent = 'Scanner le QR';
  const torch = document.createElement('button'); torch.type = 'button'; torch.className = 'secondary'; torch.textContent = 'Activer la torche'; torch.hidden = true;
  const video = document.createElement('video');
  video.className = 'internal-video'; video.setAttribute('playsinline', ''); video.hidden = true;
  actions.appendChild(button); actions.appendChild(torch); form.insertAdjacentElement('afterend', video);
  let stop = null;
  button.addEventListener('click', function () {
    if (stop) { stop(); stop = null; video.hidden = true; torch.hidden = true; button.textContent = 'Scanner le QR'; return; }
    video.hidden = false; button.textContent = 'Arrêter le scan';
    stop = AccadScanner.start(video, function (payload) {
      input.value = payload; if (stop) { stop(); stop = null; } video.hidden = true; torch.hidden = true; button.textContent = 'Scanner le QR'; form.requestSubmit();
    }, { onReady: function (camera) { torch.hidden = !camera.hasTorch; torch.textContent = 'Activer la torche'; torch.onclick = function () { const on = camera.toggleTorch(); torch.textContent = on ? 'Éteindre la torche' : 'Activer la torche'; }; }, onError: function (error) { video.hidden = true; torch.hidden = true; button.textContent = 'Scanner le QR'; setStatus('Caméra indisponible : ' + error.message + '. Utilisez la saisie manuelle.', true); } });
  });
})();
