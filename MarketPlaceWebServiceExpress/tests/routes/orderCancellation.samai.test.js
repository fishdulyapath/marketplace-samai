// Opt-in, read-only regression against the reported Samai documents. No HTTP writes.
const enabled = process.env.ORDER_CANCELLATION_SAMAI_TEST === '1';
(enabled ? describe : describe.skip)('Samai cancelled sale history', () => {
  let db, app, request, token;
  beforeAll(() => {
    process.env.DB_NAME = 'samai';
    process.env.PGOPTIONS = '-c default_transaction_read_only=on';
    process.env.AUTH_TOKEN_SECRET = 'read-only-cancellation-regression';
    db = require('../../src/db');
    const express = require('express');
    app = express(); app.use(require('../../src/routes/order'));
    request = require('supertest');
    token = require('../../src/auth/token').signToken({ sub: 'ก-01', typ: 'customer' });
  });
  afterAll(async () => { await db.pool.end(); await db.poolImages.end(); });
  test('ERP cancellation flags and headers exclude receipts without modifying any records', async () => {
    const { activeReceiptSql, cancelledInvoiceSql } = require('../../src/utils/orderCancellationSql');
    const result = await db.query(`WITH
      ap_ar_trans(doc_no,trans_flag,doc_ref,last_status) AS (VALUES
        ('RC-header',239,'',1), ('RC-cancel',240,'RC-ref',0)),
      ic_trans(doc_no,trans_flag,doc_ref,last_status) AS (VALUES ('INV-cancel',45,'INV-ref',0)),
      p(doc_no,last_status) AS (VALUES ('RC-live',0),('RC-detail',1),('RC-header',0),('RC-ref',0)),
      i(doc_no,last_status) AS (VALUES ('INV-live',0),('INV-status',1),('INV-ref',0))
      SELECT 'receipt' AS kind,p.doc_no,(${activeReceiptSql('p')}) AS result FROM p
      UNION ALL SELECT 'invoice',i.doc_no,${cancelledInvoiceSql('i')} FROM i`);
    expect(Object.fromEntries(result.rows.map(row => [row.doc_no, row.result]))).toEqual({
      'RC-live': true, 'RC-detail': false, 'RC-header': false, 'RC-ref': false,
      'INV-live': false, 'INV-status': true, 'INV-ref': true,
    });
  });
  test('cancelled INV and receipt must not count as completed', async () => {
    const response = await request(app).get('/getOrderHistory?view=mpr&search=MPR261126000001')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    const order = response.body.data.find(row => row.doc_no === 'MPR261126000001');
    expect(order).toBeDefined();
    expect(order.status).toBe('cancel');
    expect(response.body.status_counts.success || 0).toBe(0);
    const invoice = order.document_flow[0].so_documents[0].invoices[0];
    expect(invoice).toMatchObject({ inv_doc_no: 'INV1261126001', status: 'cancel', paid_amount: 0, balance: 0 });
    expect(order.payment_documents).toEqual([]);
    const detail = await request(app).get('/getOrderHeader?view=mpr&doc_no=MPR261126000001')
      .set('Authorization', `Bearer ${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.status).toBe('cancel');
  });
});
