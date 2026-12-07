import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import { DEFAULT_CURRENCY } from '../shared/invoice-defaults.js';
import { aiStatus, detectDraftCurrency, generateDraft } from './ai.mjs';
import {
  addNote, claimGuest, createGuest, createInvoice, createUser, endSession, findSessionUser, findUser, listInvoices, listNotes, readInvoice,
  readProfile, removeInvoice, removeNote, saveInvoice, saveProfile, startSession, UNIQUE_VIOLATION,
} from './db.mjs';

const SESSION_COOKIE = 'billnote_session';
const SESSION_LENGTH = 30 * 24 * 60 * 60 * 1000;
const GUEST_SESSION_LENGTH = 365 * 24 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 400 * 1024;
const scryptAsync = promisify(scrypt);
const FAKE_PASSWORD_HASH = `${randomBytes(16).toString('hex')}:${randomBytes(64).toString('hex')}`;
const currencyCodes = new Set(Intl.supportedValuesOf('currency'));
const invoiceStatuses = new Set(['draft', 'sent', 'paid']);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function invalid(message) { throw new HttpError(400, message); }

function fieldsObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('The submitted data is not valid.');
  return value;
}

function text(value, label, maximum, { required = false } = {}) {
  if (value == null && !required) return '';
  if (typeof value !== 'string') invalid(`Enter ${label} as text.`);
  const clean = value.trim();
  if (required && !clean) invalid(`Enter ${label}.`);
  if (clean.length > maximum) invalid(`The ${label} must be ${maximum} characters or fewer.`);
  return clean;
}

function emailAddress(value, label, required = false) {
  const email = text(value, label, 254, { required });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid(`Enter a valid ${label}.`);
  return email.toLowerCase();
}

function date(value, label, required = true) {
  const result = text(value, label, 10, { required });
  if (!result) return '';
  const parsed = new Date(`${result}T00:00:00Z`);
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== result) invalid(`Enter a valid ${label}.`);
  return result;
}

function decimal(value, digits, label, maximum) {
  const input = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  const match = /^(\d*)(?:\.(\d*))?$/.exec(input);
  if (!match || input.length > 24 || (!match[1] && !match[2])) invalid(`Enter a valid ${label}.`);
  const fraction = (match[2] || '').replace(/0+$/, '');
  if (fraction.length > digits) invalid(`The ${label} supports up to ${digits} decimal places.`);
  const scaled = BigInt((match[1] || '0') + fraction.padEnd(digits, '0'));
  if (scaled > BigInt(maximum) * 10n ** BigInt(digits)) invalid(`The ${label} exceeds the supported limit.`);
  return scaled;
}

const roundedDivide = (amount, divisor) => (amount + divisor / 2n) / divisor;

export function invoiceFields(body) {
  const input = fieldsObject(body);
  const customerName = text(input.customerName, 'client name', 200, { required: true });
  const customerEmail = emailAddress(input.customerEmail, 'client email');
  const customerAddress = text(input.customerAddress, 'client address', 2000);
  const issueDate = date(input.issueDate, 'issue date');
  const dueDate = date(input.dueDate, 'due date', false);
  if (dueDate && dueDate < issueDate) invalid('The due date must be on or after the issue date.');
  const currency = input.currency ?? DEFAULT_CURRENCY;
  if (!currencyCodes.has(currency)) invalid('Choose a supported currency.');
  const status = input.status ?? 'draft';
  if (!invoiceStatuses.has(status)) invalid('Choose a valid invoice status.');
  const minorDigits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  const money = (minorUnits) => Number(minorUnits) / 10 ** minorDigits;
  const taxRate = decimal(input.taxRate ?? 0, 2, 'tax rate', 100);
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 100) invalid('Add between 1 and 100 line items.');
  let subtotal = 0n;
  const items = input.items.map((item, index) => {
    const line = fieldsObject(item);
    const description = text(line.description, `description for item ${index + 1}`, 500, { required: true });
    const quantity = decimal(line.quantity, 3, `quantity for item ${index + 1}`, 1_000_000);
    if (quantity === 0n) invalid(`Quantity for item ${index + 1} must be greater than zero.`);
    const unitPrice = decimal(line.unitPrice, minorDigits, `unit price for item ${index + 1}`, 1_000_000_000);
    subtotal += roundedDivide(quantity * unitPrice, 1000n);
    return { description, quantity: Number(quantity) / 1000, unitPrice: money(unitPrice) };
  });
  const tax = roundedDivide(subtotal * taxRate, 10000n);
  if (subtotal + tax > 100_000_000_000_000n) invalid('The invoice total exceeds the supported limit.');
  return {
    customerName, customerEmail, customerAddress, issueDate, dueDate, currency, status, items,
    taxRate: Number(taxRate) / 100,
    notes: text(input.notes, 'notes', 4000),
    subtotal: money(subtotal), tax: money(tax), total: money(subtotal + tax),
  };
}

