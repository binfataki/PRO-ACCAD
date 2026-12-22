(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const num = v => Number(String(v ?? 0).replace(',', '.')) || 0;
  const money = v => `${num(v).toFixed(2)} USD`;
  const dateValue = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v || '') : d.toISOString().slice(0, 10); };
  const shortDate = v => { const d = dateValue(v).match(/^(\d{4})-(\d{2})-(\d{2})$/); return d ? `${d[3]}-${d[2]}-${d[1].slice(-2)}` : dateValue(v); };
  const status = (expected, paid) => expected && paid >= expected ? 'PAYE' : paid ? 'PARTIEL' : 'IMPAYE';
  const site = r => String(r.CODE_ENTREPOT || r.POINT_EXPLOITATION || r.SITE || '—');
  const tariff = (r, state) => {
    const frozen = num(r.TARIF_APPLIQUE);
    if (frozen > 0) return frozen;
    const cat = String(r.CATEGORIE || '').toUpperCase();
    const found = (state.tarifs || []).find(t => String(t.CATEGORIE || '').toUpperCase() === cat && String(t.STATUT || '').toUpperCase() !== 'INACTIF');
    return num(found && found.MONTANT);
  };
  function state() { return window.ACCAD_DASHBOARD_STATE || {}; }
  function globalReportFilters() {
    return {
      search: ($('#global-search')?.value || '').trim().toUpperCase(),
      status: $('#global-status')?.value || 'TOUS',
      site: $('#global-site')?.value || 'TOUS',
      agency: $('#global-agency')?.value || 'TOUS',
      category: $('#global-category')?.value || 'TOUS',
      period: $('#global-period')?.value || 'TOUS',
      from: $('#global-date-from')?.value || '',
      to: $('#global-date-to')?.value || ''
    };
  }
  function globalDateAllowed(value, filters) {
    if (filters.period === 'TOUS') return true;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return false;
    const start = new Date(); start.setHours(0, 0, 0, 0);
    let from = start, to = new Date(start);
    if (filters.period === '7J') from = new Date(start.getTime() - 6 * 86400000);
    else if (filters.period === '30J') from = new Date(start.getTime() - 29 * 86400000);
    else if (filters.period === 'MOIS') from = new Date(start.getFullYear(), start.getMonth(), 1);
    else if (filters.period === 'PERSONNALISE') {
      from = filters.from ? new Date(filters.from + 'T00:00:00') : new Date(0);
      to = filters.to ? new Date(filters.to + 'T23:59:59') : new Date(8640000000000000);
    }
    return date >= from && date <= to;
  }
  function rowsForReport() {
    const s = state(), payments = s.payments || [], filters = globalReportFilters(), from = $('#report-from')?.value || '', to = $('#report-to')?.value || '', kind = $('#report-kind')?.value || 'agences', selectedAgent = kind === 'agents' ? ($('#report-agent')?.value || 'TOUS') : 'TOUS', selectedAgency = kind === 'agences' ? ($('#report-agency')?.value || 'TOUS') : 'TOUS', selectedSite = kind === 'entrepots' ? ($('#report-site')?.value || 'TOUS') : 'TOUS', selectedStatus = {payees:'PAYE',partielles:'PARTIEL',impayees:'IMPAYE'}[kind];
    const paid = new Map(); payments.filter(p => String(p.STATUT || '').toUpperCase() === 'CONFIRME').forEach(p => { const id = String(p['ID DECLARATION'] || ''); paid.set(id, (paid.get(id) || 0) + num(p.MONTANT)); });
    const agentDeclarations = selectedAgent === 'TOUS' ? null : new Set(payments.filter(p => String(p.ID_AGENT || '') === selectedAgent).map(p => String(p['ID DECLARATION'] || '')));
    return (s.rows || []).map(r => { const id = String(r['ID DECLARATION'] || ''), expected = tariff(r, s), received = paid.get(id) || 0; return { ...r, id, expected, received, remaining: Math.max(expected - received, 0), state: status(expected, received) }; }).filter(r => {
      const d = dateValue(r.DATE_E || r.DATE), haystack = [r.id, r.NUMERO_E, r.AGENCE, r.CATEGORIE, r.DESIGNATION, site(r)].map(v => String(v || '').toUpperCase());
      const reportDate = (!from || d >= from) && (!to || d <= to), globalSite = filters.site === 'TOUS' || site(r) === filters.site, globalAgency = filters.agency === 'TOUS' || String(r.AGENCE || '') === filters.agency, globalCategory = filters.category === 'TOUS' || String(r.CATEGORIE || '') === filters.category, globalStatus = filters.status === 'TOUS' || r.state === filters.status, globalSearch = !filters.search || haystack.some(v => v.includes(filters.search));
      return reportDate && globalDateAllowed(r.DATE_E || r.DATE, filters) && (!agentDeclarations || agentDeclarations.has(r.id)) && (!selectedStatus || r.state === selectedStatus) && (!selectedAgency || selectedAgency === 'TOUS' || String(r.AGENCE || '') === selectedAgency) && (!selectedSite || selectedSite === 'TOUS' || site(r) === selectedSite) && globalSite && globalAgency && globalCategory && globalStatus && globalSearch;
    });
  }
  function detailTable(rows) { return `<table class="monitor-table"><thead><tr><th>E du DD-MM-AA</th><th>ID déclaration</th><th>Catégorie</th><th>Description</th><th>Agence</th><th>Entrepôt</th><th>Statut</th><th>Attendu</th><th>Perçu</th><th>Reste</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.NUMERO_E || '—')}</b> du ${esc(shortDate(r.DATE_E || r.DATE))}</td><td>${esc(r.id)}</td><td>${esc(r.CATEGORIE || '—')}</td><td>${esc(r.DESIGNATION || '—')}</td><td>${esc(r.AGENCE || '—')}</td><td>${esc(site(r))}</td><td class="${r.state === 'PAYE' ? 'money-ok' : r.state === 'IMPAYE' ? 'money-warn' : ''}">${esc(r.state)}</td><td>${money(r.expected)}</td><td class="money-ok">${money(r.received)}</td><td class="money-warn">${money(r.remaining)}</td></tr>`).join('') || '<tr><td colspan="10">Aucune déclaration pour cette période.</td></tr>'}</tbody></table>`; }
  function renderReports() {
    toggleReportSelector();
    const kind = $('#report-kind')?.value || 'agences', rows = rowsForReport(), s = state();
    let groups = new Map();
    const selectedAgent = $('#report-agent')?.value || 'TOUS', selectedAgency = $('#report-agency')?.value || 'TOUS', selectedSite = $('#report-site')?.value || 'TOUS';
    if ((kind === 'agents' && selectedAgent !== 'TOUS') || (kind === 'agences' && selectedAgency !== 'TOUS') || (kind === 'entrepots' && selectedSite !== 'TOUS')) { $('#report-output').innerHTML = detailTable(rows); $('#report-summary').textContent = `${rows.length} déclaration(s) analysée(s)`; return; }
    if (kind === 'agents') {
      const detailed = selectedAgent !== 'TOUS';
      (s.payments || []).filter(p => String(p.STATUT || '').toUpperCase() === 'CONFIRME' && rows.some(r => r.id === String(p['ID DECLARATION'] || ''))).forEach(p => { const k = String(p.ID_AGENT || '—'), x = groups.get(k) || { amount: 0, count: 0, dossiers: [], days: new Set() }; x.amount += num(p.MONTANT); x.count++; x.dossiers.push(String(p['ID DECLARATION'] || '—')); x.days.add(shortDate(p.DATE)); groups.set(k, x); });
      $('#report-output').innerHTML = detailed ? `<table class="monitor-table"><thead><tr><th>Agent</th><th>Dossiers</th><th>Montant perçu</th><th>Jours de perception</th><th>À déposer sur la période</th></tr></thead><tbody>${[...groups].map(([k,x]) => `<tr><td><b>${esc(k)}</b><br>${esc((s.agents||[]).find(a=>String(a.ID_AGENT)===k)?.NOM || '')}</td><td>${x.count}<br><small>${esc(x.dossiers.join(', '))}</small></td><td>${money(x.amount)}</td><td>${esc([...x.days].join(', '))}</td><td><b>${money(x.amount)}</b></td></tr>`).join('') || '<tr><td colspan="5">Aucun agent pour cette période.</td></tr>'}</tbody></table>` : `<table class="monitor-table"><thead><tr><th>Agent</th><th>Opérations</th><th>Montant perçu</th><th>À déposer sur la période</th></tr></thead><tbody>${[...groups].map(([k,x]) => `<tr><td><b>${esc(k)}</b><br>${esc((s.agents||[]).find(a=>String(a.ID_AGENT)===k)?.NOM || '')}</td><td>${x.count}</td><td>${money(x.amount)}</td><td><b>${money(x.amount)}</b></td></tr>`).join('') || '<tr><td colspan="4">Aucun agent pour cette période.</td></tr>'}</tbody></table>`;
    } else if (['payees','partielles','impayees'].includes(kind)) {
      $('#report-output').innerHTML = `<table class="monitor-table"><thead><tr><th>Date</th><th>ID déclaration</th><th>Agence</th><th>Entrepôt</th><th>Catégorie</th><th>Attendu</th><th>Perçu</th><th>Reste</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(shortDate(r.DATE_E || r.DATE))}</td><td><b>${esc(r.id)}</b></td><td>${esc(r.AGENCE || '—')}</td><td>${esc(site(r))}</td><td>${esc(r.CATEGORIE || '—')}</td><td>${money(r.expected)}</td><td>${money(r.received)}</td><td>${money(r.remaining)}</td></tr>`).join('') || '<tr><td colspan="8">Aucune déclaration pour cette période.</td></tr>'}</tbody></table>`;
    } else {
      const key = kind === 'entrepots' ? site : r => String(r.AGENCE || 'INCONNUE');
      rows.forEach(r => { const k = key(r), x = groups.get(k) || { count: 0, paid: 0, partial: 0, unpaid: 0, expected: 0, received: 0 }; x.count++; x.expected += r.expected; x.received += r.received; x[r.state === 'PAYE' ? 'paid' : r.state === 'PARTIEL' ? 'partial' : 'unpaid']++; groups.set(k, x); });
      $('#report-output').innerHTML = `<table class="monitor-table"><thead><tr><th>${kind === 'entrepots' ? 'Entrepôt' : 'Agence'}</th><th>Déclarations</th><th>Payées</th><th>Partielles</th><th>Impayées</th><th>Attendu</th><th>Perçu</th><th>Reste</th></tr></thead><tbody>${[...groups].map(([k,x]) => `<tr><td><b>${esc(k)}</b></td><td>${x.count}</td><td class="money-ok">${x.paid}</td><td>${x.partial}</td><td class="money-warn">${x.unpaid}</td><td>${money(x.expected)}</td><td>${money(x.received)}</td><td>${money(x.expected-x.received)}</td></tr>`).join('') || '<tr><td colspan="8">Aucune donnée pour cette période.</td></tr>'}</tbody></table>`;
    }
    $('#report-summary').textContent = `${rows.length} déclaration(s) analysée(s)`;
  }
  function addTab(tab, label, small) { const nav = $('.sidebar-tabs'); if (!nav || nav.querySelector(`[data-tab="${tab}"]`)) return; const b = document.createElement('button'); b.dataset.tab = tab; b.innerHTML = `<span>${label}</span><small>${small}</small>`; nav.appendChild(b); }
  function activate(tab) { document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab)); document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`)); if (tab === 'rapports') renderReports(); if (tab === 'sorties') loadOutputs(); }
  function setup() {
    addTab('rapports', 'Rapports', 'Analyses et synthèses'); addTab('sorties', 'Sortie des fonds', 'Mouvements de caisse');
    const main = $('main'); if (!main || $('#tab-rapports')) return;
    const reports = document.createElement('section'); reports.id = 'tab-rapports'; reports.className = 'panel tab-panel'; reports.innerHTML = '<h2>Rapports</h2><p class="muted">Analysez les déclarations, les paiements et les agents sur la période choisie.</p><div class="dashboard-actions"><label class="field">Du<input id="report-from" type="date"></label><label class="field">Au<input id="report-to" type="date"></label><label class="field">Rapport<select id="report-kind"><option value="agences">Agences : payées, partielles, impayées</option><option value="agents">Agents : perception et dossiers</option><option value="entrepots">Entrepôts : état des déclarations</option><option value="payees">Déclarations payées</option><option value="partielles">Déclarations partielles</option><option value="impayees">Déclarations impayées</option></select></label><button id="report-refresh" type="button">Afficher</button><button id="report-pdf" type="button">Télécharger le PDF</button></div><p id="report-summary" class="muted"></p><div class="table-wrap" id="report-output"></div>'; main.appendChild(reports);
    const outputs = document.createElement('section'); outputs.id = 'tab-sorties'; outputs.className = 'panel tab-panel'; outputs.innerHTML = '<h2>Sortie des fonds</h2><p class="muted">Enregistrez comment l’argent quitte les mains de l’agent dépôt. Le montant est contrôlé par rapport au solde disponible.</p><form id="fund-output-form" class="dashboard-actions"><label class="field">Agent dépôt<select id="fund-agent" required></select></label><label class="field">Montant (USD)<input id="fund-amount" type="number" min="0.01" step="0.01" required></label><label class="field">Destination<input id="fund-destination" placeholder="Ex. Banque, administration…"></label><label class="field" style="min-width:260px">Motif<input id="fund-motif" placeholder="Pourquoi cette sortie ?" required></label><button type="submit">Enregistrer la sortie</button></form><p id="fund-status" class="notice" hidden></p><h3>Sorties enregistrées</h3><div class="table-wrap" id="fund-output-list"></div>'; main.appendChild(outputs);
    const agentField = document.createElement('label'); agentField.className = 'field'; agentField.innerHTML = 'Agent<select id="report-agent"><option value="TOUS">Tous les agents</option></select>'; reports.querySelector('.dashboard-actions').insertBefore(agentField, reports.querySelector('#report-kind').closest('label'));
    const agencyField = document.createElement('label'); agencyField.className = 'field'; agencyField.innerHTML = 'Agence<select id="report-agency"><option value="TOUS">Toutes les agences</option></select>'; reports.querySelector('.dashboard-actions').insertBefore(agencyField, reports.querySelector('#report-kind').closest('label'));
    const siteField = document.createElement('label'); siteField.className = 'field'; siteField.innerHTML = 'Entrepôt<select id="report-site"><option value="TOUS">Tous les entrepôts</option></select>'; reports.querySelector('.dashboard-actions').insertBefore(siteField, reports.querySelector('#report-kind').closest('label')); fillReportFilters();
    document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => activate(b.dataset.tab))); $('#report-refresh').onclick = renderReports; $('#report-pdf').onclick = downloadReportPdf; ['report-from','report-to','report-agent','report-agency','report-site'].forEach(id => $('#' + id).addEventListener('change', renderReports)); ['global-search','global-status','global-site','global-agency','global-category','global-period','global-date-from','global-date-to'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener(id === 'global-search' ? 'input' : 'change', () => { if (document.querySelector('#tab-rapports.active')) renderReports(); }); }); $('#report-kind').addEventListener('change', () => { toggleReportSelector(); renderReports(); }); $('#fund-output-form').onsubmit = saveOutput; toggleReportSelector();
  }
  function downloadReportPdf() { const kind = $('#report-kind')?.value || 'agences', query = new URLSearchParams({kind, from: $('#report-from')?.value || '', to: $('#report-to')?.value || '', agent: kind === 'agents' ? ($('#report-agent')?.value || 'TOUS') : 'TOUS', agency: kind === 'agences' ? ($('#report-agency')?.value || 'TOUS') : 'TOUS', site: kind === 'entrepots' ? ($('#report-site')?.value || 'TOUS') : 'TOUS'}); window.open('/api/reports/pdf?' + query.toString(), '_blank', 'noopener'); }
  async function loadOutputs() { const s=state(), select=$('#fund-agent'); if (!select) return; select.innerHTML='<option value="">Sélectionner l’agent dépôt</option>'+(s.agents||[]).map(a=>`<option value="${esc(a.ID_AGENT)}">${esc(a.ID_AGENT)} — ${esc(a.NOM || '')}</option>`).join(''); const r=await fetch('/api/fund-outputs'); const d=await r.json(); $('#fund-output-list').innerHTML=(d.outputs||[]).length?`<table class="monitor-table"><thead><tr><th>Date</th><th>Agent</th><th>Montant</th><th>Destination</th><th>Motif</th></tr></thead><tbody>${d.outputs.map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.agent_id)}</td><td>${money(x.amount)}</td><td>${esc(x.destination || '—')}</td><td>${esc(x.motif)}</td></tr>`).join('')}</tbody></table>`:'<p class="muted">Aucune sortie de fonds enregistrée.</p>'; }
  async function saveOutput(e) { e.preventDefault(); const status=$('#fund-status'); status.hidden=false; status.textContent='Enregistrement…'; const r=await fetch('/api/fund-outputs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({agent_id:$('#fund-agent').value,amount:$('#fund-amount').value,destination:$('#fund-destination').value,motif:$('#fund-motif').value})}); const d=await r.json(); status.textContent=d.success?'Sortie enregistrée. Solde restant : '+(d.available == null ? '—' : money(d.available)):(d.error||'Impossible d’enregistrer la sortie.'); status.className=d.success?'notice':'notice error'; if(d.success){e.target.reset();loadOutputs();} }
  function fillReportFilters() { const s=state(), agent=$('#report-agent'), agency=$('#report-agency'), siteSelect=$('#report-site'); if(agent)agent.innerHTML='<option value="TOUS">Tous les agents</option>'+(s.agents||[]).map(a=>`<option value="${esc(a.ID_AGENT)}">${esc(a.ID_AGENT)} — ${esc(a.NOM||'')}</option>`).join(''); if(agency)agency.innerHTML='<option value="TOUS">Toutes les agences</option>'+[...new Set((s.rows||[]).map(r=>r.AGENCE).filter(Boolean))].sort().map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join(''); if(siteSelect)siteSelect.innerHTML='<option value="TOUS">Tous les entrepôts</option>'+[...new Set((s.rows||[]).map(site).filter(v=>v&&v!=='—'))].sort().map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join(''); }
  function toggleReportSelector() { const kind=$('#report-kind')?.value || 'agences'; const show={agent:kind==='agents',agency:kind==='agences',site:kind==='entrepots'}; ['agent','agency','site'].forEach(key=>{const field=$('#report-'+key)?.closest('label'); if(field){field.hidden=!show[key];field.style.display=show[key]?'':'none';}}); }
  const timer=setInterval(()=>{ if(window.ACCAD_DASHBOARD_STATE){clearInterval(timer);setup();} },100); window.addEventListener('load',()=>setTimeout(setup,500));
})();
