import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';

export default function AdminTask3() {
  const [venues, setVenues] = useState([]);
  const [payments, setPayments] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [reports, setReports] = useState([]);
  const [venue, setVenue] = useState({ code: '', name: '', seats: '' });
  const [reason, setReason] = useState({});
  const [cancel, setCancel] = useState({ eventId: '', reason: '' });
  const [refund, setRefund] = useState({ entryId: '', transactionId: '', amount: '', reason: '' });
  const [history, setHistory] = useState({ entryId: '', reference: '' });
  const [historyData, setHistoryData] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [venueResponse, paymentResponse, appealResponse, reportResponse] = await Promise.all([
        api.get('/admin/venues'),
        api.get('/admin/payments'),
        api.get('/admin/appeals'),
        api.get('/admin/reports'),
      ]);
      setVenues(venueResponse.data.venues);
      setPayments(paymentResponse.data.payments);
      setAppeals(appealResponse.data.appeals);
      setReports(reportResponse.data.reports);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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

  const getHistory = async () => {
    try {
      const response = await api.get('/admin/history', {
        params: {
          entryId: history.entryId || undefined,
          reference: history.reference || undefined,
        },
      });
      setHistoryData(response.data);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  return (
    <div className="page-stack mx-auto max-w-6xl">
      <div className="page-heading"><div><p className="eyebrow">Administrator / Task 3</p><h1>Venues, finance and rulings</h1></div></div>
      {notice && <p className="notice notice-error">{notice}</p>}
      <section className="card">
        <h2>Venues</h2>
        <form className="mt-3 grid gap-2 sm:grid-cols-4" onSubmit={createVenue}>
          <input className="input" required placeholder="Code" value={venue.code} onChange={(e) => setVenue({ ...venue, code: e.target.value })} />
          <input className="input" required placeholder="Name" value={venue.name} onChange={(e) => setVenue({ ...venue, name: e.target.value })} />
          <input className="input" required type="number" min="1" placeholder="Seats" value={venue.seats} onChange={(e) => setVenue({ ...venue, seats: e.target.value })} />
          <button className="btn btn-primary" type="submit">Create venue</button>
        </form>
        <p className="mt-3 text-sm text-zinc-400">{venues.map((item) => `${item.code} · ${item.name} · ${item.seats}`).join(' | ')}</p>
      </section>
      <section className="card">
        <h2>Pending payments</h2>
        {payments.map((payment) => (
          <div className="mt-3 rounded-sm bg-ink-800 p-3" key={payment._id}>
            <p>{payment.reference} · PKR {payment.amount}</p>
            <input className="input mt-2" placeholder="Rejection reason" value={reason[payment._id] || ''} onChange={(e) => setReason({ ...reason, [payment._id]: e.target.value })} />
            <div className="mt-2 flex gap-2"><button className="btn btn-primary" onClick={() => paymentDecision(payment._id, 'verify')}>Verify</button><button className="btn btn-secondary" onClick={() => paymentDecision(payment._id, 'reject')}>Reject</button></div>
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Pending appeals</h2>
        {appeals.map((appeal) => (
          <div className="mt-3 rounded-sm bg-ink-800 p-3" key={appeal._id}>
            <p>{appeal.event?.code} · {appeal.criterion} · {appeal.grounds}</p>
            <input className="input mt-2" placeholder="Ruling reason" value={reason[appeal._id] || ''} onChange={(e) => setReason({ ...reason, [appeal._id]: e.target.value })} />
            <input className="input mt-2" type="number" min="0" max="100" placeholder="Certified whole score" value={reason[`${appeal._id}-score`] || ''} onChange={(e) => setReason({ ...reason, [`${appeal._id}-score`]: e.target.value })} />
            <div className="mt-2 flex gap-2"><button className="btn btn-primary" onClick={() => appealDecision(appeal._id, 'accept')}>Accept</button><button className="btn btn-secondary" onClick={() => appealDecision(appeal._id, 'reject')}>Reject</button></div>
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Cancel event</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input className="input" placeholder="Event ID" value={cancel.eventId} onChange={(e) => setCancel({ ...cancel, eventId: e.target.value })} />
          <input className="input" placeholder="Reason" value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
          <button className="btn btn-secondary" onClick={cancelEvent}>Cancel event</button>
        </div>
      </section>
      <section className="card">
        <h2>Settle refund installment</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <input className="input" placeholder="Entry ID" value={refund.entryId} onChange={(e) => setRefund({ ...refund, entryId: e.target.value })} />
          <input className="input" placeholder="Transaction ID" value={refund.transactionId} onChange={(e) => setRefund({ ...refund, transactionId: e.target.value })} />
          <input className="input" type="number" min="1" placeholder="Amount" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} />
          <input className="input" placeholder="Reason" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
        </div>
        <button className="btn btn-secondary mt-3" onClick={settleRefund}>Settle refund</button>
      </section>
      <section className="card">
        <h2>History lookup</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input className="input" placeholder="Entry ID" value={history.entryId} onChange={(e) => setHistory({ ...history, entryId: e.target.value })} />
          <input className="input" placeholder="Payment reference" value={history.reference} onChange={(e) => setHistory({ ...history, reference: e.target.value })} />
          <button className="btn btn-secondary" onClick={getHistory}>Retrieve</button>
        </div>
        {historyData && <pre className="mt-3 whitespace-pre-wrap text-xs">{JSON.stringify(historyData, null, 2)}</pre>}
      </section>
      <section className="card">
        <h2>Financial reports</h2>
        {reports.map((report) => (
          <div className="mt-3 rounded-sm bg-ink-800 p-3" key={report.event.id}>
            <p>{report.event.code} · Verified PKR {report.verifiedReceipts} · Refunds PKR {report.refundsPaid} · Outstanding PKR {report.refundsOutstanding} · Net PKR {report.netCashRetained}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