function imageData(value, label) {
  if (value === '' || value == null) return '';
  const prefix = typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,/.exec(value);
  if (!prefix) invalid(`The ${label} must be a PNG, JPEG, or WebP image.`);
  const encoded = value.slice(prefix[0].length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) invalid(`The ${label} file is invalid.`);
  if (encoded.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) invalid(`The ${label} must be 400 KB or smaller.`);
  return value;
}

function profileFields(body) {
  const input = fieldsObject(body);
  return {
    businessName: text(input.businessName, 'business name', 200, { required: true }),
    email: emailAddress(input.email, 'business email'),
    address: text(input.address, 'business address', 2000),
    taxId: text(input.taxId, 'tax ID', 70),
    paymentDetails: text(input.paymentDetails, 'payment details', 1000),
    logo: imageData(input.logo, 'logo'),
    stamp: imageData(input.stamp, 'stamp'),
    signature: imageData(input.signature, 'signature'),
  };
}

async function passwordKey(password, salt) {
  return scryptAsync(password, Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

function getToken(request) {
  return new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(request.get('cookie') || '')?.[1];
}

function cookieOptions(request) {
  return { httpOnly: true, sameSite: 'lax', secure: request.secure || process.env.COOKIE_SECURE === '1', path: '/' };
}

async function signIn(request, response, user, status = 200) {
  await endSession(getToken(request));
  const length = user.guest ? GUEST_SESSION_LENGTH : SESSION_LENGTH;
  const token = await startSession(user.id, length);
  response.cookie(SESSION_COOKIE, token, { ...cookieOptions(request), maxAge: length });
  response.status(status).json(await workspace(user));
}

async function workspace(user) {
  const [profile, invoices, notes] = await Promise.all([readProfile(user), listInvoices(user.id), listNotes(user.id)]);
  return { user, profile, invoices, notes, ai: aiStatus() };
}

// Best-effort per-instance limiter. On serverless each instance keeps its own count.
function limitRequests(allowed, windowMs, key) {
  const attempts = new Map();
  return (request, response, next) => {
    const now = Date.now();
    if (attempts.size > 5000) for (const [id, entry] of attempts) if (entry.expires <= now) attempts.delete(id);
    const id = key(request);
    const previous = attempts.get(id);
    const attempt = previous?.expires > now ? previous : { count: 0, expires: now + windowMs };
    if (attempt.count >= allowed) {
      response.set('Retry-After', String(Math.ceil((attempt.expires - now) / 1000)));
      throw new HttpError(429, 'Too many requests. Wait a moment and try again.');
    }
    attempt.count++;
    attempts.set(id, attempt);
    next();
  };
}

async function requireUser(request, _response, next) {
  const user = await findSessionUser(getToken(request));
  if (!user) throw new HttpError(401, 'Your session has ended. Sign in again.');
  request.user = user;
  next();
}

function confirmedInvoice(invoice) {
  if (!invoice) throw new HttpError(404, 'This invoice no longer exists. It may have been deleted.');
  return invoice;
}

const api = express.Router();
const parsePost = express.json({ limit: '256kb' });
const parseProfile = express.json({ limit: '1600kb' });
const authLimit = limitRequests(20, 10 * 60 * 1000, (request) => request.ip);
const aiLimit = limitRequests(20, 60 * 1000, (request) => request.user.id);

api.use((request, response, next) => {
  response.set('Cache-Control', 'no-store');
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
    const origin = request.get('origin');
    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (request.get('sec-fetch-site') === 'cross-site' || (origin && origin !== requestOrigin)) {
      throw new HttpError(403, 'This request came from another website, so Billnote blocked it.');
    }
  }
  next();
});

api.get('/session', async (request, response) => {
  const user = await findSessionUser(getToken(request));
  response.json(user ? await workspace(user) : { user: null });
});

api.post('/auth/register', authLimit, parsePost, async (request, response) => {
  const input = fieldsObject(request.body);
  const name = text(input.name, 'your name', 150, { required: true });
  const email = emailAddress(input.email, 'email', true);
  if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) {
    invalid('The password must be 8 to 128 characters long.');
  }
  const salt = randomBytes(16).toString('hex');
  const hash = (await passwordKey(input.password, salt)).toString('hex');
  const current = await findSessionUser(getToken(request));
  let user;
  try {
    // A guest who registers keeps everything made so far.
    user = current?.guest ? await claimGuest(current.id, name, email, `${salt}:${hash}`) : undefined;
    user ??= await createUser(name, email, `${salt}:${hash}`);
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) throw new HttpError(409, 'An account with this email already exists. Sign in instead.');
    throw error;
  }
  await signIn(request, response, user, 201);
});

