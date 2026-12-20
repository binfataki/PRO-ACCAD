(function(){
  const $=s=>document.querySelector(s); const cfg=window.ACCAD_TRACE_PRO;
  const logo='<img src="../assets/logo.png" alt="ACCAD">';
  document.querySelectorAll('[data-brand]').forEach(e=>e.innerHTML=logo+'<span>ACCAD TRACE PRO<small>'+cfg.bureau+'</small></span>');
  const status=$('[data-status]');
  window.setStatus=(message,error=false)=>{if(status){status.textContent=message;status.className=error?'notice error':'notice';}};
  window.escapeHtml=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  if(!document.title.includes('Dashboard') && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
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
        expected.textContent=expectedAmount===null?'Montant attendu : tarif non défini':`Montant attendu : ${expectedAmount.toFixed(2)} USD · déjà payé : ${paid.toFixed(2)} USD`;
      };
      idField?.addEventListener('change',update); idField?.addEventListener('input',update); update();
    }catch(error){expected.textContent='Montant attendu : indisponible';}
  }
  setupExpectedAmount();
})();
