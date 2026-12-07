import { useState } from 'react';
import { ArrowRight, FileText, LoaderCircle, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { dateKey, invoiceStatus, money, shortDate, statusLabels } from './invoice-data.js';
import { DEFAULT_CURRENCY } from '../shared/invoice-defaults.js';

export function StatusTag({ invoice }) {
  const status = invoiceStatus(invoice);
  return <span className={`status status-${status}`}>{statusLabels[status]}</span>;
}

export function Dashboard({ invoices, ai, onAiPrompt, onRunAi, navigate }) {
  const currencies = [...new Set([...invoices.map((invoice) => invoice.currency), DEFAULT_CURRENCY])];
  const [currency, setCurrency] = useState(currencies[0]);
  const active = currencies.includes(currency) ? currency : currencies[0];
  const mine = invoices.filter((invoice) => invoice.currency === active);
  const sum = (list) => list.reduce((total, invoice) => total + invoice.total, 0);
  const by = (status) => mine.filter((invoice) => invoiceStatus(invoice) === status);
  const month = dateKey().slice(0, 7);
  const paidMonth = mine.filter((invoice) => invoice.status === 'paid' && (invoice.updatedAt ?? '').slice(0, 7) === month);
  const count = (list) => `${list.length} ${list.length === 1 ? 'invoice' : 'invoices'}`;
  const tiles = [
    ['Awaiting payment', by('sent'), '/invoices?status=sent', 'sent'],
    ['Overdue', by('overdue'), '/invoices?status=overdue', 'overdue'],
    ['Paid this month', paidMonth, '/invoices?status=paid', 'paid'],
    ['Drafts', by('draft'), '/invoices?status=draft', 'draft'],
  ];

  return <>
    <header className="page-head">
      <div><h1 tabIndex={-1}>Overview</h1><p>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      <div className="page-actions">
        {currencies.length > 1 && <label className="currency-switch"><span className="sr-only">Currency</span>
          <select value={active} onChange={(event) => setCurrency(event.target.value)}>{currencies.map((code) => <option key={code}>{code}</option>)}</select>
        </label>}
        <button className="btn btn-line" onClick={() => navigate('/new')}><Plus size={16} aria-hidden="true" />New invoice</button>
      </div>
    </header>

    <section className="kpis" aria-label="Money summary">
      {tiles.map(([label, list, href, tone]) => <button key={label} onClick={() => navigate(href)}>
        <span className="kpi-label"><i className={`dot dot-${tone}`} />{label}</span>
        <span className="kpi-value num">{money(sum(list), active)}</span>
        <span className="kpi-meta">{count(list)}</span>
      </button>)}
    </section>

    <form className="panel quick" onSubmit={(event) => { event.preventDefault(); onRunAi(ai.prompt); }}>
      <div className="panel-head">
        <h2><label htmlFor="quick-ai">Quick invoice</label></h2>
        <span className="hint">Describe the job. AI fills in the invoice.</span>
      </div>
      <textarea id="quick-ai" maxLength={5000} value={ai.prompt} onChange={(event) => onAiPrompt(event.target.value)} disabled={ai.busy}
        placeholder={'Baan Rim Nam Café, logo design 8,000 บาท, menu 2 pages at 1,500 each, VAT 7%, due in 14 days'} />
      <div className="quick-bar">
        <button className="btn btn-primary" disabled={ai.busy || !ai.prompt.trim()}>
          {ai.busy ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
          {ai.busy ? 'Writing…' : 'Create invoice'}
        </button>
      </div>
    </form>

    <div className="two-col">
      <section className="panel" aria-labelledby="recent-title">
        <div className="panel-head"><h2 id="recent-title">Recent invoices</h2>{invoices.length > 0 && <a className="link-btn" href="#/invoices">View all</a>}</div>
        <InvoiceTable invoices={invoices.slice(0, 6)} empty="Your invoices will be listed here." />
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
  const total = data.reduce((sum, entry) => sum + entry.billed, 0);
  return <section className="panel" aria-labelledby="chart-title">
    <div className="panel-head"><h2 id="chart-title">Billed, last 6 months</h2><div className="chart-legend"><span><i />Billed</span><span><i className="paid" />Paid</span></div></div>
    <p className="chart-total num">{money(total, currency)}</p>
    <div className="chart" style={{ '--months': data.length }}>
      {data.map((entry) => <div className="chart-col" key={entry.key} role="img" aria-label={`${entry.full}: billed ${money(entry.billed, currency)}, paid ${money(entry.paid, currency)}`} title={`${entry.full}\nBilled ${money(entry.billed, currency)}\nPaid ${money(entry.paid, currency)}`}>
        <div className="chart-bar" style={{ height: `${entry.billed / peak * 100}%` }} />
        <div className="chart-bar paid" style={{ height: `${entry.paid / peak * 100}%` }} />
      </div>)}
    </div>
    <div className="chart-labels" style={{ '--months': data.length }} aria-hidden="true">{data.map((entry) => <span key={entry.key}>{entry.label}</span>)}</div>
  </section>;
}

function InvoiceTable({ invoices, empty }) {
  if (!invoices.length) return <div className="empty"><FileText size={22} aria-hidden="true" /><p>{empty}</p></div>;
  return <div className="itable">
    <div className="itable-head" aria-hidden="true"><span>Number</span><span>Client</span><span>Due</span><span>Status</span><span>Amount</span></div>
    {invoices.map((invoice) => <a key={invoice.id} className="irow" href={`#/invoices/${invoice.id}`}>
      <span className="c-num num">{invoice.number}</span>
      <span className="c-client">{invoice.customerName}</span>
      <span className="c-due">{shortDate(invoice.dueDate)}</span>
      <span className="c-status"><StatusTag invoice={invoice} /></span>
      <span className="c-amount num">{money(invoice.total, invoice.currency)}</span>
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
  const counts = Object.fromEntries(filters.map(([value]) => [value, value === 'all' ? invoices.length : invoices.filter((invoice) => invoiceStatus(invoice) === value).length]));
  return <>
    <header className="page-head">
      <div><h1 tabIndex={-1}>Invoices</h1><p>{invoices.length} in total</p></div>
      <div className="page-actions">
        <button className="btn btn-line" onClick={() => navigate('/new')}><Plus size={16} aria-hidden="true" />New invoice</button>
        <button className="btn btn-primary" onClick={() => navigate('/ai')}><Sparkles size={16} aria-hidden="true" />New with AI</button>
      </div>
    </header>
    <section className="panel">
      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Filter by status">
          {filters.map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}<span className="tab-count">{counts[value]}</span></button>)}
        </div>
        <label className="search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search invoices</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search client or number" /></label>
      </div>
      <InvoiceTable invoices={shown} empty={invoices.length ? 'No invoices match.' : 'No invoices yet. Use New with AI or New invoice.'} />
    </section>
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
    <header className="page-head"><div><h1 tabIndex={-1}>Notes</h1><p>Write down jobs as you finish them. Turn a note into an invoice when you are ready to bill.</p></div></header>
    <form className="panel quick" onSubmit={submit}>
      <div className="panel-head"><h2><label htmlFor="note-body">New note</label></h2></div>
      <textarea id="note-body" maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)} placeholder="Retouched 40 product photos for Siam Ceramics, 150 บาท each" />
      <div className="quick-bar"><button className="btn btn-primary" disabled={busy || !body.trim()}>{busy ? 'Saving…' : 'Save note'}</button></div>
    </form>
    {error && <p className="alert" role="alert" style={{ marginTop: 12 }}>{error}</p>}
    <section className="panel" aria-labelledby="notes-title">
      <div className="panel-head"><h2 id="notes-title">Saved notes</h2><span className="hint">{notes.length}</span></div>
      {notes.length ? <ul className="note-list">{notes.map((note) => <li className="note" key={note.id}>
        <time className="num" dateTime={note.createdAt}>{shortDate(note.createdAt)}</time>
        <p className="prewrap">{note.body}</p>
        <div className="note-actions">
          <button className="btn btn-line btn-sm" onClick={() => onInvoice(note.body)}>Make invoice<ArrowRight size={15} aria-hidden="true" /></button>
          <button className="icon-btn" aria-label="Delete note" onClick={() => onRemove(note.id)}><Trash2 size={16} /></button>
        </div>
      </li>)}</ul> : <div className="empty"><p>No notes yet.</p></div>}
    </section>
  </>;
}