api.post('/auth/guest', authLimit, async (request, response) => {
  const current = await findSessionUser(getToken(request));
  if (current) return response.json(await workspace(current));
  await signIn(request, response, await createGuest(), 201);
});

api.post('/auth/login', authLimit, parsePost, async (request, response) => {
  const input = fieldsObject(request.body);
  const email = emailAddress(input.email, 'email', true);
  const password = input.password;
  if (typeof password !== 'string' || !password || password.length > 128) invalid('Enter your password.');
  const account = await findUser(email);
  const [salt, hash] = (account?.password_hash ?? FAKE_PASSWORD_HASH).split(':');
  const matches = timingSafeEqual(await passwordKey(password, salt), Buffer.from(hash, 'hex'));
  if (!account || !matches) throw new HttpError(401, 'The email or password is incorrect.');
  await signIn(request, response, { id: account.id, name: account.name, email: account.email, guest: false });
});

api.post('/auth/logout', async (request, response) => {
  await endSession(getToken(request));
  response.clearCookie(SESSION_COOKIE, cookieOptions(request)).json({ ok: true });
});

api.get('/invoices', requireUser, async (request, response) => {
  response.json({ invoices: await listInvoices(request.user.id) });
});

api.get('/invoices/:id', requireUser, async (request, response) => {
  response.json({ invoice: confirmedInvoice(await readInvoice(request.user.id, request.params.id)) });
});

api.post('/invoices', parsePost, requireUser, async (request, response) => {
  response.status(201).json({ invoice: await createInvoice(request.user.id, invoiceFields(request.body)) });
});

api.put('/invoices/:id', parsePost, requireUser, async (request, response) => {
  const invoice = await saveInvoice(request.user.id, request.params.id, invoiceFields(request.body));
  response.json({ invoice: confirmedInvoice(invoice) });
});

api.patch('/invoices/:id/status', parsePost, requireUser, async (request, response) => {
  const current = confirmedInvoice(await readInvoice(request.user.id, request.params.id));
  const { status } = fieldsObject(request.body);
  if (!invoiceStatuses.has(status)) invalid('Choose a valid invoice status.');
  const { id: _id, number: _number, createdAt: _created, updatedAt: _updated, ...fields } = current;
  response.json({ invoice: await saveInvoice(request.user.id, current.id, { ...fields, status }) });
});

