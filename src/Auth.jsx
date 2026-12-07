import { useState } from 'react';
import { FileText, ImagePlus, LoaderCircle, ReceiptText } from 'lucide-react';
import { api } from './api.js';

const points = [
  [FileText, 'Keep your invoices', 'Without an account, your work lives only in this browser. Saving an account keeps it safe.'],
  [ImagePlus, 'Open them anywhere', 'Sign in on your phone or another computer and see the same invoices, notes and business details.'],
  [ReceiptText, 'Nothing is lost', 'Everything you made before saving moves into the new account.'],
];

// Shown inside the app. Guests use it to save their work as an account, or to sign in to one they already have.
export function Auth({ guest, onSignedIn }) {
  const [mode, setMode] = useState(guest ? 'register' : 'login');
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const register = mode === 'register';

  const set = (field) => (event) => { setValues((current) => ({ ...current, [field]: event.target.value })); setError(''); };
  const switchMode = () => { setMode(register ? 'login' : 'register'); setError(''); };

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const body = register ? values : { email: values.email, password: values.password };
      onSignedIn(await api(register ? '/auth/register' : '/auth/login', { method: 'POST', body }), register);
    } catch (failure) { setError(failure.message); setBusy(false); }
  }

  const title = register ? 'Save your account' : 'Sign in';
  const sub = register
    ? 'Add an email and password so you can keep your invoices and open them on any device.'
    : guest ? 'Signing in opens that account. What you made without an account stays behind, so save it first if you need it.' : 'Sign in to your Billnote account.';

  return <>
    <header className="page-head"><div><h1 tabIndex={-1}>{title}</h1><p>{sub}</p></div></header>
    <div className="account">
      <section className="auth-card">
        <form onSubmit={submit}>
          {register && <div className="field"><label htmlFor="auth-name">Your name or business</label>
            <input id="auth-name" autoComplete="name" required maxLength={150} value={values.name} onChange={set('name')} /></div>}
          <div className="field"><label htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" autoComplete="email" inputMode="email" required value={values.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="auth-password">Password</label>
            <input id="auth-password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : 1} maxLength={128} value={values.password} onChange={set('password')} />
            {register && <small>At least 8 characters.</small>}</div>
          {error && <p className="alert" role="alert">{error}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy && <LoaderCircle className="spin" size={18} aria-hidden="true" />}
            {busy ? 'One moment…' : register ? 'Save account' : 'Sign in'}
          </button>
        </form>
        <p className="auth-alt">{register ? 'Already have an account?' : 'No account yet?'} <button type="button" className="link-btn" onClick={switchMode}>{register ? 'Sign in' : 'Save this work as an account'}</button></p>
      </section>
      {register && <ul className="auth-points">
        {points.map(([Icon, heading, text]) => <li key={heading}><Icon size={18} aria-hidden="true" /><div><strong>{heading}</strong><span>{text}</span></div></li>)}
      </ul>}
    </div>
  </>;
}
