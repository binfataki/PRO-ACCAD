(function(){
  const $=s=>document.querySelector(s); const cfg=window.ACCAD_TRACE_PRO;
  const logo='<img src="../assets/logo.png" alt="ACCAD">';
  document.querySelectorAll('[data-brand]').forEach(e=>e.innerHTML=logo+'<span>ACCAD TRACE PRO<small>'+cfg.bureau+'</small></span>');
  const top=document.querySelector('.top, .dashboard-topbar');
  if(top&&!top.querySelector('.sync-indicator')){
    const indicator=document.createElement('span'); indicator.className='sync-indicator'; indicator.setAttribute('aria-live','polite'); indicator.textContent='Synchronisation : jamais';
    top.appendChild(indicator);
    const key='accad_trace_pro_last_sync_'+location.pathname;
    const saved=localStorage.getItem(key); if(saved) indicator.textContent='Dernière synchronisation : '+saved;
    window.addEventListener('accad:sync-start',()=>{indicator.className='sync-indicator syncing';indicator.textContent='Synchronisation en cours…';});
    window.addEventListener('accad:sync-success',()=>{const time=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});localStorage.setItem(key,time);indicator.className='sync-indicator synced';indicator.textContent='Synchronisé à '+time;});
    window.addEventListener('accad:sync-error',event=>{indicator.className='sync-indicator sync-error';indicator.textContent='Échec de synchronisation';indicator.title=event.detail?.message||'';});
  }
  const status=$('[data-status]');
  window.setStatus=(message,error=false)=>{
    if(status){status.textContent=message;status.className=error?'notice error':'notice';}
    const form=document.querySelector('#form'), button=form?.querySelector('button[type="submit"],button:not([type])');
    if(form?.dataset.paymentBusy==='true'&&button){
      if(error){button.disabled=false;button.textContent=button.dataset.originalText||'Confirmer le paiement';form.dataset.paymentBusy='false';}
      else if(message){button.disabled=true;button.textContent='Paiement exécuté';form.dataset.paymentBusy='done';}
    }
  };
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(form?.id!=='form')return;
    const button=form.querySelector('button[type="submit"],button:not([type])');
    if(button){button.dataset.originalText=button.textContent;button.disabled=true;button.textContent='Traitement…';form.dataset.paymentBusy='true';}
  },true);
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('button');
    if(!button||button.type==='submit'||button.dataset.tab||button.dataset.busy==='true')return;
    button.dataset.busy='true';button.dataset.originalText=button.textContent;button.disabled=true;button.textContent='Chargement…';
    window.setTimeout(()=>{if(button.dataset.busy==='true'){button.disabled=false;button.textContent=button.dataset.originalText||'Terminé';button.dataset.busy='false'}},15000);
  },true);
  window.escapeHtml=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  const path=location.pathname.toLowerCase();
  if(!window.ACCAD_SITE){
    if(path.includes('paiement-amicongo'))window.ACCAD_SITE={serviceId:'617B001',label:'Amicongo',scope:'SITE'};
    else if(path.includes('paiement-jokas'))window.ACCAD_SITE={serviceId:'617B002',label:'Jokas',scope:'SITE'};
    else if(path.includes('paiement-hors-entrepot'))window.ACCAD_SITE={serviceId:'617B000',label:'Hors entrepôt',scope:'SITE'};
    else if(path.includes('paiement-guichet'))window.ACCAD_SITE={serviceId:'GUICHET',label:'Guichet',scope:'GENERAL'};
    else if(path.includes('verification-cinq'))window.ACCAD_SITE={location:'CINQ'};
    else if(path.includes('verification-kasindi'))window.ACCAD_SITE={location:'KASINDI'};
  }
  const amount=document.querySelector('input[name="amount"]');
  if(amount){
    amount.required=false;
    amount.placeholder='Tarif automatique ou montant partiel';
    const label=amount.closest('label');
    if(label&&!label.querySelector('.amount-help')){
      const note=document.createElement('small'); note.className='muted amount-help';
      note.textContent='Laissez vide pour appliquer le tarif. Saisissez un montant pour un paiement partiel.';
      label.appendChild(note);
    }
  }
  const main=document.querySelector('main');
  const needsAuth=!!document.querySelector('input[name="agent"],input[name="agentCode"]')||/Dashboard|Reçu/i.test(document.title);
  let resolveAuth;
  window.ACCAD_AUTH_READY=new Promise(resolve=>{resolveAuth=resolve});
  if(!main||!needsAuth||!window.ACCAD_API){resolveAuth();return;}
  const sessionKey='accad_trace_pro_session';
  const gate=document.createElement('section'); gate.className='panel auth-gate';
  gate.innerHTML='<div class="auth-card"><h1>Connexion</h1><p class="muted">Identifiez-vous avant d’utiliser cet espace ACCAD TRACE PRO.</p><form id="authForm"><label class="field">ID agent<input name="authId" autocomplete="username" required></label><label class="field">Code agent<input name="authCode" type="password" inputmode="numeric" autocomplete="current-password" required></label><button>Se connecter</button><div data-auth-status></div></form></div>';
  document.body.insertBefore(gate,main); main.hidden=true;
  const authStatus=gate.querySelector('[data-auth-status]');
  function applySession(session){
    window.ACCAD_SESSION=session;
    const agent=document.querySelector('input[name="agent"]'), code=document.querySelector('input[name="agentCode"]');
    if(agent){agent.value=session.id;agent.closest('label')?.classList.add('session-hidden')}
    if(code){code.value=session.code;code.closest('label')?.classList.add('session-hidden')}
    const locationField=document.querySelector('select[name="location"]');
    if(locationField&&window.ACCAD_SITE?.location){locationField.value=window.ACCAD_SITE.location;locationField.closest('label')?.classList.add('session-hidden')}
    gate.remove();main.hidden=false;resolveAuth(session);
  }
  const saved=sessionStorage.getItem(sessionKey);
  if(saved){try{applySession(JSON.parse(saved))}catch(_){sessionStorage.removeItem(sessionKey)}}
  gate.querySelector('#authForm').addEventListener('submit',async function(event){
    event.preventDefault(); const data=new FormData(event.currentTarget);
    const id=String(data.get('authId')||'').trim(), code=String(data.get('authCode')||'').trim(); authStatus.textContent='Connexion…';
    try{const result=await ACCAD_API.request('auth.login',{ID_AGENT:id,CODE:code,ID_SERVICE:window.ACCAD_SITE?.serviceId||''}); const session={id,code,agent:result.agent,services:result.services||[]}; sessionStorage.setItem(sessionKey,JSON.stringify(session)); applySession(session);}
    catch(error){authStatus.textContent=error.message||'Connexion refusée';authStatus.className='notice error'}
  });
  async function setupExpectedAmount(){
    const form=document.querySelector('#form'), amountInput=document.querySelector('input[name="amount"]');
    if(!form||!amountInput||!window.ACCAD_API)return;
    const amountLabel=amountInput.closest('label');
    const expected=document.createElement('small'); expected.className='muted expected-amount';
    expected.textContent='Montant attendu : chargement…'; amountLabel?.appendChild(expected);
    await window.ACCAD_AUTH_READY;
    try{
      const data=await ACCAD_API.request('sync',{},'GET');
      const declarations=data.declarations||[], tariffs=data.tarifs||[], payments=data.paiements||[];
      const tariffFor=row=>{
        const category=String(row.CATEGORIE||'').trim().toUpperCase(), designation=String(row.DESIGNATION||'').trim().toUpperCase();
        const active=tariffs.filter(t=>String(t.STATUT||'').toUpperCase()!=='INACTIF');
        const candidates=active.filter(t=>String(t.CATEGORIE||'').trim().toUpperCase()===category);
        const exact=candidates.find(t=>String(t.LIBELLE||'').trim().toUpperCase()===designation);
        const found=exact||candidates[0]||active.find(t=>String(t.CATEGORIE||'').trim().toUpperCase()==='DIVERSES');
        const value=Number(String(found?.MONTANT??'').replace(',','.'));
        return Number.isFinite(value)&&value>0?value:null;
      };
      const idField=form.querySelector('[name="id"]');
      const update=()=>{
        const row=declarations.find(item=>String(item['ID DECLARATION']||'')===String(idField?.value||''));
        const expectedAmount=row?tariffFor(row):null;
        const paid=row?payments.filter(p=>String(p['ID DECLARATION']||'')===String(row['ID DECLARATION']||'')&&String(p.STATUT||'').toUpperCase()==='CONFIRME').reduce((sum,p)=>sum+Number(p.MONTANT||0),0):0;
        expected.textContent=expectedAmount===null?'Montant attendu : tarif non défini':`Montant attendu : ${Math.round(expectedAmount)} USD · déjà payé : ${Math.round(paid)} USD`;
      };
      idField?.addEventListener('change',update); idField?.addEventListener('input',update); update();
    }catch(error){expected.textContent='Montant attendu : indisponible';}
  }
  setupExpectedAmount();
  function depotIdFromSync(data){
    if(String(data.agentDepotId||'').trim())return String(data.agentDepotId).trim();
    const params=data.parameters||[];
    const explicit=String((params.find(p=>String(p.CLE).toUpperCase()==='AGENT_DEPOT_ID')||{}).VALEUR||'').trim();
    if(explicit)return explicit;
    const depotServices=(data.services||[]).filter(s=>String(s.STATUT||'').toUpperCase()==='ACTIF'&&(String(s.TYPE_SERVICE||'').toUpperCase()==='DEPOT'||String(s.NOM_SERVICE||'').toUpperCase()==='DEPOT'));
    const depotIds=new Set(depotServices.map(s=>String(s.ID_SERVICE||'').trim()));
    const assignment=(data.affectations||[]).find(a=>String(a.STATUT||'').toUpperCase()==='ACTIF'&&depotIds.has(String(a.ID_SERVICE||'').trim()));
    return String(assignment?.ID_AGENT||'').trim();
  }
  async function setupDeposit(){
    const form=document.querySelector('#form');
    if(!form||/Dashboard|Reçu|Vérification/i.test(document.title)||document.querySelector('#deposit-form'))return;
    const section=document.createElement('section');section.className='panel';section.id='deposit-panel';
    section.innerHTML='<h2>Dépôt de caisse</h2><p class="muted">Déclarez le montant remis à l’agent dépôt. Le système enregistre l’émetteur, le receveur, le site et la date.</p><div id="deposit-receiver" class="notice">Chargement de l’agent dépôt…</div><form id="deposit-form"><label class="field">Montant remis<input name="depositAmount" type="number" min="1" step="1" required></label><button>Enregistrer le dépôt</button><div id="deposit-status"></div></form>';
    document.querySelector('main').appendChild(section);
    await window.ACCAD_AUTH_READY;
    try{const data=await ACCAD_API.request('sync',{},'GET'), id=depotIdFromSync(data), receiver=(data.agents||[]).find(a=>String(a.ID_AGENT).toUpperCase()===String(id||'').toUpperCase()), balance=(data.agentBalances||[]).find(b=>String(b.ID_AGENT||'').toUpperCase()===String(window.ACCAD_SESSION.id||'').toUpperCase()); $('#deposit-receiver').textContent=receiver?`Agent dépôt : ${receiver.ID_AGENT} · ${receiver.NOM||'Nom non renseigné'} · ${receiver.TELEPHONE||'Numéro non renseigné'}${balance?' · Solde à déposer : '+Math.round(Number(balance.SOLDE_A_DEPOSER||0))+' USD':''}`:'Agent dépôt non configuré';
      section.querySelector('#deposit-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;button.textContent='Dépôt en cours…';try{const amount=e.target.depositAmount.value;const d=await ACCAD_API.request('deposit.create',{deposit:{ID_AGENT:window.ACCAD_SESSION.id,CODE:window.ACCAD_SESSION.code,ID_SERVICE:window.ACCAD_SITE?.serviceId||'',SITE:window.ACCAD_SITE?.serviceId||'',MONTANT:amount}});section.querySelector('#deposit-status').className='notice';section.querySelector('#deposit-status').textContent=`Dépôt ${d.deposit.ID_REVERSEMENT} enregistré pour ${d.receiver.NOM}.`;e.target.reset();button.textContent='Dépôt enregistré';}catch(error){section.querySelector('#deposit-status').className='notice error';section.querySelector('#deposit-status').textContent=error.message;button.disabled=false;button.textContent='Enregistrer le dépôt';}});
    }catch(error){$('#deposit-receiver').className='notice error';$('#deposit-receiver').textContent=error.message;}
  }
  async function setupDepositConfirmation(){
    if(!document.querySelector('#deposit-panel')||!window.ACCAD_API)return;
    await window.ACCAD_AUTH_READY;
    try{
      const data=await ACCAD_API.request('sync',{},'GET'), receiverId=String(depotIdFromSync(data)||'').toUpperCase();
      if(!receiverId||String(window.ACCAD_SESSION?.id||'').toUpperCase()!==receiverId)return;
      const pending=(data.reversements||[]).filter(r=>String(r.ID_AGENT_RECEPTEUR||'').toUpperCase()===receiverId&&String(r.STATUT||'').toUpperCase()==='EN_ATTENTE');
      const panel=document.querySelector('#deposit-panel');
      panel.insertAdjacentHTML('beforeend','<hr><h3>Confirmer les dépôts reçus</h3><label class="field">Dépôt en attente<select id="pending-deposit"><option value="">Choisir un dépôt</option></select></label><button type="button" id="confirm-deposit">Confirmer la réception</button><div id="confirm-deposit-status"></div>');
      const select=document.querySelector('#pending-deposit'); select.innerHTML='<option value="">Choisir un dépôt</option>'+pending.map(r=>`<option value="${escapeHtml(r.ID_REVERSEMENT)}">${escapeHtml(r.ID_REVERSEMENT)} · ${escapeHtml(r.ID_AGENT_EMETTEUR)} · ${escapeHtml(r.MONTANT)} USD</option>`).join('');
      document.querySelector('#confirm-deposit').onclick=async()=>{const button=document.querySelector('#confirm-deposit'), statusBox=document.querySelector('#confirm-deposit-status');if(!select.value){statusBox.className='notice error';statusBox.textContent='Sélectionne un dépôt.';return;}button.disabled=true;button.textContent='Confirmation…';try{await ACCAD_API.request('deposit.confirm',{deposit:{ID_REVERSEMENT:select.value,ID_AGENT:window.ACCAD_SESSION.id,CODE:window.ACCAD_SESSION.code}});statusBox.className='notice';statusBox.textContent='Dépôt confirmé.';select.remove(select.selectedIndex);button.textContent='Dépôt confirmé';}catch(error){statusBox.className='notice error';statusBox.textContent=error.message;button.disabled=false;button.textContent='Confirmer la réception';}};
    }catch(error){}
  }
  setupDeposit();
  setupDepositConfirmation();
})();
