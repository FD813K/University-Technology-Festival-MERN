import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api/client';

export default function JudgeDashboard() {
  const [competitions, setCompetitions] = useState(null);
  const [scores, setScores] = useState({});
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/judge/competitions');
      setCompetitions(response.data.competitions);
      setNotice('');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (eventId, entryId, submit) => {
    setNotice('');
    try {
      const body = scores[entryId] || {};
      if (submit) {
        const storageKey = `judge-evaluation:${eventId}:${entryId}`;
        const request = JSON.stringify(['design', 'execution', 'impact'].map((key) => body[key]));
        const requestStorageKey = `${storageKey}:request`;
        const idempotencyStorageKey = `${storageKey}:idempotency`;
        let idempotencyKey = sessionStorage.getItem(idempotencyStorageKey);
        if (sessionStorage.getItem(requestStorageKey) !== request || !idempotencyKey) {
          idempotencyKey = crypto.randomUUID();
          sessionStorage.setItem(requestStorageKey, request);
          sessionStorage.setItem(idempotencyStorageKey, idempotencyKey);
        }
        await api.post(
          `/judge/events/${eventId}/entries/${entryId}/evaluation`,
          body,
          { headers: { 'Idempotency-Key': idempotencyKey } }
        );
        if (
          sessionStorage.getItem(requestStorageKey) === request &&
          sessionStorage.getItem(idempotencyStorageKey) === idempotencyKey
        ) {
          sessionStorage.removeItem(requestStorageKey);
          sessionStorage.removeItem(idempotencyStorageKey);
        }
      } else {
        await api.put(`/judge/events/${eventId}/entries/${entryId}/draft`, body);
      }
      await load();
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };

  if (!competitions) return <div className="loading-state">Loading judging assignments…</div>;

  return (
    <div className="page-stack mx-auto max-w-5xl">
      <div className="page-heading"><div><p className="eyebrow">Judge / Evaluations</p><h1>Assigned competitions</h1></div></div>
      {notice && <p className="notice notice-error">{notice}</p>}
      {competitions.map(({ event, teams }) => (
        <section className="card" key={event._id}>
          <h2>{event.code} · {event.title}</h2>
          {teams.map((team) => (
            <article className="mt-4 rounded-sm bg-ink-800 p-4" key={team.entryId}>
              <p>{team.teamName} · {team.qualification.qualified ? 'Eligible' : team.qualification.reason}</p>
              {team.current && <p className="text-sm text-zinc-400">Submitted: Design {team.current.design}, Execution {team.current.execution}, Impact {team.current.impact}</p>}
              {team.qualification.qualified && (
                <div className="mt-3 grid gap-2 sm:grid-cols-5">
                  {['design', 'execution', 'impact'].map((criterion) => (
                    <input
                      className="input"
                      key={criterion}
                      type="number"
                      min="0"
                      max="100"
                      placeholder={criterion}
                      value={scores[team.entryId]?.[criterion] ?? ''}
                      onChange={(e) => setScores((current) => ({
                        ...current,
                        [team.entryId]: {
                          ...current[team.entryId],
                          [criterion]: e.target.value === '' ? '' : Number(e.target.value),
                        },
                      }))}
                    />
                  ))}
                  <button type="button" className="btn btn-secondary" onClick={() => save(event._id, team.entryId, false)}>Save draft</button>
                  <button type="button" className="btn btn-primary" onClick={() => save(event._id, team.entryId, true)}>Submit scores</button>
                </div>
              )}
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}
