import { useState } from 'react';
import { ArrowDown, LoaderCircle } from 'lucide-react';
import { api } from './api.js';

export function Auth({ onSignedIn }) {
  const [mode, setMode] = useState('login');
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const register = mode === 'register';

  const set = (field) => (event) => { setValues((current) => ({ ...current, [field]: event.target.value })); setError(''); };

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const body = register ? values : { email: values.email, password: values.password };
      onSignedIn(await api(register ? '/auth/register' : '/auth/login', { method: 'POST', body }));
    } catch (failure) { setError(failure.message); setBusy(false); }
  }

  return <div className="auth">
    <section className="auth-side">
      <span className="wordmark">billnote<i /></span>
      <div>
        <h1 className="display">Write what you did. Send the invoice.</h1>
        <p>Type the client, the work and the price in plain Thai or English. Billnote lays it out as a proper invoice with your logo, stamp and signature.</p>
      </div>
      <div className="auth-demo" aria-hidden="true">
        <div className="auth-demo-input"><div className="eyebrow">You type</div>Logo and business cards for Baan Rim Nam Café — logo 8,000 บาท, 2 card designs at 1,500 each, VAT 7%</div>
        <ArrowDown className="auth-demo-arrow" size={22} />
        <div className="auth-demo-paper">
          <div className="display" style={{ fontSize: 22, marginBottom: 10 }}>Invoice <span className="num" style={{ fontSize: 13, color: '#6e685d' }}>INV-2026-0014</span></div>
          <div className="row"><span>Logo design</span><span className="num">฿8,000.00</span></div>
          <div className="row"><span>Business card design × 2</span><span className="num">฿3,000.00</span></div>
          <div className="row"><span>VAT 7%</span><span className="num">฿770.00</span></div>
          <div className="row total"><span>Total due</span><span className="num">฿11,770.00</span></div>
          <span className="auth-demo-stamp">APPROVED</span>
        </div>
      </div>
    </section>

    <main className="auth-main">
      <div className="auth-card">
        <div className="auth-switch" role="tablist" aria-label="Account">
          <button role="tab" aria-selected={!register} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
          <button role="tab" aria-selected={register} onClick={() => { setMode('register'); setError(''); }}>Create account</button>
        </div>
        <h2 className="display">{register ? 'Start invoicing' : 'Welcome back'}</h2>
        <form onSubmit={submit}>
          {register && <div className="field"><label htmlFor="auth-name">Your name or business</label>
            <input id="auth-name" autoComplete="name" required maxLength={150} value={values.name} onChange={set('name')} /></div>}
          <div className="field"><label htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" autoComplete="email" inputMode="email" required value={values.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="auth-password">Password</label>
            <input id="auth-password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : 1} maxLength={128} value={values.password} onChange={set('password')} />
            {register && <small>At least 8 characters.</small>}</div>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="btn btn-solid btn-block" disabled={busy}>
            {busy && <LoaderCircle className="spin" size={18} aria-hidden="true" />}
            {busy ? 'One moment…' : register ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="auth-fineprint">{register ? 'Your invoices are private to your account and available on any device you sign in from.' : 'New here? Choose Create account. It takes a few seconds.'}</p>
      </div>
    </main>
  </div>;
}
