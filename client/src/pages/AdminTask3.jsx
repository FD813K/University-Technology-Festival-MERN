import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';
import { formatKarachiDisplay, karachiInputToISOString } from '../utils/karachiTime';

const currency = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

function formatPkr(amount) {
  const value = Number(amount);
  return Number.isFinite(value) ? `PKR ${currency.format(value)}` : '—';
}

function EmptyState({ children }) {
  return <p className="mt-4 rounded-lg border border-dashed border-[var(--line)] p-4 text-sm text-zinc-500">{children}</p>;
}

export default function AdminTask3() {
  const [venues, setVenues] = useState([]);
  const [payments, setPayments] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [reports, setReports] = useState([]);
  const [availableReports, setAvailableReports] = useState([]);
  const [organizers, setOrganizers] = useState([]);
  const [venue, setVenue] = useState({ code: '', name: '', seats: '' });
  const [venueEdits, setVenueEdits] = useState({});
  const [reason, setReason] = useState({});
  const [cancel, setCancel] = useState({ eventId: '', reason: '' });
  const [refund, setRefund] = useState({ entryId: '', transactionId: '', amount: '', reason: '' });
  const [history, setHistory] = useState({ entryId: '', reference: '' });
  const [historyData, setHistoryData] = useState(null);
  const [reportQuery, setReportQuery] = useState('');
  const [reportFilters, setReportFilters] = useState({ organizerId: '', eventId: '' });
  const [reportPage, setReportPage] = useState(1);
  const [reportLoading, setReportLoading] = useState(false);
  const [auditFilters, setAuditFilters] = useState({ event: '', action: '', actor: '', from: '', to: '' });
  const [auditRecords, setAuditRecords] = useState([]);
  const [auditPagination, setAuditPagination] = useState({ page: 1, limit: 25, total: 0, pages: 0 });
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [selectedAudit, setSelectedAudit] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [venueResponse, paymentResponse, appealResponse, reportResponse, userResponse] = await Promise.all([
        api.get('/admin/venues'),
        api.get('/admin/payments'),
        api.get('/admin/appeals'),
        api.get('/admin/reports'),
        api.get('/admin/users', { params: { role: 'organizer' } }),
      ]);
      setVenues(venueResponse.data.venues);
      setPayments(paymentResponse.data.payments);
      setAppeals(appealResponse.data.appeals);
      setReports(reportResponse.data.reports);
      setAvailableReports(reportResponse.data.reports);
      setOrganizers(userResponse.data.users);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadAudit = useCallback(async (page, filters) => {
    setAuditLoading(true);
    setAuditError('');
    try {
      const from = filters.from ? karachiInputToISOString(filters.from) : undefined;
      const to = filters.to ? karachiInputToISOString(filters.to) : undefined;
      if ((filters.from && !from) || (filters.to && !to)) {
        throw new Error('Enter valid Pakistan-time date and time filters.');
      }
      const response = await api.get('/admin/audit', {
        params: {
          event: filters.event.trim() || undefined,
          action: filters.action.trim() || undefined,
          actor: filters.actor.trim() || undefined,
          from,
          to,
          page,
          limit: 25,
        },
      });
      setAuditRecords(response.data.auditRecords);
      setAuditPagination(response.data.pagination);
      setSelectedAudit(null);
    } catch (error) {
      setAuditError(errorMessage(error));
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAudit(1, { event: '', action: '', actor: '', from: '', to: '' });
  }, [loadAudit]);

  const createVenue = async (event) => {
    event.preventDefault();
    try {
      await api.post('/admin/venues', { ...venue, seats: Number(venue.seats) });
      setVenue({ code: '', name: '', seats: '' });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const updateVenue = async (item) => {
    const values = venueEdits[item._id] || item;
    try {
      await api.put(`/admin/venues/${item._id}`, {
        code: values.code,
        name: values.name,
        seats: Number(values.seats),
      });
      setVenueEdits((current) => {
        const next = { ...current };
        delete next[item._id];
        return next;
      });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const applyReportFilters = async (event) => {
    event.preventDefault();
    setReportLoading(true);
    try {
      const response = await api.get('/admin/reports', {
        params: {
          organizerId: reportFilters.organizerId || undefined,
          eventId: reportFilters.eventId || undefined,
        },
      });
      setReports(response.data.reports);
      setReportPage(1);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setReportLoading(false);
    }
  };

  const clearReportFilters = async () => {
    setReportFilters({ organizerId: '', eventId: '' });
    setReportQuery('');
    setReportPage(1);
    setReportLoading(true);
    try {
      const response = await api.get('/admin/reports');
      setReports(response.data.reports);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setReportLoading(false);
    }
  };

  const viewAuditRecord = async (id) => {
    setAuditLoading(true);
    setAuditError('');
    try {
      const response = await api.get(`/admin/audit/${id}`);
      setSelectedAudit(response.data.auditRecord);
    } catch (error) {
      setAuditError(errorMessage(error));
    } finally {
      setAuditLoading(false);
    }
  };

  const paymentDecision = async (id, decision) => {
    try {
      await api.post(`/admin/payments/${id}/${decision}`, { reason: reason[id] });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const appealDecision = async (id, decision) => {
    try {
      await api.post(`/admin/appeals/${id}/${decision}`, {
        reason: reason[id],
        certifiedScore: decision === 'accept' ? Number(reason[`${id}-score`]) : undefined,
      });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const cancelEvent = async () => {
    try {
      await api.post(`/admin/events/${cancel.eventId}/cancel`, { reason: cancel.reason });
      setCancel({ eventId: '', reason: '' });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const settleRefund = async () => {
    try {
      await api.post(`/admin/entries/${refund.entryId}/refunds`, {
        transactionId: refund.transactionId,
        amount: Number(refund.amount),
        reason: refund.reason,
      });
      setRefund({ entryId: '', transactionId: '', amount: '', reason: '' });
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  const getHistory = async (event) => {
    event.preventDefault();
    try {
      const response = await api.get('/admin/history', {
        params: {
          entryId: history.entryId.trim() || undefined,
          reference: history.reference.trim() || undefined,
        },
      });
      setHistoryData(response.data);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
      setHistoryData(null);
    }
  };

  const sortedReports = [...reports].sort((a, b) => a.event.code.localeCompare(b.event.code));
  const filteredReports = sortedReports.filter((report) =>
    `${report.event.code} ${report.event.title}`.toLowerCase().includes(reportQuery.trim().toLowerCase())
  );
  const reportPageSize = 10;
  const reportPageCount = Math.max(1, Math.ceil(filteredReports.length / reportPageSize));
  const pagedReports = filteredReports.slice((reportPage - 1) * reportPageSize, reportPage * reportPageSize);
  const reportEventOptions = availableReports.filter((report) =>
    !reportFilters.organizerId || String(report.event.organizer) === reportFilters.organizerId
  );
  const reportTotals = reports.reduce((totals, report) => ({
    receipts: totals.receipts + Number(report.verifiedReceipts || 0),
    refunds: totals.refunds + Number(report.refundsPaid || 0),
    due: totals.due + Number(report.refundsOutstanding || 0),
    net: totals.net + Number(report.netCashRetained || 0),
  }), { receipts: 0, refunds: 0, due: 0, net: 0 });
  const historyInvoice = historyData?.invoice;

  return (
    <div className="page-stack mx-auto max-w-6xl">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Administrator / Festival operations</p>
          <h1 className="page-title">Festival Operations</h1>
          <p className="mt-2 text-sm text-zinc-400">Manage venues, payment reviews, rulings and festival finances.</p>
        </div>
      </div>
      {notice && <p className="notice notice-error" role="alert">{notice}</p>}

      <nav aria-label="Festival operations sections" className="flex flex-wrap gap-2">
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#venues">Venues</a>
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#payments">Payments</a>
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#appeals">Appeals</a>
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#controls">Event controls</a>
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#history">History</a>
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#audit">Audit trail</a>
        <a className="btn btn-secondary px-3 py-2 text-sm" href="#reports">Financial reports</a>
      </nav>

      <section id="venues" className="card scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold">Venue management</h2>
            <p className="mt-1 text-sm text-zinc-400">Create venues and review their capacity.</p>
          </div>
          <span className="section-kicker">{venues.length} venues</span>
        </div>
        <form className="grid gap-2 sm:grid-cols-4" onSubmit={createVenue}>
          <input className="input" required aria-label="Venue code" placeholder="Venue code" value={venue.code} onChange={(e) => setVenue({ ...venue, code: e.target.value })} />
          <input className="input" required aria-label="Venue name" placeholder="Venue name" value={venue.name} onChange={(e) => setVenue({ ...venue, name: e.target.value })} />
          <input className="input" required aria-label="Seats" type="number" min="1" placeholder="Seats" value={venue.seats} onChange={(e) => setVenue({ ...venue, seats: e.target.value })} />
          <button className="btn btn-primary" type="submit">Create venue</button>
        </form>
        {venues.length === 0 ? (
          <EmptyState>No venues have been created yet.</EmptyState>
        ) : (
          <div className="data-table-wrap mt-4">
            <table className="data-table min-w-[940px]">
              <thead><tr><th className="th">Code</th><th className="th">Venue</th><th className="th">Seats</th><th className="th">Active allocations</th><th className="th">Action</th></tr></thead>
              <tbody>
                {[...venues].sort((a, b) => a.code.localeCompare(b.code)).map((item) => (
                  <tr key={item._id || item.code}>
                    <td className="td">
                      <input className="input min-w-24" aria-label={`Code for ${item.code}`} value={(venueEdits[item._id] || item).code} onChange={(e) => setVenueEdits((current) => ({ ...current, [item._id]: { ...(current[item._id] || item), code: e.target.value } }))} />
                    </td>
                    <td className="td">
                      <input className="input min-w-40" aria-label={`Name for ${item.code}`} value={(venueEdits[item._id] || item).name} onChange={(e) => setVenueEdits((current) => ({ ...current, [item._id]: { ...(current[item._id] || item), name: e.target.value } }))} />
                    </td>
                    <td className="td">
                      <input className="input w-24" aria-label={`Seats for ${item.code}`} type="number" min="1" step="1" value={(venueEdits[item._id] || item).seats} onChange={(e) => setVenueEdits((current) => ({ ...current, [item._id]: { ...(current[item._id] || item), seats: e.target.value } }))} />
                    </td>
                    <td className="td">
                      {item.allocations?.length
                        ? item.allocations.map((allocation) => (
                          <p key={`${allocation.eventCode}-${allocation.version}`} className="mb-1 text-xs">
                            {allocation.eventCode} · {allocation.day} · {formatKarachiDisplay(allocation.start)}–{formatKarachiDisplay(allocation.end)}
                            {' '}· {allocation.requiredSeats} seats
                          </p>
                        ))
                        : <span className="text-sm text-zinc-500">No active allocations</span>}
                    </td>
                    <td className="td">
                      <button type="button" className="btn btn-secondary" onClick={() => updateVenue(item)}>Save venue</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section id="payments" className="card scroll-mt-24">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">Pending payments</h2>
            <span className="section-kicker">{payments.length} pending</span>
          </div>
          {payments.length === 0 ? <EmptyState>No payment submissions are awaiting review.</EmptyState> : payments.map((payment) => (
            <article className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4" key={payment._id}>
              <p className="section-kicker">{payment.entry?.eventCode || 'Event entry'}</p>
              <h3 className="mt-1 font-semibold">Reference: {payment.reference || '—'}</h3>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-zinc-500">Submitted</dt><dd className="font-semibold">{formatPkr(payment.amount)}</dd></div>
                <div><dt className="text-zinc-500">Balance</dt><dd className="font-semibold">{formatPkr(payment.invoice?.balance)}</dd></div>
              </dl>
              <input className="input mt-3" aria-label="Rejection reason" placeholder="Reason if rejecting" value={reason[payment._id] || ''} onChange={(e) => setReason({ ...reason, [payment._id]: e.target.value })} />
              <div className="action-row mt-3">
                <button type="button" className="btn btn-primary" onClick={() => paymentDecision(payment._id, 'verify')}>Verify</button>
                <button type="button" className="btn btn-secondary" disabled={!String(reason[payment._id] || '').trim()} onClick={() => paymentDecision(payment._id, 'reject')}>Reject</button>
              </div>
            </article>
          ))}
        </section>

        <section id="appeals" className="card scroll-mt-24">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">Pending appeals</h2>
            <span className="section-kicker">{appeals.length} pending</span>
          </div>
          {appeals.length === 0 ? <EmptyState>No appeals are awaiting a ruling.</EmptyState> : appeals.map((appeal) => {
            const rulingReason = String(reason[appeal._id] || '').trim();
            const scoreValue = reason[`${appeal._id}-score`];
            const certifiedScore = Number(scoreValue);
            const canAccept = Boolean(rulingReason) &&
              scoreValue !== '' &&
              Number.isInteger(certifiedScore) &&
              certifiedScore >= 0 &&
              certifiedScore <= 100;
            return (
              <article className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4" key={appeal._id}>
                <p className="section-kicker">{appeal.event?.code || appeal.entry?.eventCode} · {appeal.criterion}</p>
                <h3 className="mt-1 font-semibold">{appeal.event?.title || 'Score appeal'}</h3>
                <p className="mt-2 text-sm text-zinc-500">{appeal.grounds}</p>
                <input className="input mt-3" aria-label="Ruling reason" placeholder="Ruling reason" value={reason[appeal._id] || ''} onChange={(e) => setReason({ ...reason, [appeal._id]: e.target.value })} />
                <input className="input mt-2" aria-label="Certified score" type="number" min="0" max="100" step="1" placeholder="Certified score (accept only)" value={scoreValue || ''} onChange={(e) => setReason({ ...reason, [`${appeal._id}-score`]: e.target.value })} />
                <div className="action-row mt-3">
                  <button type="button" className="btn btn-primary" disabled={!canAccept} onClick={() => appealDecision(appeal._id, 'accept')}>Accept</button>
                  <button type="button" className="btn btn-secondary" disabled={!rulingReason} onClick={() => appealDecision(appeal._id, 'reject')}>Reject</button>
                </div>
              </article>
            );
          })}
        </section>
      </div>

      <div id="controls" className="grid scroll-mt-24 gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-display text-xl font-semibold">Cancel event</h2>
          <p className="mt-1 text-sm text-zinc-400">Cancellation is permanent and releases the event’s active commitments.</p>
          <div className="mt-3 grid gap-2">
            <select className="input" aria-label="Event to cancel" value={cancel.eventId} onChange={(e) => setCancel({ ...cancel, eventId: e.target.value })}>
              <option value="">Select an event</option>
              {sortedReports.map((report) => <option value={report.event.id} key={report.event.id}>{report.event.code} · {report.event.title}</option>)}
            </select>
            <input className="input" aria-label="Cancellation reason" placeholder="Reason" value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
            <button type="button" className="btn btn-secondary self-start" disabled={!cancel.eventId || !cancel.reason.trim()} onClick={cancelEvent}>Cancel selected event</button>
          </div>
        </section>

        <section className="card">
          <h2 className="font-display text-xl font-semibold">Settle refund installment</h2>
          <p className="mt-1 text-sm text-zinc-400">Use a unique transaction ID for each installment.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input className="input" aria-label="Entry ID" placeholder="Entry ID" value={refund.entryId} onChange={(e) => setRefund({ ...refund, entryId: e.target.value })} />
            <input className="input" aria-label="Transaction ID" placeholder="Transaction ID" value={refund.transactionId} onChange={(e) => setRefund({ ...refund, transactionId: e.target.value })} />
            <input className="input" aria-label="Refund amount" type="number" min="1" step="1" placeholder="Amount (PKR)" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} />
            <input className="input" aria-label="Refund reason" placeholder="Reason" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
          </div>
          <button
            type="button"
            className="btn btn-secondary mt-3"
            disabled={
              !refund.entryId.trim() ||
              !refund.transactionId.trim() ||
              !refund.reason.trim() ||
              !Number.isInteger(Number(refund.amount)) ||
              Number(refund.amount) <= 0
            }
            onClick={settleRefund}
          >
            Settle refund
          </button>
        </section>
      </div>

      <section id="history" className="card scroll-mt-24">
        <h2 className="font-display text-xl font-semibold">Financial history</h2>
        <p className="mt-1 text-sm text-zinc-400">Look up an invoice by entry ID or payment reference.</p>
        <form className="mt-3 grid gap-2 sm:grid-cols-3" onSubmit={getHistory}>
          <input className="input" aria-label="Entry ID lookup" placeholder="Entry ID" value={history.entryId} onChange={(e) => setHistory({ ...history, entryId: e.target.value })} />
          <input className="input" aria-label="Payment reference lookup" placeholder="Payment reference" value={history.reference} onChange={(e) => setHistory({ ...history, reference: e.target.value })} />
          <button className="btn btn-secondary" type="submit" disabled={!history.entryId.trim() && !history.reference.trim()}>Retrieve history</button>
        </form>
        {historyData && (
          <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4">
            <h3 className="font-semibold">{historyData.entry?.eventCode || 'Entry'} · {historyData.entry?.status || 'Status unavailable'}</h3>
            <dl className="mt-3 grid gap-2 sm:grid-cols-3">
              <div><dt className="text-xs text-zinc-500">Original fee</dt><dd>{formatPkr(historyInvoice?.originalFee)}</dd></div>
              <div><dt className="text-xs text-zinc-500">Charge</dt><dd>{formatPkr(historyInvoice?.charge)}</dd></div>
              <div><dt className="text-xs text-zinc-500">Verified amount</dt><dd>{formatPkr(historyInvoice?.verifiedAmount)}</dd></div>
              <div><dt className="text-xs text-zinc-500">Balance</dt><dd>{formatPkr(historyInvoice?.balance)}</dd></div>
              <div><dt className="text-xs text-zinc-500">Refund entitlement</dt><dd>{formatPkr(historyInvoice?.refundEntitlement)}</dd></div>
              <div><dt className="text-xs text-zinc-500">Refunds paid</dt><dd>{formatPkr(historyInvoice?.refundPaid)}</dd></div>
            </dl>
            <h4 className="mt-4 font-semibold">Payment submissions</h4>
            {historyData.payments?.length ? historyData.payments.map((item) => (
              <p className="mt-2 rounded-lg bg-white p-3 text-sm" key={item._id}>
                {item.reference} · {item.status} · {formatPkr(item.amount)}{item.reason ? ` · ${item.reason}` : ''}
              </p>
            )) : <p className="mt-1 text-sm text-zinc-500">No payment submissions.</p>}
            <h4 className="mt-4 font-semibold">Refund installments</h4>
            {historyData.refunds?.length ? historyData.refunds.map((item) => (
              <p className="mt-2 rounded-lg bg-white p-3 text-sm" key={item._id}>
                {item.transactionId} · {formatPkr(item.amount)}{item.reason ? ` · ${item.reason}` : ''}
              </p>
            )) : <p className="mt-1 text-sm text-zinc-500">No refund installments.</p>}
          </div>
        )}
      </section>

      <section id="audit" className="card scroll-mt-24">
        <div className="mb-4">
          <h2 className="font-display text-xl font-semibold">Administrator audit trail</h2>
          <p className="mt-1 text-sm text-zinc-400">Immutable record of administrative and event operations, in festival time.</p>
        </div>
        <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => {
          event.preventDefault();
          loadAudit(1, auditFilters);
        }}>
          <input className="input" aria-label="Audit event code" placeholder="Event code" value={auditFilters.event} onChange={(e) => setAuditFilters({ ...auditFilters, event: e.target.value })} />
          <input className="input" aria-label="Audit action" placeholder="Exact action" value={auditFilters.action} onChange={(e) => setAuditFilters({ ...auditFilters, action: e.target.value })} />
          <input className="input" aria-label="Audit actor" placeholder="Actor name, email or System" value={auditFilters.actor} onChange={(e) => setAuditFilters({ ...auditFilters, actor: e.target.value })} />
          <label className="text-xs text-zinc-500">From (PKT)<input className="input mt-1" type="datetime-local" value={auditFilters.from} onChange={(e) => setAuditFilters({ ...auditFilters, from: e.target.value })} /></label>
          <label className="text-xs text-zinc-500">To (PKT)<input className="input mt-1" type="datetime-local" value={auditFilters.to} onChange={(e) => setAuditFilters({ ...auditFilters, to: e.target.value })} /></label>
          <button type="submit" className="btn btn-primary self-end" disabled={auditLoading}>Apply filters</button>
        </form>
        {auditError && <p className="notice notice-error mt-3" role="alert">{auditError}</p>}
        {auditLoading ? <p className="mt-4 text-sm text-zinc-500">Loading audit records…</p> :
          auditRecords.length === 0 ? <EmptyState>No audit records match these filters.</EmptyState> : (
            <div className="data-table-wrap mt-4">
              <table className="data-table min-w-[900px]">
                <thead><tr><th className="th">Festival time</th><th className="th">Event</th><th className="th">Action</th><th className="th">Actor</th><th className="th">Details</th></tr></thead>
                <tbody>{auditRecords.map((record) => (
                  <tr key={record.id}>
                    <td className="td whitespace-nowrap">{formatKarachiDisplay(record.festivalTime)}</td>
                    <td className="td">{record.eventCode || '—'}</td>
                    <td className="td">{record.action}</td>
                    <td className="td">{record.actor}</td>
                    <td className="td"><button type="button" className="btn btn-secondary" onClick={() => viewAuditRecord(record.id)}>View details</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        {auditPagination.pages > 1 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-sm text-zinc-500">Page {auditPagination.page} of {auditPagination.pages} · {auditPagination.total} records</span>
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary" disabled={auditLoading || auditPagination.page <= 1} onClick={() => loadAudit(auditPagination.page - 1, auditFilters)}>Previous</button>
              <button type="button" className="btn btn-secondary" disabled={auditLoading || auditPagination.page >= auditPagination.pages} onClick={() => loadAudit(auditPagination.page + 1, auditFilters)}>Next</button>
            </div>
          </div>
        )}
        {selectedAudit && (
          <article className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h3 className="font-semibold">{selectedAudit.eventCode || 'Festival'} · {selectedAudit.action}</h3>
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedAudit(null)}>Close details</button>
            </div>
            <p className="mt-1 text-sm text-zinc-500">{selectedAudit.actor} · {formatKarachiDisplay(selectedAudit.festivalTime)}</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div><h4 className="font-semibold">Before</h4><pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-xs">{JSON.stringify(selectedAudit.before ?? null, null, 2)}</pre></div>
              <div><h4 className="font-semibold">After</h4><pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-xs">{JSON.stringify(selectedAudit.after ?? null, null, 2)}</pre></div>
            </div>
          </article>
        )}
      </section>

      <section id="reports" className="card scroll-mt-24">
        <div className="mb-4">
          <h2 className="font-display text-xl font-semibold">Financial reports</h2>
          <p className="mt-1 text-sm text-zinc-400">Net retained is verified receipts minus refunds paid; outstanding refunds are separate.</p>
        </div>
        <div className="stat-grid mb-5">
          {[
            ['Verified receipts', reportTotals.receipts],
            ['Refunds paid', reportTotals.refunds],
            ['Refunds outstanding', reportTotals.due],
            ['Net cash retained', reportTotals.net],
          ].map(([label, amount]) => (
            <div className="stat-tile" key={label}>
              <span className="stat-label">{label}</span>
              <span className="font-display text-xl font-semibold">{formatPkr(amount)}</span>
            </div>
          ))}
        </div>
        <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" onSubmit={applyReportFilters}>
          <select className="input" aria-label="Filter reports by organizer" value={reportFilters.organizerId} onChange={(e) => {
            setReportFilters({ organizerId: e.target.value, eventId: '' });
            setReportPage(1);
          }}>
            <option value="">All organizers</option>
            {organizers.map((organizer) => <option value={organizer.id} key={organizer.id}>{organizer.name}</option>)}
          </select>
          <select className="input" aria-label="Filter reports by event" value={reportFilters.eventId} onChange={(e) => {
            setReportFilters({ ...reportFilters, eventId: e.target.value });
            setReportPage(1);
          }}>
            <option value="">All events</option>
            {reportEventOptions.map((report) => <option value={report.event.id} key={report.event.id}>{report.event.code} · {report.event.title}</option>)}
          </select>
          <button type="submit" className="btn btn-primary" disabled={reportLoading}>{reportLoading ? 'Loading…' : 'Apply filters'}</button>
          <button type="button" className="btn btn-secondary" disabled={reportLoading} onClick={clearReportFilters}>Clear filters</button>
        </form>
        <input className="input mt-3 max-w-sm" aria-label="Search financial reports" type="search" placeholder="Search event code or title" value={reportQuery} onChange={(e) => {
          setReportQuery(e.target.value);
          setReportPage(1);
        }} />
        {reportLoading ? (
          <p className="mt-4 text-sm text-zinc-500">Loading financial reports…</p>
        ) : filteredReports.length === 0 ? (
          <EmptyState>{reports.length ? 'No reports match that search.' : 'No financial reports are available yet.'}</EmptyState>
        ) : (
          <div className="data-table-wrap mt-4">
            <table className="data-table min-w-[1040px]">
              <thead>
                <tr>
                  <th className="th">Event</th>
                  <th className="th">Entries by status</th>
                  <th className="th text-right">Verified payments</th>
                  <th className="th text-right">Receipts</th>
                  <th className="th text-right">Refunds paid</th>
                  <th className="th text-right">Refunds due</th>
                  <th className="th text-right">Net retained</th>
                </tr>
              </thead>
              <tbody>
                {pagedReports.map((report) => (
                  <tr key={report.event.id}>
                    <td className="td min-w-[200px]"><strong className="block">{report.event.code}</strong><span className="text-sm text-zinc-500">{report.event.title}</span></td>
                    <td className="td">
                      {Object.entries(report.entryCounts || {}).length
                        ? Object.entries(report.entryCounts || {}).map(([status, count]) => (
                          <span className="mr-3 whitespace-nowrap" key={status}>{status.replace(/_/g, ' ')}: {Number(count).toLocaleString('en-PK')}</span>
                        ))
                        : 'No entries'}
                    </td>
                    <td className="td text-right">{Number(report.verifiedPaymentCount || 0).toLocaleString('en-PK')}</td>
                    <td className="td whitespace-nowrap text-right">{formatPkr(report.verifiedReceipts)}</td>
                    <td className="td whitespace-nowrap text-right">{formatPkr(report.refundsPaid)}</td>
                    <td className="td whitespace-nowrap text-right">{formatPkr(report.refundsOutstanding)}</td>
                    <td className="td whitespace-nowrap text-right font-semibold">{formatPkr(report.netCashRetained)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filteredReports.length > reportPageSize && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-sm text-zinc-500">Page {reportPage} of {reportPageCount} · {filteredReports.length} reports</span>
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary" disabled={reportPage <= 1} onClick={() => setReportPage((page) => page - 1)}>Previous</button>
              <button type="button" className="btn btn-secondary" disabled={reportPage >= reportPageCount} onClick={() => setReportPage((page) => page + 1)}>Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
