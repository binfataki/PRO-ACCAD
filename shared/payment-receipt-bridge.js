(function () {
  if (!window.ACCAD_API || !window.AccadReceipt) return;
  const original = window.ACCAD_API.request;
  window.ACCAD_API.request = async function (action, payload, method) {
    const data = await original.apply(this, arguments);
    if (action === 'payment.create' && data.receiptData) {
      setTimeout(function () {
        const zone = document.querySelector('#receipt');
        if (!zone) return;
        const receipt = data.receiptData;
        zone.innerHTML = AccadReceipt.render(receipt, {
          logoUrl: '../assets/receipt-logo-58mm-compact.png',
          cssUrls: ['../shared/receipt.css', '../shared/receipt-thermal.css']
        }) + '<div class="actions receipt-actions"><button type="button" id="print-receipt">Imprimer</button></div>';
        const button = document.querySelector('#print-receipt');
        if (button) button.onclick = function () { AccadReceipt.print(receipt, { logoUrl: '../assets/receipt-logo-58mm-compact.png', cssUrls: ['../shared/receipt.css', '../shared/receipt-thermal.css'] }); };
      }, 0);
    }
    return data;
  };
})();
