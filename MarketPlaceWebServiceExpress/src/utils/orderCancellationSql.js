// ERP cancellation is recorded both on the original document and as a referenced
// cancellation header (INV 44 -> 45, AR receipt 239 -> 240).
// Arguments are internal SQL aliases only, never request values.
function cancelledInvoiceSql(alias) {
  return `(COALESCE(${alias}.last_status,0)=1 OR EXISTS (
    SELECT 1 FROM ic_trans cancelled_invoice
    WHERE cancelled_invoice.trans_flag=45 AND cancelled_invoice.doc_ref=${alias}.doc_no
      AND COALESCE(cancelled_invoice.last_status,0)=0))`;
}

function activeReceiptSql(alias) {
  return `COALESCE(${alias}.last_status,0)=0
    AND NOT EXISTS (SELECT 1 FROM ap_ar_trans receipt_header
      WHERE receipt_header.trans_flag=239 AND receipt_header.doc_no=${alias}.doc_no
        AND COALESCE(receipt_header.last_status,0)=1)
    AND NOT EXISTS (SELECT 1 FROM ap_ar_trans cancelled_receipt
      WHERE cancelled_receipt.trans_flag=240 AND cancelled_receipt.doc_ref=${alias}.doc_no
        AND COALESCE(cancelled_receipt.last_status,0)=0)`;
}
module.exports = { cancelledInvoiceSql, activeReceiptSql };
