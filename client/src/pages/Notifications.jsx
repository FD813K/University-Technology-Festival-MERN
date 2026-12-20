import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';
import { formatKarachiDisplay } from '../utils/karachiTime';

export default function Notifications() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const response = await api.get('/participant/notifications');
      setData(response.data);
      setError('');
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const markRead = async (id) => {
    try {
      await api.put(`/participant/notifications/${id}/read`);
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const markAllRead = async () => {
    try {
      await api.put('/participant/notifications/read-all');
      await refresh();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  if (error && !data) return <p className="notice notice-error mx-auto mt-10 max-w-2xl">{error}</p>;
  if (!data) return <div className="loading-state">Loading notifications…</div>;

  return (
    <div className="page-stack mx-auto max-w-4xl">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Participant / Updates</p>
          <h1>Notifications</h1>
          <p className="mt-1 text-sm text-zinc-400">{data.unreadCount} unread notices</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={markAllRead} disabled={!data.unreadCount}>
          Mark all read
        </button>
      </div>
      {error && <p className="notice notice-error">{error}</p>}
      {data.notifications.length === 0 ? (
        <p className="empty-state">You have no notices yet.</p>
      ) : (
        <ul className="space-y-3">
          {data.notifications.map((notice) => (
            <li key={notice._id} className={`card ${notice.readAt ? 'opacity-70' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm leading-6">{notice.message}</p>
                  <p className="mt-2 text-xs text-zinc-500">
                    {formatKarachiDisplay(notice.occurredAt)}
                    {notice.eventCode ? ` · ${notice.eventCode}` : ''}
                  </p>
                </div>
                {!notice.readAt && (
                  <button type="button" className="btn btn-secondary" onClick={() => markRead(notice._id)}>
                    Mark read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
