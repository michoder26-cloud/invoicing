import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, FileText, Home, LogOut, NotebookPen, Plus, Settings, Sparkles, X } from 'lucide-react';
import { api } from './api.js';
import { Auth } from './Auth.jsx';
import { Logo } from './Logo.jsx';
import { Dashboard, InvoiceList, Notes } from './Dashboard.jsx';
import { AiDraft, BusinessProfile, InvoiceEditor, InvoicePreview } from './InvoiceViews.jsx';

const navigation = [
  ['/', 'Overview', Home],
  ['/invoices', 'Invoices', FileText],
  ['/notes', 'Notes', NotebookPen],
  ['/settings', 'Business details', Settings],
];

const currentPath = () => location.hash.slice(1) || '/';
const requestKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export function App() {
  const [path, setPath] = useState(currentPath);
  const [session, setSession] = useState(undefined);
  const [bootError, setBootError] = useState('');
  const [toast, setToast] = useState(null);
  const [draft, setDraft] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [ai, setAi] = useState({ prompt: '', busy: false, result: null, error: '', key: null });
  const aiAbort = useRef(null);

  useEffect(() => {
    const sync = () => {
      setPath(currentPath()); window.scrollTo(0, 0);
      requestAnimationFrame(() => document.querySelector('#main h1')?.focus({ preventScroll: true }));
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    // No sign-in wall: anyone without a session gets a guest account and can start right away.
    api('/session').then((data) => data.user ? data : api('/auth/guest', { method: 'POST' }))
      .then(setSession).catch((error) => setBootError(error.message));
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const navigate = useCallback((next) => { if (currentPath() !== next) location.hash = next; }, []);
  const notify = (message, type = 'success') => setToast({ message, type });
  const update = (patch) => setSession((current) => ({ ...current, ...patch(current) }));

  function showInvoice(invoice, message) {
    update((current) => ({ invoices: [invoice, ...current.invoices.filter((entry) => entry.id !== invoice.id)] }));
    setDraft(null);
    navigate(`/invoices/${invoice.id}`);
    notify(message);
  }

  async function saveInvoice(payload, previous) {
    const { invoice } = await api(previous ? `/invoices/${previous.id}` : '/invoices', { method: previous ? 'PUT' : 'POST', body: payload });
    showInvoice(invoice, 'Invoice saved.');
  }

  async function setStatus(invoice, status) {
    const { invoice: saved } = await api(`/invoices/${invoice.id}/status`, { method: 'PATCH', body: { status } });
    update((current) => ({ invoices: current.invoices.map((entry) => entry.id === saved.id ? saved : entry) }));
    notify(status === 'paid' ? 'Marked as paid.' : status === 'sent' ? 'Marked as sent.' : 'Moved back to draft.');
  }

  async function removeInvoice() {
    const { id } = deleteTarget;
    await api(`/invoices/${id}`, { method: 'DELETE' });
    update((current) => ({ invoices: current.invoices.filter((invoice) => invoice.id !== id) }));
    setDeleteTarget(null);
    navigate('/invoices');
    notify('Invoice deleted.');
  }

  async function runAi(prompt) {
    const text = prompt.trim();
    if (!text || aiAbort.current) return;
    const key = ai.key && ai.prompt === text ? ai.key : requestKey();
    const controller = new AbortController();
    aiAbort.current = controller;
    setAi({ prompt: text, busy: true, result: null, error: '', key });
    navigate('/ai');
    try {
      const { invoice, ...result } = await api('/ai/automatic', {
        method: 'POST', body: { prompt: text, timezoneOffset: new Date().getTimezoneOffset() },
        headers: { 'X-Invoice-Request': key }, signal: controller.signal,
      });
      if (invoice) {
        setAi({ prompt: '', busy: false, result: null, error: '', key: null });
        showInvoice(invoice, result.source === 'ai' ? 'Invoice drafted by AI and saved.' : 'Invoice drafted and saved.');
      } else setAi((current) => ({ ...current, busy: false, result }));
    } catch (error) {
      if (!controller.signal.aborted) setAi((current) => ({ ...current, busy: false, error: error.message }));
    } finally { aiAbort.current = null; }
  }

  async function addNote(body) {
    const { note } = await api('/notes', { method: 'POST', body: { body } });
    update((current) => ({ notes: [note, ...current.notes] }));
  }

  async function removeNote(id) {
    await api(`/notes/${id}`, { method: 'DELETE' });
    update((current) => ({ notes: current.notes.filter((note) => note.id !== id) }));
  }

  async function signOut() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setSession(undefined);
    setAi({ prompt: '', busy: false, result: null, error: '', key: null });
    navigate('/');
    api('/auth/guest', { method: 'POST' }).then(setSession).catch((error) => setBootError(error.message));
  }

  function signedIn(data, saved) {
    setSession(data);
    navigate('/');
    notify(saved ? 'Account saved. Everything you made is kept.' : 'Signed in.');
  }

  if (bootError) return <div className="boot"><div className="empty"><p className="alert" role="alert">{bootError}</p><button className="btn btn-line" onClick={() => location.reload()}>Try again</button></div></div>;
  if (session === undefined) return <div className="boot" role="status">Opening Billnote…</div>;
  const { invoices, profile, notes } = session;
  const guest = session.user.guest;
  const [route, search = ''] = path.split('?');
  const match = route.match(/^\/invoices\/([^/]+)(\/edit)?$/);
  const selected = match && invoices.find((invoice) => invoice.id === match[1]);
  const isActive = (href) => route === href || (href === '/invoices' && (route.startsWith('/invoices/') || route === '/new'));

  function page() {
    if (path === '/') return <Dashboard invoices={invoices} profile={profile} ai={ai} onAiPrompt={(prompt) => setAi((current) => ({ ...current, prompt }))} onRunAi={runAi} navigate={navigate} />;
    if (route === '/invoices') return <InvoiceList key={search} invoices={invoices} navigate={navigate} initialFilter={new URLSearchParams(search).get('status') || 'all'} />;
    if (path === '/notes') return <Notes notes={notes} onAdd={addNote} onRemove={(id) => removeNote(id).catch((error) => notify(error.message, 'error'))} onInvoice={runAi} />;
    if (path === '/account') return guest ? <Auth guest onSignedIn={signedIn} />
      : <div className="empty"><p>You are signed in as {session.user.email}.</p><button className="btn btn-line" onClick={() => navigate('/')}>Back to overview</button></div>;
    if (path === '/settings') return <BusinessProfile key={session.user.id} profile={profile} user={session.user} onSignOut={signOut}
      onSave={async (values) => { const saved = await api('/profile', { method: 'PUT', body: values }); update(() => ({ profile: saved.profile })); notify('Business details saved.'); }} />;
    if (path === '/ai') return <AiDraft ai={ai} onPrompt={(prompt) => setAi((current) => ({ ...current, prompt, result: null, error: '' }))} onRun={runAi}
      onUseDraft={(next) => { setDraft(next); navigate('/new'); }} onManual={() => { setDraft(null); navigate('/new'); }} onBack={() => navigate('/')} />;
    if (path === '/new') return <InvoiceEditor key={draft ? 'draft' : 'new'} initial={draft} onSave={(payload) => saveInvoice(payload)} onCancel={() => { setDraft(null); navigate('/invoices'); }} />;
    if (selected && match[2]) return <InvoiceEditor key={selected.id} invoice={selected} onSave={(payload) => saveInvoice(payload, selected)} onCancel={() => navigate(`/invoices/${selected.id}`)} />;
    if (selected) return <InvoicePreview key={selected.id} invoice={selected} profile={profile} onStatus={(status) => setStatus(selected, status).catch((error) => notify(error.message, 'error'))}
      onEdit={() => navigate(`/invoices/${selected.id}/edit`)} onBack={() => navigate('/invoices')} onDelete={() => setDeleteTarget(selected)} />;
    return <div className="empty"><p>This page or invoice could not be found.</p><button className="btn btn-line" onClick={() => navigate('/invoices')}>Back to invoices</button></div>;
  }

  return <div className="shell">
    <a className="skip" href="#main" onClick={(event) => { event.preventDefault(); document.querySelector('#main h1')?.focus(); }}>Skip to content</a>
    <aside className="rail">
      <Logo href="#/" />
      <a className="btn btn-primary btn-block" href="#/ai"><Sparkles size={16} aria-hidden="true" />New with AI</a>
      <nav aria-label="Main">
        {navigation.map(([href, label, Icon]) => <a key={href} href={`#${href}`} aria-current={isActive(href) ? 'page' : undefined}><Icon size={17} aria-hidden="true" />{label}</a>)}
      </nav>
      {guest ? <div className="rail-foot rail-guest">
        <div className="rail-user"><strong>Not saved yet</strong><span>Your work is kept in this browser only.</span></div>
        <a className="btn btn-line btn-sm" href="#/account" aria-current={route === '/account' ? 'page' : undefined}>Save account</a>
      </div> : <div className="rail-foot">
        <span className="avatar" aria-hidden="true">{(profile.businessName || session.user.name || '?').trim().charAt(0).toUpperCase()}</span>
        <div className="rail-user"><strong>{profile.businessName || session.user.name}</strong><span>{session.user.email}</span></div>
        <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
      </div>}
    </aside>

    <header className="topbar">
      <Logo href="#/" />
      {guest ? <a className="topbar-save" href="#/account">Save account</a>
        : <button className="icon-btn" onClick={signOut} aria-label="Sign out"><LogOut size={19} /></button>}
    </header>

    <main className="main" id="main">{page()}</main>

    <nav className="tabbar" aria-label="Main">
      {[navigation[0], navigation[1], ['/ai', 'New', Plus], navigation[2], ['/settings', 'Business', Settings]].map(([href, label, Icon]) =>
        <a key={href} href={`#${href}`} className={href === '/ai' ? 'tab-new' : undefined} aria-current={isActive(href) ? 'page' : undefined}>
          <span className="tab-icon"><Icon size={20} aria-hidden="true" /></span><span>{label}</span>
        </a>)}
    </nav>

    {toast && <div className={`toast${toast.type === 'error' ? ' error' : ''}`} role="status">
      {toast.type === 'error' ? <CircleAlert size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}{toast.message}
      <button className="icon-btn" aria-label="Dismiss" onClick={() => setToast(null)}><X size={16} /></button>
    </div>}
    {deleteTarget && <DeleteDialog invoice={deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={removeInvoice} />}
  </div>;
}

function DeleteDialog({ invoice, onClose, onConfirm }) {
  const ref = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);
  async function confirm() {
    setPending(true); setError('');
    try { await onConfirm(); } catch (failure) { setError(failure.message); setPending(false); }
  }
  return <dialog ref={ref} className="dialog" aria-labelledby="delete-title" onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}>
    <h2 id="delete-title">Delete {invoice.number}?</h2>
    <p>The invoice for {invoice.customerName} will be removed. This cannot be undone.</p>
    {error && <p className="alert" role="alert" style={{ marginTop: 12 }}>{error}</p>}
    <div className="dialog-actions">
      <button className="btn btn-line" disabled={pending} onClick={onClose}>Keep it</button>
      <button className="btn btn-danger-solid" disabled={pending} onClick={confirm}>{pending ? 'Deleting…' : 'Delete invoice'}</button>
    </div>
  </dialog>;
}
