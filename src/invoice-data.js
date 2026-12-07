export const statusLabels = {
  draft: 'Draft',
  sent: 'Awaiting payment',
  paid: 'Paid',
  overdue: 'Overdue',
};

export function dateKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value) => String(value).padStart(2, '0')).join('-');
}

export function invoiceStatus(invoice) {
  return invoice.status === 'sent' && invoice.dueDate && invoice.dueDate < dateKey()
    ? 'overdue' : invoice.status;
}

export const money = (amount, currency) => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency, currencyDisplay: currency === 'THB' ? 'narrowSymbol' : 'symbol',
}).format(amount);

export const shortDate = (date) => date ? new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric',
}).format(new Date(date.length === 10 ? `${date}T12:00:00` : date)) : '—';
