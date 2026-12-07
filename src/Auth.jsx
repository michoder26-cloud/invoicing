import { useState } from 'react';
import { FileText, ImagePlus, LoaderCircle, ReceiptText } from 'lucide-react';
import { api } from './api.js';
import { Logo } from './Logo.jsx';

const points = [
  [FileText, 'Type the job in Thai or English', 'Write the client, the work and the price. Billnote turns it into an invoice with totals and VAT.'],
  [ImagePlus, 'Your logo, stamp and signature', 'Upload them once. They are printed on every invoice.'],
  [ReceiptText, 'Know who still owes you', 'See every draft, sent, overdue and paid invoice in one list.'],
];

export function Auth({ onSignedIn }) {
  const [mode, setMode] = useState('login');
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
      onSignedIn(await api(register ? '/auth/register' : '/auth/login', { method: 'POST', body }));
    } catch (failure) { setError(failure.message); setBusy(false); }
  }

  return <div className="auth">
    <header className="auth-top"><Logo /></header>
    <main className="auth-main">
      <div className="auth-card">
        <h1>{register ? 'Create your account' : 'Sign in'}</h1>
        <p className="auth-sub">{register ? 'Free to use. Your invoices stay private to your account.' : 'Invoices for freelancers in Thailand.'}</p>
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
            {busy ? 'One moment…' : register ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="auth-alt">{register ? 'Already have an account?' : 'New to Billnote?'} <button type="button" className="link-btn" onClick={switchMode}>{register ? 'Sign in' : 'Create an account'}</button></p>
      </div>
      <ul className="auth-points">
        {points.map(([Icon, title, text]) => <li key={title}><Icon size={18} aria-hidden="true" /><div><strong>{title}</strong><span>{text}</span></div></li>)}
      </ul>
    </main>
  </div>;
}
