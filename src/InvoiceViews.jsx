import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Check, ImagePlus, LoaderCircle, LogOut, PenLine, Plus, Printer, Sparkles, Trash2 } from 'lucide-react';
import { dateKey, invoiceStatus, statusLabels } from './invoice-data.js';
import { DEFAULT_CURRENCY } from '../shared/invoice-defaults.js';
import { StatusTag } from './Dashboard.jsx';

const currencies = [
  ['THB', 'Thai baht'], ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'],
  ['JPY', 'Japanese yen'], ['SGD', 'Singapore dollar'], ['AUD', 'Australian dollar'],
];
const samplePrompt = 'Client: Baan Rim Nam Café\nLogo design 8,000 บาท\nMenu design: 2 pages at 1,500 บาท each\nVAT 7%\nDue in 14 days\nNotes: Thank you for your business.';
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatDate = (value) => value ? dateFormatter.format(new Date(`${value}T00:00:00Z`)) : '—';
const moneyFormatter = (currency) => new Intl.NumberFormat('en-GB', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });

function addDays(days, from) {
  const date = from ? new Date(`${from}T12:00:00`) : new Date();
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

const row = (key, item = {}) => ({ key, description: item.description ?? '', quantity: item.quantity ?? 1, unitPrice: item.unitPrice ?? '' });

function scaled(value, scale) {
  const result = Math.round(Number(value) * scale);
  return Number.isSafeInteger(result) && result > 0 ? BigInt(result) : 0n;
}
const lineMinor = (item, scale) => (scaled(item.quantity, 1000) * scaled(item.unitPrice, scale) + 500n) / 1000n;

function Back({ onClick, children = 'Back' }) {
  return <button type="button" className="back" onClick={onClick}><ArrowLeft size={17} aria-hidden="true" />{children}</button>;
}

function Totals({ subtotal, tax, total, taxRate, format }) {
  return <dl className="totals">
    <div><dt>Subtotal</dt><dd>{format(subtotal)}</dd></div>
    <div><dt>Tax {Number(taxRate || 0)}%</dt><dd>{format(tax)}</dd></div>
    <div className="grand"><dt>Total due</dt><dd>{format(total)}</dd></div>
  </dl>;
}

export function InvoiceEditor({ invoice, initial, onSave, onCancel }) {
  const source = invoice ?? initial ?? {};
  const [values, setValues] = useState(() => {
    const issueDate = source.issueDate || dateKey();
    return {
      customerName: source.customerName ?? '', customerEmail: source.customerEmail ?? '', customerAddress: source.customerAddress ?? '',
      issueDate, dueDate: invoice ? source.dueDate || '' : source.dueDate || addDays(14, issueDate),
      currency: source.currency || DEFAULT_CURRENCY, status: source.status || 'draft', taxRate: source.taxRate ?? 0, notes: source.notes ?? '',
      items: source.items?.length ? source.items.map((item, index) => row(index, item)) : [row(0)],
    };
  });
  const nextKey = useRef(values.items.length);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const format = moneyFormatter(values.currency);
  const scale = 10 ** format.resolvedOptions().maximumFractionDigits;
  const toMoney = (minor) => Number(minor) / scale;
  const subtotal = values.items.reduce((sum, item) => sum + lineMinor(item, scale), 0n);
  const tax = (subtotal * scaled(values.taxRate, 100) + 5000n) / 10000n;
  const id = useId();

  const set = (field, value) => setValues((current) => ({ ...current, [field]: value }));
  const setItem = (key, field, value) => setValues((current) => ({ ...current, items: current.items.map((item) => item.key === key ? { ...item, [field]: value } : item) }));

  async function submit(event) {
    event.preventDefault();
    setError(''); setSaving(true);
    try {
      await onSave({ ...values, taxRate: Number(values.taxRate || 0),
        items: values.items.map(({ description, quantity, unitPrice }) => ({ description, quantity: Number(quantity), unitPrice: Number(unitPrice) })) });
    } catch (failure) { setError(failure.message || 'Could not save the invoice.'); setSaving(false); }
  }

  return <>
    <header className="page-head"><div>
      <Back onClick={onCancel}>{invoice ? 'Back to invoice' : 'Cancel'}</Back>
      <h1 tabIndex={-1}>{invoice ? `Edit ${invoice.number}` : initial ? 'Check the draft' : 'New invoice'}</h1>
      {initial && !invoice && <p>AI filled this in. Fix anything that is missing, then save.</p>}
    </div></header>

    <form className="editor" onSubmit={submit}>
      <div className="editor-main">
        <section className="sheet">
          <h2 className="block-title">Bill to</h2>
          <div className="grid-2">
            <div className="field"><label htmlFor={`${id}-name`}>Client name</label>
              <input id={`${id}-name`} required maxLength={200} value={values.customerName} onChange={(event) => set('customerName', event.target.value)} placeholder="Person or company" /></div>
            <div className="field"><label htmlFor={`${id}-email`}>Client email <span style={{ fontWeight: 400, color: 'var(--muted)' }}>optional</span></label>
              <input id={`${id}-email`} type="email" maxLength={254} value={values.customerEmail} onChange={(event) => set('customerEmail', event.target.value)} /></div>
            <div className="field span-2"><label htmlFor={`${id}-address`}>Client address <span style={{ fontWeight: 400, color: 'var(--muted)' }}>optional</span></label>
              <textarea id={`${id}-address`} rows={2} maxLength={2000} value={values.customerAddress} onChange={(event) => set('customerAddress', event.target.value)} /></div>
            <div className="field"><label htmlFor={`${id}-issue`}>Issue date</label>
              <input id={`${id}-issue`} type="date" required value={values.issueDate} onChange={(event) => set('issueDate', event.target.value)} /></div>
            <div className="field"><label htmlFor={`${id}-due`}>Due date</label>
              <input id={`${id}-due`} type="date" min={values.issueDate} value={values.dueDate} onChange={(event) => set('dueDate', event.target.value)} /></div>
          </div>
        </section>

        <section className="sheet">
          <h2 className="block-title">Work and prices</h2>
          <div className="lines-head" aria-hidden="true"><span>Description</span><span>Qty</span><span>Unit price</span><span>Amount</span><span /></div>
          {values.items.map((item, index) => <div className="line" key={item.key}>
            <label className="line-desc"><span className="line-label">Description</span>
              <input aria-label={`Item ${index + 1} description`} required maxLength={500} value={item.description} placeholder="What you did" onChange={(event) => setItem(item.key, 'description', event.target.value)} /></label>
            <label className="line-qty"><span className="line-label">Qty</span>
              <input aria-label={`Item ${index + 1} quantity`} type="number" inputMode="decimal" required min="0.001" step="0.001" value={item.quantity} onChange={(event) => setItem(item.key, 'quantity', event.target.value)} /></label>
            <label className="line-price"><span className="line-label">Unit price</span>
              <input aria-label={`Item ${index + 1} unit price`} type="number" inputMode="decimal" required min="0" step={1 / scale} value={item.unitPrice} placeholder="0.00" onChange={(event) => setItem(item.key, 'unitPrice', event.target.value)} /></label>
            <span className="line-total">{format.format(toMoney(lineMinor(item, scale)))}</span>
            <button type="button" className="icon-btn line-remove" aria-label={`Remove item ${index + 1}`} disabled={values.items.length === 1}
              onClick={() => setValues((current) => ({ ...current, items: current.items.filter((entry) => entry.key !== item.key) }))}><Trash2 size={17} /></button>
          </div>)}
          <button type="button" className="btn btn-quiet" style={{ marginTop: 8 }} disabled={values.items.length >= 100}
            onClick={() => setValues((current) => ({ ...current, items: [...current.items, row(nextKey.current++)] }))}><Plus size={17} aria-hidden="true" />Add a line</button>
        </section>

        <section className="sheet">
          <div className="field"><label htmlFor={`${id}-notes`}>Note on the invoice</label>
            <textarea id={`${id}-notes`} rows={3} maxLength={4000} value={values.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Payment terms, thank-you note…" />
            <small>Your bank or PromptPay details from Business details are printed automatically.</small></div>
        </section>
      </div>

      <aside className="editor-side">
        <section className="sheet" style={{ display: 'grid', gap: 16 }}>
          <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="field"><label htmlFor={`${id}-currency`}>Currency</label>
              <select id={`${id}-currency`} value={values.currency} onChange={(event) => set('currency', event.target.value)}>
                {!currencies.some(([code]) => code === values.currency) && <option>{values.currency}</option>}
                {currencies.map(([code, name]) => <option key={code} value={code} title={name}>{code}</option>)}
              </select></div>
            <div className="field"><label htmlFor={`${id}-tax`}>Tax %</label>
              <input id={`${id}-tax`} type="number" inputMode="decimal" min="0" max="100" step="0.01" value={values.taxRate} onChange={(event) => set('taxRate', event.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor={`${id}-status`}>Status</label>
            <select id={`${id}-status`} value={values.status} onChange={(event) => set('status', event.target.value)}>
              {['draft', 'sent', 'paid'].map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
            </select></div>
          <Totals format={format.format} subtotal={toMoney(subtotal)} tax={toMoney(tax)} total={toMoney(subtotal + tax)} taxRate={values.taxRate} />
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="btn btn-primary btn-block" disabled={saving}>
            {saving ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{saving ? 'Saving…' : 'Save invoice'}
          </button>
        </section>
      </aside>
    </form>
  </>;
}

export function AiDraft({ ai, onPrompt, onRun, onUseDraft, onManual, onBack }) {
  const result = ai.result;
  const draft = result?.draft;
  const resultRef = useRef(null);
  useEffect(() => { if (draft) resultRef.current?.focus(); }, [draft]);
  const format = moneyFormatter(draft?.currency || DEFAULT_CURRENCY);

  return <>
    <header className="page-head"><div>
      <Back onClick={onBack} />
      <h1 tabIndex={-1}>Invoice from a description</h1>
      <p>Write it the way you would tell a friend. Thai or English both work.</p>
    </div></header>
    <div className="ai-layout">
      <form className="composer" style={{ marginTop: 0 }} onSubmit={(event) => { event.preventDefault(); onRun(ai.prompt); }}>
        <label htmlFor="ai-prompt" className="sr-only">Describe the work</label>
        <textarea id="ai-prompt" rows={9} maxLength={5000} value={ai.prompt} disabled={ai.busy} onChange={(event) => onPrompt(event.target.value)}
          placeholder={'Client, the work, the price.\nAdd quantity, due date, VAT or a note if you like.'} style={{ minHeight: 220 }} />
        <div className="composer-bar">
          <button type="button" className="link-btn" disabled={ai.busy} onClick={() => onPrompt(samplePrompt)}>Fill in an example</button>
          <div className="page-actions" style={{ width: 'auto' }}>
            <button type="button" className="btn btn-line" disabled={ai.busy} onClick={onManual}>Write it myself</button>
            <button className="btn btn-primary" disabled={ai.busy || !ai.prompt.trim()}>
              {ai.busy ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Sparkles size={17} aria-hidden="true" />}{ai.busy ? 'Writing…' : 'Create invoice'}
            </button>
          </div>
        </div>
      </form>

      <section className="sheet" ref={resultRef} tabIndex={draft ? -1 : undefined} aria-live="polite" aria-busy={ai.busy}>
        {ai.error ? <p className="alert" role="alert">{ai.error}</p>
          : draft ? <>
            <h2 className="block-title">{draft.customerName || 'Client name missing'} <span className="status status-sent">Check before saving</span></h2>
            {draft.items?.length > 0 && <ul className="draft-list">{draft.items.map((item, index) => <li key={index}>
              <span>{item.description || 'Description missing'}</span>
              <span className="num">{item.unitPrice == null ? 'Price missing' : `${item.quantity} × ${format.format(item.unitPrice)}`}</span>
            </li>)}</ul>}
            {result.warnings?.length > 0 && <ul className="warnings">{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
            <button className="btn btn-primary btn-block" onClick={() => onUseDraft(draft)}><PenLine size={17} aria-hidden="true" />Open and fix</button>
            <p className="ai-source" style={{ marginTop: 10 }}>{result.source === 'ai' ? 'Read by AI' : 'Read by the built-in text reader'}</p>
          </>
            : <div className="empty" style={{ padding: '32px 8px' }}>
              {ai.busy ? <><LoaderCircle className="spin" size={22} aria-hidden="true" /><p role="status">Reading your description…</p></>
                : <><Sparkles size={22} aria-hidden="true" /><p>When everything is clear, the invoice is saved and opened for you. If something is missing, it shows up here first.</p></>}
            </div>}
      </section>
    </div>
  </>;
}

export function InvoicePreview({ invoice, profile, onStatus, onEdit, onBack, onDelete }) {
  const seller = profile ?? {};
  const format = moneyFormatter(invoice.currency);
  const scale = 10 ** format.resolvedOptions().maximumFractionDigits;
  const status = invoiceStatus(invoice);
  const [busy, setBusy] = useState(false);
  const change = async (next) => { setBusy(true); try { await onStatus(next); } finally { setBusy(false); } };

  return <>
    <header className="page-head">
      <div><Back onClick={onBack}>All invoices</Back><h1 tabIndex={-1}>{invoice.customerName}</h1></div>
      <div className="page-actions">
        <button className="btn btn-line" onClick={onEdit}><PenLine size={17} aria-hidden="true" />Edit</button>
        <button className="btn btn-primary" onClick={() => window.print()}><Printer size={17} aria-hidden="true" />Print or save PDF</button>
      </div>
    </header>

    <div className="paper-status">
      <StatusTag invoice={invoice} />
      {invoice.status === 'draft' && <button className="btn btn-line" disabled={busy} onClick={() => change('sent')}>Mark as sent</button>}
      {status !== 'paid' && <button className="btn btn-line" disabled={busy} onClick={() => change('paid')}><Check size={17} aria-hidden="true" />Mark as paid</button>}
      {status === 'paid' && <button className="btn btn-quiet" disabled={busy} onClick={() => change('sent')}>Undo paid</button>}
      <button className="btn btn-danger" style={{ marginLeft: 'auto' }} onClick={onDelete}><Trash2 size={16} aria-hidden="true" />Delete</button>
    </div>

    <article className="paper" aria-label={`Invoice ${invoice.number}`}>
      <header className="paper-head">
        <div className="paper-party">
          {seller.logo && <img className="paper-logo" src={seller.logo} alt={`${seller.businessName} logo`} />}
          <strong>{seller.businessName || 'Your business name'}</strong>
          {seller.address && <div className="prewrap">{seller.address}</div>}
          {seller.email && <div>{seller.email}</div>}
          {seller.taxId && <div>Tax ID {seller.taxId}</div>}
        </div>
        <div className="paper-title"><h2>Invoice</h2><p className="paper-th">ใบแจ้งหนี้</p><p className="paper-no">{invoice.number}</p></div>
      </header>
      <div className="paper-meta">
        <div className="paper-party">
          <span className="paper-label">Bill to · ลูกค้า</span>
          <strong>{invoice.customerName}</strong>
          {invoice.customerAddress && <div className="prewrap">{invoice.customerAddress}</div>}
          {invoice.customerEmail && <div>{invoice.customerEmail}</div>}
        </div>
        <dl className="paper-dates">
          <div><dt>Issued · วันที่</dt><dd>{formatDate(invoice.issueDate)}</dd></div>
          <div><dt>Due · ครบกำหนด</dt><dd>{formatDate(invoice.dueDate)}</dd></div>
          <div><dt>Currency</dt><dd>{invoice.currency}</dd></div>
        </dl>
      </div>
      <table className="paper-table">
        <thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
        <tbody>{invoice.items.map((item, index) => <tr key={index}>
          <td>{item.description}</td><td>{item.quantity.toLocaleString('en-GB')}</td>
          <td>{format.format(item.unitPrice)}</td><td>{format.format(Number(lineMinor(item, scale)) / scale)}</td>
        </tr>)}</tbody>
      </table>
      <div className="paper-foot">
        <div className="paper-notes">
          {seller.paymentDetails && <div><span className="paper-label">How to pay · การชำระเงิน</span><p className="prewrap">{seller.paymentDetails}</p></div>}
          {invoice.notes && <div><span className="paper-label">Note · หมายเหตุ</span><p className="prewrap">{invoice.notes}</p></div>}
        </div>
        <Totals {...invoice} format={format.format} />
      </div>
      {(seller.stamp || seller.signature) && <footer className="paper-sign">
        {seller.stamp && <img className="paper-stamp" src={seller.stamp} alt="Company stamp" />}
        <div className="paper-signature">{seller.signature && <img src={seller.signature} alt="Signature" />}<span>{seller.businessName}</span><small>Authorised signature · ผู้มีอำนาจลงนาม</small></div>
      </footer>}
    </article>
  </>;
}

// Shrinks an uploaded image in the browser so it stays small enough to store and print fast.
function shrinkImage(file, maxSide = 640) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const ratio = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      let data = canvas.toDataURL('image/webp', 0.9);
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/png');
      if (data.length > 520_000) data = canvas.toDataURL('image/jpeg', 0.85);
      resolve(data);
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file could not be opened as an image.')); };
    image.src = url;
  });
}

const assetFields = [
  ['logo', 'Logo', 'Top of every invoice'],
  ['stamp', 'Company stamp', 'Next to the signature'],
  ['signature', 'Signature', 'Above your name'],
];

function AssetField({ field, label, caption, value, onChange, disabled }) {
  const id = useId();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function pick(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Choose an image file (PNG, JPG or WebP).'); return; }
    setBusy(true); setError('');
    try { onChange(field, await shrinkImage(file)); } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <div className="asset">
    <div className="asset-frame">{value ? <img src={value} alt={label} /> : <ImagePlus size={26} aria-hidden="true" />}</div>
    <strong>{label}</strong>
    <small style={{ color: 'var(--muted)' }}>{caption}</small>
    <div className="asset-row">
      <label htmlFor={id} className="btn btn-line" style={{ cursor: 'pointer' }}>{busy ? 'Opening…' : value ? 'Replace' : 'Upload'}
        <input id={id} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={disabled || busy} onChange={pick} /></label>
      {value && <button type="button" className="icon-btn" aria-label={`Remove ${label}`} disabled={disabled} onClick={() => onChange(field, '')}><Trash2 size={17} /></button>}
    </div>
    {error && <p className="alert" role="alert">{error}</p>}
  </div>;
}

export function BusinessProfile({ profile, user, onSave, onSignOut }) {
  const [values, setValues] = useState(() => ({ businessName: '', email: '', address: '', taxId: '', paymentDetails: '', logo: '', stamp: '', signature: '', ...profile }));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const id = useId();
  const set = (field, value) => { setFeedback(null); setValues((current) => ({ ...current, [field]: value })); };

  async function submit(event) {
    event.preventDefault();
    setSaving(true); setFeedback(null);
    try { await onSave(values); setFeedback({ ok: true, text: 'Saved. Every invoice now uses these details.' }); }
    catch (failure) { setFeedback({ ok: false, text: failure.message }); }
    finally { setSaving(false); }
  }

  return <>
    <header className="page-head"><div><h1 tabIndex={-1}>Business details</h1><p>Printed on every invoice, including the ones you already made.</p></div></header>
    <form className="settings" onSubmit={submit}>
      <section className="sheet">
        <h2 className="block-title">From</h2>
        <div className="grid-2">
          <div className="field"><label htmlFor={`${id}-name`}>Business or your name</label>
            <input id={`${id}-name`} required maxLength={200} value={values.businessName} onChange={(event) => set('businessName', event.target.value)} /></div>
          <div className="field"><label htmlFor={`${id}-email`}>Contact email</label>
            <input id={`${id}-email`} type="email" maxLength={254} value={values.email} onChange={(event) => set('email', event.target.value)} /></div>
          <div className="field"><label htmlFor={`${id}-address`}>Address</label>
            <textarea id={`${id}-address`} rows={3} maxLength={2000} value={values.address} onChange={(event) => set('address', event.target.value)} /></div>
          <div className="field"><label htmlFor={`${id}-tax`}>Tax ID</label>
            <input id={`${id}-tax`} maxLength={70} value={values.taxId} onChange={(event) => set('taxId', event.target.value)} />
            <small>Thai tax ID is 13 digits.</small></div>
          <div className="field span-2"><label htmlFor={`${id}-pay`}>How clients pay you</label>
            <textarea id={`${id}-pay`} rows={3} maxLength={1000} value={values.paymentDetails} onChange={(event) => set('paymentDetails', event.target.value)} placeholder={'Bank, account name and number, or PromptPay'} /></div>
        </div>
      </section>
      <section className="sheet">
        <h2 className="block-title">Logo, stamp and signature</h2>
        <p style={{ color: 'var(--muted)', marginTop: -8, marginBottom: 16, fontSize: 14 }}>Upload once. A PNG with a transparent background looks best for stamps and signatures.</p>
        <div className="assets">{assetFields.map(([field, label, caption]) => <AssetField key={field} field={field} label={label} caption={caption} value={values[field]} onChange={set} disabled={saving} />)}</div>
      </section>
      <div className="save-bar">
        <button className="btn btn-primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{saving ? 'Saving…' : 'Save details'}</button>
        {feedback && <p role={feedback.ok ? 'status' : 'alert'} className={feedback.ok ? 'notice' : 'alert'}>{feedback.text}</p>}
      </div>
      <section className="sheet" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {user.guest ? <>
          <div><strong>Not saved yet</strong><div style={{ color: 'var(--muted)' }}>Save an account to keep these details and open them on other devices.</div></div>
          <a className="btn btn-primary" href="#/account">Save account</a>
        </> : <>
          <div><strong>Signed in as</strong><div style={{ color: 'var(--muted)' }}>{user.email}</div></div>
          <button type="button" className="btn btn-line" onClick={onSignOut}><LogOut size={17} aria-hidden="true" />Sign out</button>
        </>}
      </section>
    </form>
  </>;
}
