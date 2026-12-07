import { useState } from 'react';
import { ArrowRight, FileText, LoaderCircle, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { dateKey, invoiceStatus, money, shortDate, statusLabels } from './invoice-data.js';
import { DEFAULT_CURRENCY } from '../shared/invoice-defaults.js';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export function StatusTag({ invoice }) {
  const status = invoiceStatus(invoice);
  return <span className={`status status-${status}`}>{statusLabels[status]}</span>;
}

export function Dashboard({ invoices, profile, ai, onAiPrompt, onRunAi, navigate }) {
  const currencies = [...new Set([...invoices.map((invoice) => invoice.currency), DEFAULT_CURRENCY])];
  const [currency, setCurrency] = useState(currencies[0]);
  const active = currencies.includes(currency) ? currency : currencies[0];
  const mine = invoices.filter((invoice) => invoice.currency === active);
  const sum = (list) => list.reduce((total, invoice) => total + invoice.total, 0);
  const outstanding = mine.filter((invoice) => invoiceStatus(invoice) === 'sent');
  const overdue = mine.filter((invoice) => invoiceStatus(invoice) === 'overdue');
  const month = dateKey().slice(0, 7);
  const paidMonth = mine.filter((invoice) => invoice.status === 'paid' && (invoice.updatedAt ?? '').slice(0, 7) === month);
  const count = (list) => `${list.length} ${list.length === 1 ? 'invoice' : 'invoices'}`;

  return <>
    <header className="page-head">
      <div>
        <p className="eyebrow">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="display">{greeting()}, {(profile.businessName || 'there').split(' ')[0]}</h1>
      </div>
      {currencies.length > 1 && <label className="currency-switch">Show
        <select value={active} onChange={(event) => setCurrency(event.target.value)}>{currencies.map((code) => <option key={code}>{code}</option>)}</select>
      </label>}
    </header>

    <section className="ledger" aria-label="Money summary">
      <button onClick={() => navigate('/invoices?status=sent')}><span className="label"><i style={{ background: 'var(--due)' }} />Waiting for payment</span><span className="value num">{money(sum(outstanding), active)}</span><span className="meta">{count(outstanding)}</span></button>
      <button onClick={() => navigate('/invoices?status=overdue')}><span className="label"><i style={{ background: 'var(--late)' }} />Overdue</span><span className="value num">{money(sum(overdue), active)}</span><span className="meta">{count(overdue)}</span></button>
      <button onClick={() => navigate('/invoices?status=paid')}><span className="label"><i style={{ background: 'var(--paid)' }} />Paid this month</span><span className="value num">{money(sum(paidMonth), active)}</span><span className="meta">{count(paidMonth)}</span></button>
    </section>

    <form className="composer" onSubmit={(event) => { event.preventDefault(); onRunAi(ai.prompt); }}>
      <label htmlFor="quick-ai" className="sr-only">Describe the work to invoice</label>
      <textarea id="quick-ai" maxLength={5000} value={ai.prompt} onChange={(event) => onAiPrompt(event.target.value)} disabled={ai.busy}
        placeholder={'Who is it for, what did you do, and how much?\nExample: Baan Rim Nam Café, logo design 8,000 บาท, due in 14 days'} />
      <div className="composer-bar">
        <span className="hint">AI writes the invoice. You check it before sending.</span>
        <div className="page-actions" style={{ width: 'auto' }}>
          <button type="button" className="btn btn-line" onClick={() => navigate('/new')}><Plus size={17} aria-hidden="true" />Write it myself</button>
          <button className="btn btn-stamp" disabled={ai.busy || !ai.prompt.trim()}>
            {ai.busy ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Sparkles size={17} aria-hidden="true" />}
            {ai.busy ? 'Writing…' : 'Create invoice'}
          </button>
        </div>
      </div>
    </form>

    <div className="two-col section">
      <section aria-labelledby="recent-title">
        <div className="section-head"><h2 id="recent-title">Recent invoices</h2>{invoices.length > 0 && <a className="link-btn" href="#/invoices">All invoices</a>}</div>
        <InvoiceRows invoices={invoices.slice(0, 6)} empty="Your invoices will be listed here." />
      </section>
      <MonthlyChart invoices={mine} currency={active} />
    </div>
  </>;
}

function MonthlyChart({ invoices, currency }) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) => new Date(now.getFullYear(), now.getMonth() - 5 + index, 1));
  const data = months.map((date) => {
    const key = dateKey(date).slice(0, 7);
    const issued = invoices.filter((invoice) => invoice.issueDate?.startsWith(key) && invoice.status !== 'draft');
    return {
      key, label: date.toLocaleDateString('en-GB', { month: 'short' }), full: date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
      billed: issued.reduce((total, invoice) => total + invoice.total, 0),
      paid: issued.filter((invoice) => invoice.status === 'paid').reduce((total, invoice) => total + invoice.total, 0),
    };
  });
  const peak = Math.max(1, ...data.map((entry) => entry.billed));
  return <section aria-labelledby="chart-title">
    <div className="section-head"><h2 id="chart-title">Last six months</h2><div className="chart-legend"><span><i />Billed</span><span><i className="paid" />Paid</span></div></div>
    <div className="chart" style={{ '--months': data.length }}>
      {data.map((entry) => <div className="chart-col" key={entry.key} role="img" aria-label={`${entry.full}: billed ${money(entry.billed, currency)}, paid ${money(entry.paid, currency)}`} title={`${entry.full}\nBilled ${money(entry.billed, currency)}\nPaid ${money(entry.paid, currency)}`}>
        <div className="chart-bar" style={{ height: `${entry.billed / peak * 100}%` }} />
        <div className="chart-bar paid" style={{ height: `${entry.paid / peak * 100}%` }} />
      </div>)}
    </div>
    <div className="chart-labels" style={{ '--months': data.length }} aria-hidden="true">{data.map((entry) => <span key={entry.key}>{entry.label}</span>)}</div>
  </section>;
}