api.delete('/invoices/:id', requireUser, async (request, response) => {
  if (!await removeInvoice(request.user.id, request.params.id)) throw new HttpError(404, 'This invoice no longer exists. It may have been deleted.');
  response.json({ ok: true });
});

api.get('/profile', requireUser, async (request, response) => {
  response.json({ profile: await readProfile(request.user) });
});

api.put('/profile', parseProfile, requireUser, async (request, response) => {
  response.json({ profile: await saveProfile(request.user.id, profileFields(request.body)) });
});

api.post('/notes', parsePost, requireUser, async (request, response) => {
  const body = text(fieldsObject(request.body).body, 'note', 5000, { required: true });
  response.status(201).json({ note: await addNote(request.user.id, body) });
});

api.delete('/notes/:id', requireUser, async (request, response) => {
  if (!await removeNote(request.user.id, request.params.id)) throw new HttpError(404, 'This note no longer exists. It may have been deleted.');
  response.json({ ok: true });
});

function localDateKey(offsetMinutes) {
  const now = new Date(Date.now() - (Number.isFinite(offsetMinutes) ? offsetMinutes : 0) * 60000);
  return now.toISOString().slice(0, 10);
}

// Turns a free-text description into an invoice. A complete result is saved as a draft right away;
// an unclear one comes back for review.
api.post('/ai/automatic', requireUser, aiLimit, parsePost, async (request, response) => {
  const key = request.get('x-invoice-request') ?? '';
  if (!/^[a-f0-9]{32}$/u.test(key)) invalid('This invoice request is missing its reference. Try again.');
  const id = 'ai-' + createHash('sha256').update(`${request.user.id}:${key}`).digest('hex').slice(0, 32);
  const existing = await readInvoice(request.user.id, id);
  if (existing) return response.json({ invoice: existing });

  const input = fieldsObject(request.body);
  const prompt = text(input.prompt, 'work details', 5000, { required: true });
  const { draft, source, warnings } = await generateDraft(prompt, { oidcToken: request.get('x-vercel-oidc-token') });
  const review = warnings.filter((warning) => !warning.startsWith('Review the client name') && !warning.startsWith('The AI model was unavailable')
    && !warning.startsWith('The due date was calculated from today'));
  const declared = /(?:^|\n)\s*(?:currency|สกุลเงิน)\s*[:=]?\s*([a-z]{3})\b/iu.exec(prompt)?.[1]?.toUpperCase();
  if (currencyCodes.has(declared) && declared !== draft.currency && detectDraftCurrency(prompt)) review.push('Check the invoice currency.');
  let fields;
  if (!review.length) {
    try { fields = invoiceFields({ ...draft, issueDate: draft.issueDate || localDateKey(Number(input.timezoneOffset)), status: 'draft' }); }
    catch (error) {
      if (!(error instanceof HttpError)) throw error;
      review.push(error.message);
    }
  }
  if (review.length) return response.json({ draft, source, warnings: [...new Set(review)] });
  const invoice = await createInvoice(request.user.id, fields, id);
  return response.status(201).json({ invoice, source });
});

api.use((_request, response) => response.status(404).json({ error: 'The requested endpoint was not found.' }));
api.use(handleErrors);

export const app = express();
app.disable('x-powered-by');
if (process.env.VERCEL || process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use((_request, response, next) => {
  response.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use('/api', api);

export function handleErrors(error, _request, response, next) {
  if (response.headersSent) return next(error);
  if (error.type === 'entity.too.large') return response.status(413).json({ error: 'This is too large to save. Use smaller images for the logo, stamp and signature.' });
  if (error.status === 400 && !(error instanceof HttpError)) return response.status(400).json({ error: 'Billnote could not read what was sent. Reload the page and try again.' });
  if (error instanceof HttpError) return response.status(error.status).json({ error: error.message });
  console.error('Server error', error);
  return response.status(500).json({ error: 'Something went wrong on our side. Wait a moment and try again.' });
}
