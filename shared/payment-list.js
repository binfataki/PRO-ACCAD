(function () {
  const input = document.querySelector('[name="id"]');
  if (!input || !window.ACCAD_API) return;
  const field = input.closest('.field');
  const select = document.createElement('select');
  select.name = 'id'; select.required = true; select.disabled = true;
  select.innerHTML = '<option value="">Chargement des déclarations…</option>';
  input.replaceWith(select);
  const status = document.querySelector('[data-status]');
  const esc = window.escapeHtml || ((v) => String(v || ''));
  ACCAD_API.request('sync', {}, 'GET').then((data) => {
    const rows = data.declarations || [];
    select.innerHTML = '<option value="">Sélectionner une déclaration</option>';
    rows.forEach((row) => {
      const option = document.createElement('option');
      const paid = String(row.STATUT_PAIEMENT || 'IMPAYE').toUpperCase() === 'PAYE';
      option.value = row['ID DECLARATION'] || '';
      option.textContent = `${row['ID DECLARATION'] || 'Sans ID'} · E.${row.NUMERO_E || '—'} · ${row.AGENCE || 'Agence inconnue'} · ${row.CODE_ENTREPOT || ''} · ${paid ? 'DÉJÀ PAYÉ' : 'IMPAYÉ'}`;
      option.disabled = paid || !option.value;
      select.appendChild(option);
    });
    select.disabled = false;
    if (status) status.textContent = `${rows.length} déclaration(s) synchronisée(s) pour cet espace.`;
  }).catch((error) => {
    select.innerHTML = '<option value="">Synchronisation impossible</option>';
    if (status) { status.textContent = error.message; status.className = 'notice error'; }
  });
})();
