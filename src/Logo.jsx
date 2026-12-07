export function Logo({ href }) {
  const mark = <>
    <svg className="logo-mark" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 2.5h10.5L20 7v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20V4a1.5 1.5 0 0 1 1-1.5Z" />
      <path className="logo-lines" d="M8 11h8M8 14.5h8M8 18h4.5" />
    </svg>
    <span>Billnote</span>
  </>;
  return href ? <a className="logo" href={href}>{mark}</a> : <span className="logo">{mark}</span>;
}
