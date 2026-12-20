/* Outils d'administration du dashboard : contrôle d'intégrité et annulation de reçu. */
(function () {
  'use strict';
  const { $, escapeHtml: esc } = window.ACCAD_UI, api = window.ACCAD_API;
  const panel = document.getElementById('tab-admin');
  if (!panel) return;
  const section = document.createElement('div');
  section.innerHTML = '<hr><h3>Contrôle d’intégrité</h3><p class="muted">Liste les anomalies (reçus sans paiement, statuts incohérents, codes faibles…) sans rien modifier.</p>' +
    '<div class="actions"><button type="button" id="audit-run">Lancer le contrôle</button></div><div id="audit-out"></div>' +
    '<hr><h3>Annuler un reçu</h3><p class="muted">Le reçu et son paiement sont marqués ANNULE (jamais supprimés) et le statut du dossier est recalculé.</p>' +
    '<div class="dashboard-actions"><label class="field">N° de reçu<input id="cancel-number" placeholder="AMI-20261220-000003"></label>' +
    '<label class="field">Motif<input id="cancel-reason" placeholder="Obligatoire"></label><button type="button" id="cancel-run" class="secondary">Annuler le reçu</button></div><div id="cancel-out"></div>';
  panel.appendChild(section);

  $('#audit-run').addEventListener('click', async event => {
    const out = $('#audit-out'), button = event.currentTarget;
    button.disabled = true; out.className = 'notice'; out.textContent = 'Analyse…';
    try {
      const report = await api.request('admin.audit');
      out.className = report.count ? 'notice warn' : 'notice';
      out.innerHTML = report.count
        ? '<b>' + report.count + ' anomalie(s)</b><div class="table-wrap"><table class="monitor-table"><thead><tr><th>Type</th><th>Cible</th><th>Détail</th></tr></thead><tbody>' +
          report.issues.map(i => '<tr><td>' + esc(i.type) + '</td><td>' + esc(i.cible) + '</td><td>' + esc(i.detail) + '</td></tr>').join('') + '</tbody></table></div>'
        : 'Aucune anomalie détectée.';
    } catch (error) { out.className = 'notice error'; out.textContent = error.message; }
    finally { button.disabled = false; }
  });

  $('#cancel-run').addEventListener('click', async () => {
    const out = $('#cancel-out'), number = $('#cancel-number').value.trim().toUpperCase(), reason = $('#cancel-reason').value.trim();
    if (!number || !reason) { out.className = 'notice error'; out.textContent = 'Numéro de reçu et motif obligatoires.'; return; }
    if (!window.confirm('Annuler définitivement le reçu ' + number + ' ?')) return;
    try {
      const r = await api.request('admin.recu.cancel', { NUMERO_RECU: number, MOTIF: reason });
      out.className = 'notice';
      out.textContent = r.duplicate ? 'Ce reçu était déjà annulé.' : 'Reçu annulé' + (r.declarationStatus ? ' · dossier : ' + r.declarationStatus : '') + '.';
    } catch (error) { out.className = 'notice error'; out.textContent = error.message; }
  });
})();
