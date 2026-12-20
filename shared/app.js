(function(){
  const $=s=>document.querySelector(s); const cfg=window.ACCAD_TRACE_PRO;
  const logo='<img src="../assets/logo.png" alt="ACCAD">';
  document.querySelectorAll('[data-brand]').forEach(e=>e.innerHTML=logo+'<span>ACCAD TRACE PRO<small>'+cfg.bureau+'</small></span>');
  const status=$('[data-status]');
  window.setStatus=(message, error=false)=>{if(status){status.textContent=message;status.className=error?'notice error':'notice';}};
  window.escapeHtml=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  if(!document.title.includes('Dashboard') && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
