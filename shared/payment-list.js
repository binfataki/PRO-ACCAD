(function () {
  const original = document.querySelector('[name="id"]');
  if (!original || !window.ACCAD_API) return;
  const field = original.closest('.field');
  const form = original.closest('form');
  const eField = document.createElement('label');
  eField.className = 'field declaration-filter';
  eField.innerHTML = '<span>Numéro E</span><input name="numeroEFilter" inputmode="numeric" autocomplete="off" placeholder="Saisir les chiffres du numéro E">';
  const hiddenId = document.createElement('input');
  hiddenId.type = 'hidden'; hiddenId.name = 'id'; hiddenId.required = true;
  const results = document.createElement('div');
  results.className = 'declaration-results';
  results.innerHTML = '<p class="muted">Saisissez un numéro E pour afficher les déclarations correspondantes.</p>';
  field?.replaceWith(eField, results);
  form?.appendChild(hiddenId);
  const eInput = eField.querySelector('input');
  const status = document.querySelector('[data-status]');
  let rows = [];
  function render() {
    const query = String(eInput.value || '').replace(/\D/g, '');
    const filtered = rows.filter(row => {
      const rowE = String(row.NUMERO_E || '').replace(/\D/g, '');
      return !query || rowE.includes(query);
    });
    hiddenId.value = '';
    if (!filtered.length) {
      results.innerHTML = '<p class="muted">Aucune déclaration correspondante.</p>';
      return;
    }
    results.innerHTML = '<p class="muted results-caption">Déclarations correspondantes :</p>' + filtered.map((row, index) => {
      const paid = String(row.STATUT_PAIEMENT || 'IMPAYE').toUpperCase() === 'PAYE';
      return `<button type="button" class="declaration-result${paid ? ' already-paid' : ''}" data-result-index="${index}" ${paid ? 'disabled' : ''}><b>E.${row.NUMERO_E || '—'}</b><span>${row.AGENCE || 'Agence inconnue'} · ${row.CATEGORIE || '—'}</span><small>${paid ? 'DÉJÀ PAYÉ' : (row['ID DECLARATION'] || 'Sans ID')}</small></button>`;
    }).join('');
    results.querySelectorAll('[data-result-index]').forEach((button, index) => button.addEventListener('click', () => {
      const row = filtered[index];
      hiddenId.value = row['ID DECLARATION'] || '';
      results.querySelectorAll('.declaration-result').forEach(item => item.classList.remove('selected'));
      button.classList.add('selected');
      if (status) status.textContent = `Déclaration sélectionnée : E.${row.NUMERO_E || '—'}.`;
      hiddenId.dispatchEvent(new Event('change', {bubbles: true}));
    }));
  }
  eInput.addEventListener('input', render);
  ACCAD_API.request('sync', {}, 'GET').then(data => { rows = data.declarations || []; render(); if (status) status.textContent = `${rows.length} déclaration(s) disponible(s).`; }).catch(error => { results.innerHTML = '<p class="notice error">Synchronisation impossible.</p>'; if (status) { status.textContent = error.message; status.className = 'notice error'; } });
})();
