const STYLES = {
  Draft: 'state-draft',
  Upcoming: 'state-upcoming',
  Open: 'state-open',
  Closed: 'state-closed',
};

export default function StateBadge({ state }) {
  return (
    <span
      className={`state-badge ${STYLES[state] || STYLES.Draft}`}
    >
      {state}
    </span>
  );
}
