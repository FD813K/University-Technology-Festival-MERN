import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';

export default function ParticipantStatements() {
  const [statements, setStatements] = useState(null);
  const [reference, setReference] = useState({});
  const [appeal, setAppeal] = useState({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/participant/statements');
      setStatements(response.data.statements);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pay = async (entryId) => {
    setBusy(entryId);
    setNotice('');
    try {
      const normalizedReference = String(reference[entryId] || '').trim().toLowerCase();
      await api.post(
        `/participant/entries/${entryId}/payments`,
        { reference: reference[entryId] },
        { headers: { 'Idempotency-Key': `payment-${entryId}-${normalizedReference}` } }
      );
      setReference((current) => ({ ...current, [entryId]: '' }));
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy('');
    }
  };

  const challenge = async (entry) => {
    const value = appeal[entry._id] || {};
    setBusy(entry._id);
    setNotice('');
    try {
      await api.post(`/participant/events/${entry.eventCode}/entries/${entry._id}/appeal`, {
        criterion: value.criterion,
        grounds: value.grounds,
      });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy('');
    }
  };

  if (!statements) return <div className="loading-state">Loading statements…</div>;

  return (
    <div className="page-stack mx-auto max-w-5xl">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Participant / Statements</p>
          <h1>Invoices and refunds</h1>
        </div>
      </div>
      {notice && <p className="notice notice-error">{notice}</p>}
      {statements.length === 0 ? (
        <p className="empty-state">No entry statements yet.</p>
      ) : (
        <div className="space-y-4">
          {statements.map(({ entry, invoice, payments, refunds, financialDataMissing }) => (
            <article className="card" key={entry._id}>
              <div className="section-heading">
                <div>
                  <span className="event-code">{entry.eventCode}</span>
                  <h2 className="mt-2">{entry.eventTitleSnapshot}</h2>
                  <p className="text-sm text-zinc-400">{entry.status} · {entry.members.map((member) => member.name).join(', ')}</p>
                </div>
              </div>
              {invoice ? (
                <dl className="details-list mt-4">
                  <div><dt>Original fee</dt><dd>PKR {invoice.originalFee}</dd></div>
                  <div><dt>Discount</dt><dd>{invoice.discountPercent}%</dd></div>
                  <div><dt>Charge</dt><dd>PKR {invoice.charge}</dd></div>
                  <div><dt>Verified amount</dt><dd>PKR {invoice.verifiedAmount}</dd></div>
                  <div><dt>Balance</dt><dd>PKR {invoice.balance}</dd></div>
                  <div><dt>Refund entitlement</dt><dd>PKR {invoice.refundEntitlement}</dd></div>
                  <div><dt>Refund paid</dt><dd>PKR {invoice.refundPaid}</dd></div>
                  <div><dt>Refund due</dt><dd>PKR {Math.max(0, invoice.refundEntitlement - invoice.refundPaid)}</dd></div>
                </dl>
              ) : (
                <p className="notice mt-4">
                  {financialDataMissing
                    ? 'Historical financial data is incomplete. An invoice was not inferred because its original fee or confirmation time is missing.'
                    : 'This entry has no invoice yet.'}
                </p>
              )}
              {invoice?.status === 'pending' && invoice.balance > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <input
                    className="input min-w-48 flex-1"
                    placeholder="Payment reference"
                    value={reference[entry._id] || ''}
                    onChange={(event) => setReference((current) => ({ ...current, [entry._id]: event.target.value }))}
                  />
                  <button type="button" className="btn btn-primary" disabled={busy === entry._id} onClick={() => pay(entry._id)}>
                    Submit simulated payment
                  </button>
                </div>
              )}
              <p className="mt-4 text-sm text-zinc-400">
                Payments: {payments.map((item) => `${item.reference} (${item.status})`).join(', ') || 'None'}
              </p>
              <p className="text-sm text-zinc-400">
                Refund installments: {refunds.map((item) => `${item.transactionId}: PKR ${item.amount}`).join(', ') || 'None'}
              </p>
              {entry.status === 'confirmed' && (
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  <select
                    className="input"
                    value={appeal[entry._id]?.criterion || ''}
                    onChange={(event) => setAppeal((current) => ({
                      ...current,
                      [entry._id]: { ...current[entry._id], criterion: event.target.value },
                    }))}
                  >
                    <option value="">Criterion to challenge</option>
                    <option value="design">Design</option>
                    <option value="execution">Execution</option>
                    <option value="impact">Impact</option>
                  </select>
                  <input
                    className="input sm:col-span-2"
                    placeholder="Written grounds"
                    value={appeal[entry._id]?.grounds || ''}
                    onChange={(event) => setAppeal((current) => ({
                      ...current,
                      [entry._id]: { ...current[entry._id], grounds: event.target.value },
                    }))}
                  />
                  <button type="button" className="btn btn-secondary" disabled={busy === entry._id} onClick={() => challenge(entry)}>
                    Submit appeal
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
