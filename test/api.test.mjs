// API tests against an in-memory database. Run: npm test
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

process.env.DB_PATH = ':memory:';
delete process.env.DATABASE_URL;
delete process.env.OLLAMA_MODEL;
delete process.env.OPENAI_API_KEY;
delete process.env.AI_GATEWAY_API_KEY;
const { app } = await import('../server/app.mjs');

let server;
let base;
let cookie = '';

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return { status: response.status, data: await response.json() };
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

test('signed-out session is empty and protected routes refuse', async () => {
  assert.deepEqual((await call('/session')).data, { user: null });
  assert.equal((await call('/invoices')).status, 401);
});

test('guest can work without an account, then save it and keep everything', async () => {
  const guest = await call('/auth/guest', { method: 'POST' });
  assert.equal(guest.status, 201);
  assert.equal(guest.data.user.guest, true);
  assert.equal(guest.data.user.email, null);
  assert.equal((await call('/auth/guest', { method: 'POST' })).data.user.id, guest.data.user.id, 'a second call reuses the guest');
  const created = await call('/invoices', { method: 'POST', body: {
    customerName: 'Guest Client', issueDate: '2026-12-01', dueDate: '2026-12-15', currency: 'THB', taxRate: 0,
    items: [{ description: 'Logo', quantity: 1, unitPrice: 1000 }],
  } });
  assert.equal(created.status, 201);
  await call('/notes', { method: 'POST', body: { body: 'Guest note' } });
  const saved = await call('/auth/register', { method: 'POST', body: { name: 'Guest Saved', email: 'guest@example.com', password: 'password123' } });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.user.id, guest.data.user.id, 'the same account is kept');
  assert.equal(saved.data.user.guest, false);
  assert.equal(saved.data.invoices.length, 1);
  assert.equal(saved.data.notes.length, 1);
  await call('/auth/logout', { method: 'POST' });
  const back = await call('/auth/login', { method: 'POST', body: { email: 'guest@example.com', password: 'password123' } });
  assert.equal(back.data.invoices[0].customerName, 'Guest Client');
  await call('/auth/logout', { method: 'POST' });
  const fresh = await call('/auth/guest', { method: 'POST' });
  assert.notEqual(fresh.data.user.id, guest.data.user.id);
  assert.equal(fresh.data.invoices.length, 0, 'a new guest sees nothing from other accounts');
  await call('/auth/logout', { method: 'POST' });
});

test('register, sign out, sign in', async () => {
  const registered = await call('/auth/register', { method: 'POST', body: { name: 'Mali', email: 'Mali@Example.com', password: 'password123' } });
  assert.equal(registered.status, 201);
  assert.equal(registered.data.user.email, 'mali@example.com');
  assert.equal(registered.data.profile.businessName, 'Mali');
  const duplicate = await call('/auth/register', { method: 'POST', body: { name: 'X', email: 'mali@example.com', password: 'password123' } });
  assert.equal(duplicate.status, 409);
  await call('/auth/logout', { method: 'POST' });
  assert.equal((await call('/invoices')).status, 401);
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: 'mali@example.com', password: 'nope-nope' } })).status, 401);
  const signedIn = await call('/auth/login', { method: 'POST', body: { email: 'mali@example.com', password: 'password123' } });
  assert.equal(signedIn.status, 200);
});

test('manual invoice: create, total, edit, status, delete', async () => {
  const created = await call('/invoices', { method: 'POST', body: {
    customerName: 'Indigo Studio', issueDate: '2026-12-01', dueDate: '2026-12-15', currency: 'THB', taxRate: 7,
    items: [{ description: 'Poster design', quantity: 2, unitPrice: 350 }, { description: 'Cover art', quantity: 1, unitPrice: 150 }],
  } });
  assert.equal(created.status, 201);
  const invoice = created.data.invoice;
  assert.equal(invoice.number, 'INV-2026-0001');
  assert.equal(invoice.subtotal, 850);
  assert.equal(invoice.total, 909.5);
  const paid = await call(`/invoices/${invoice.id}/status`, { method: 'PATCH', body: { status: 'paid' } });
  assert.equal(paid.data.invoice.status, 'paid');
  assert.equal(paid.data.invoice.total, 909.5);
  const bad = await call('/invoices', { method: 'POST', body: { customerName: '', issueDate: '2026-12-01', items: [] } });
  assert.equal(bad.status, 400);
  assert.equal((await call(`/invoices/${invoice.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call(`/invoices/${invoice.id}`)).status, 404);
});

test('AI draft from English text saves an invoice', async () => {
  const result = await call('/ai/automatic', {
    method: 'POST', headers: { 'x-invoice-request': 'a'.repeat(32) },
    body: { prompt: 'Client: Indigo Studio\nItem: Poster design, 2 units at EUR 350 each\nItem: Cover art, EUR 150\nTax: 7%' },
  });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.invoice.customerName, 'Indigo Studio');
  assert.equal(result.data.invoice.total, 909.5);
  const repeat = await call('/ai/automatic', { method: 'POST', headers: { 'x-invoice-request': 'a'.repeat(32) }, body: { prompt: 'anything' } });
  assert.equal(repeat.data.invoice.id, result.data.invoice.id, 'same request key returns the same invoice');
});

test('AI draft from Thai text', async () => {
  const result = await call('/ai/automatic', {
    method: 'POST', headers: { 'x-invoice-request': 'b'.repeat(32) },
    body: { prompt: 'ลูกค้า: บริษัท เอบีซี จำกัด\nงาน: ออกแบบโลโก้ ราคา 5,000 บาท' },
  });
  const invoice = result.data.invoice ?? result.data.draft;
  assert.equal(invoice.currency, 'THB');
  assert.equal(invoice.customerName, 'บริษัท เอบีซี จำกัด');
  assert.equal(invoice.items[0].unitPrice, 5000);
});

test('profile with images round-trips; oversize rejected', async () => {
  const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const saved = await call('/profile', { method: 'PUT', body: { businessName: 'Mali Design', logo: pixel, stamp: pixel, signature: pixel, paymentDetails: 'PromptPay 0812345678' } });
  assert.equal(saved.status, 200);
  assert.equal((await call('/session')).data.profile.logo, pixel);
  const huge = await call('/profile', { method: 'PUT', body: { businessName: 'X', logo: `data:image/png;base64,${'A'.repeat(600_000)}` } });
  assert.equal(huge.status, 400);
});

test('notes: add, list, delete', async () => {
  const added = await call('/notes', { method: 'POST', body: { body: 'Logo for Baan Rim Nam, 8,000 THB' } });
  assert.equal(added.status, 201);
  assert.equal((await call('/session')).data.notes[0].body, 'Logo for Baan Rim Nam, 8,000 THB');
  assert.equal((await call(`/notes/${added.data.note.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call('/session')).data.notes.length, 0);
});

test('cross-site writes are blocked', async () => {
  const result = await call('/invoices', { method: 'POST', headers: { origin: 'https://evil.example' }, body: {} });
  assert.equal(result.status, 403);
});