function InvoiceRows({ invoices, empty }) {
  if (!invoices.length) return <div className="empty"><FileText size={26} aria-hidden="true" /><p>{empty}</p></div>;
  return <div className="rows">
    {invoices.map((invoice) => <a key={invoice.id} className="row-link" href={`#/invoices/${invoice.id}`}>
      <span className="row-main"><strong>{invoice.customerName}</strong><span className="num">{invoice.number}</span> · <span>due {shortDate(invoice.dueDate)}</span></span>
      <StatusTag invoice={invoice} />
      <span className="row-amount">{money(invoice.total, invoice.currency)}</span>
    </a>)}
  </div>;
}

const filters = [['all', 'All'], ['draft', 'Draft'], ['sent', 'Awaiting payment'], ['overdue', 'Overdue'], ['paid', 'Paid']];

export function InvoiceList({ invoices, navigate, initialFilter = 'all' }) {
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const shown = invoices.filter((invoice) => (filter === 'all' || invoiceStatus(invoice) === filter)
    && `${invoice.number} ${invoice.customerName} ${invoice.customerEmail}`.toLocaleLowerCase().includes(needle));
  return <>
    <header className="page-head">
      <div><h1 className="display">Invoices</h1><p>{invoices.length} in total</p></div>
      <div className="page-actions">
        <button className="btn btn-line" onClick={() => navigate('/new')}><Plus size={17} aria-hidden="true" />New invoice</button>
        <button className="btn btn-stamp" onClick={() => navigate('/ai')}><Sparkles size={17} aria-hidden="true" />New with AI</button>
      </div>
    </header>
    <div className="filters">
      <label className="search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search invoices</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Client or invoice number" /></label>
      {filters.map(([value, label]) => <button key={value} className="chip" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>
    <InvoiceRows invoices={shown} empty={invoices.length ? 'No invoices match.' : 'No invoices yet. Create one from the overview or with New with AI.'} />
  </>;
}

export function Notes({ notes, onAdd, onRemove, onInvoice }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await onAdd(body.trim()); setBody(''); } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
    <header className="page-head"><div><h1 className="display">Notes</h1><p>Jot down jobs as you finish them. Turn any note into an invoice later.</p></div></header>
    <form className="composer" onSubmit={submit} style={{ marginTop: 0 }}>
      <label htmlFor="note-body" className="sr-only">New note</label>
      <textarea id="note-body" maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)} placeholder="Example: Retouched 40 product photos for Siam Ceramics, 150 บาท each" />
      <div className="composer-bar"><span className="hint">Saved to your account.</span><button className="btn btn-solid" disabled={busy || !body.trim()}>{busy ? 'Saving…' : 'Save note'}</button></div>
    </form>
    {error && <p className="alert" role="alert" style={{ marginTop: 12 }}>{error}</p>}
    <section className="section" aria-labelledby="notes-title">
      <div className="section-head"><h2 id="notes-title">Saved notes</h2><span className="eyebrow">{notes.length}</span></div>
      {notes.length ? <ul className="note-list">{notes.map((note) => <li className="note" key={note.id}>
        <time dateTime={note.createdAt}>{shortDate(note.createdAt)}</time>
        <p className="prewrap">{note.body}</p>
        <div className="note-actions">
          <button className="btn btn-line" onClick={() => onInvoice(note.body)}>Invoice<ArrowRight size={16} aria-hidden="true" /></button>
          <button className="icon-btn" aria-label="Delete note" onClick={() => onRemove(note.id)}><Trash2 size={17} /></button>
        </div>
      </li>)}</ul> : <div className="empty"><p>No notes yet.</p></div>}
    </section>
  </>;
}
