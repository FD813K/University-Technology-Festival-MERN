import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api, { errorMessage } from '../api/client';
import { formatKarachiDisplay } from '../utils/karachiTime';

export default function Results() {
  const { code } = useParams();
  const [data, setData] = useState(null);
  const [version, setVersion] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/events/${code}/results${version ? `/${version}` : ''}`)
      .then((response) => {
        setData(response.data);
        setError('');
      })
      .catch((requestError) => setError(errorMessage(requestError)));
  }, [code, version]);

  if (error && !data) return <p className="notice notice-error">{error}</p>;
  if (!data) return <div className="loading-state">Loading results…</div>;

  return (
    <div className="page-stack mx-auto max-w-5xl">
      <div className="page-heading">
        <div><p className="eyebrow">Public / Results</p><h1>{data.event.code} · {data.event.title}</h1></div>
        <input className="input w-40" type="number" min="1" placeholder="Version" value={version} onChange={(e) => setVersion(e.target.value)} />
      </div>
      {error && <p className="notice notice-error">{error}</p>}
      <p className="text-sm text-zinc-400">Published version {data.ranking.version} · {formatKarachiDisplay(data.ranking.publishedAt)}</p>
      <div className="mt-4 space-y-3">
        {data.ranking.rankings.map((ranking) => (
          <article className="card" key={ranking.entryId}>
            <div className="flex justify-between">
              <h2>{ranking.rank ? `#${ranking.rank}` : 'Excluded'} · {ranking.teamName}</h2>
              {ranking.qualified && <strong>{ranking.display.total}</strong>}
            </div>
            {ranking.qualified ? (
              <p className="mt-2 text-sm text-zinc-400">
                Design {ranking.display.design} · Execution {ranking.display.execution} · Impact {ranking.display.impact}
              </p>
            ) : (
              <p className="notice notice-error mt-2">{ranking.reason}</p>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
