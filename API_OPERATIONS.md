# API Operations Used by the Application

The React application uses the Express API at `/api` in a same-origin deployment or at `VITE_API_BASE_URL` in a separately hosted deployment. Authenticated requests carry `Authorization: Bearer <JWT>`.

## Public

| Method | Operation | Purpose |
|---|---|---|
| `POST /api/auth/register` | Register participant | Create a participant account. |
| `POST /api/auth/login` | Sign in | Obtain a JWT. |
| `GET /api/auth/me` | Current account | Read the authenticated account. |
| `POST /api/auth/logout` | Sign out | Revoke the current account's existing tokens. |
| `GET /api/festival` | Festival summary | Read festival dates, clock, deadlines and public totals. |
| `GET /api/events` | Event catalog | Filter by search, format, state, day, venue code, fee or closing. |
| `GET /api/events/:code` | Event details | Read schedule, capacity, vacancies, queue and participant status. |
| `GET /api/events/:code/results` | Current results | Read the latest immutable competition ranking. |
| `GET /api/events/:code/results/:version` | Versioned results | Read a selected immutable ranking version. |

## Participant

| Method | Operation | Purpose |
|---|---|---|
| `GET /api/participant/dashboard` | Participant dashboard | Read identity, allowance, entries, teams, notices and open events with authoritative structured allocation fields; unscheduled events have no invented date, time or venue. |
| `PUT /api/participant/profile` | Update profile | Update the participant's profile details. |
| `GET /api/participant/statements` | Statements | Read entry invoices, payments, refunds and withdrawal history. |
| `POST /api/participant/entries/:entryId/payments` | Submit payment | Submit one simulated payment for the outstanding balance. Send `Idempotency-Key`. |
| `POST /api/participant/events/:code/entries/:entryId/appeal` | Submit appeal | Challenge one criterion for a ranked team; only the recorded captain can submit. |
| `POST /api/participant/events/:code/register` | Submit entry | Submit a workshop or team entry. |
| `GET /api/participant/teams` | Team data | Read teams and invitation history. |
| `POST /api/participant/events/:code/teams` | Form team | Create a team and become captain. |
| `POST /api/participant/events/:code/teams/:teamId/invitations` | Invite participant | Invite by registered email. |
| `POST /api/participant/invitations/:id/:decision` | Decide invitation | Accept, decline or revoke as authorized. |
| `DELETE /api/participant/teams/:id/membership` | Leave team | Leave an unlocked roster. |
| `PUT /api/participant/teams/:id/captain` | Transfer captain | Transfer leadership to an accepted member. |
| `POST /api/participant/entries/:entryId/withdraw` | Withdraw entry | Withdraw a workshop entry or team entry as its recorded captain. |
| `GET /api/participant/notifications` | Notices | Read persisted notices and unread count. |
| `PUT /api/participant/notifications/:id/read` | Mark notice read | Persist read status. |
| `PUT /api/participant/notifications/read-all` | Mark all read | Persist read status for all notices. |

## Organizer

| Method | Operation | Purpose |
|---|---|---|
| `GET /api/organizer/events` | Owned events | Read organizer-owned events and current allocation state. |
| `POST /api/organizer/events` | Create event | Create an event owned by the authenticated organizer. |
| `PUT /api/organizer/events/:id` | Update event | Update an owned event while its business rules allow changes. |
| `DELETE /api/organizer/events/:id` | Delete draft | Delete an owned draft that has no registrations. |
| `POST /api/organizer/events/:id/publish` | Publish event | Publish an owned event after validation. |
| `POST /api/organizer/events/:id/unpublish` | Unpublish event | Unpublish an owned event when its state allows it. |
| `GET /api/organizer/events/:id/entries` | Event entries | Read capacity, claims, rosters and blocking members. |
| `POST /api/organizer/events/:id/schedule` | Allocate/move | Allocate or move a published event with optimistic version checking. Send `day` and `start`/`end` as Pakistan wall time (`YYYY-MM-DDTHH:mm`); the server converts these to UTC. Send `Idempotency-Key` for a retry-safe allocation/move. |
| `GET /api/organizer/venues` | Venues | Read active venue codes and seat counts. |
| `GET /api/organizer/judges` | Judges | Read judge accounts for assignment. |
| `POST /api/organizer/events/:id/judges` | Assign judges | Assign exactly three distinct judges to a scheduled competition. |
| `POST /api/organizer/events/:id/open-attendance` | Open attendance | Open attendance after registration closes. |
| `POST /api/organizer/events/:id/attendance/:entryId/:participantId` | Mark attendance | Record present or absent for a confirmed member. |
| `POST /api/organizer/events/:id/finalize-attendance` | Finalize attendance | Lock attendance after every confirmed member has a decision. |
| `POST /api/organizer/events/:id/publish-results` | Publish results | Publish the first immutable ranking. |
| `POST /api/organizer/events/:eventId/entries/:entryId/withdraw` | Organizer withdrawal | Withdraw an entry with a required reason. |

## Judge

| Method | Operation | Purpose |
|---|---|---|
| `GET /api/judge/competitions` | Assigned competitions | Read only assigned competitions, eligible teams and evaluation progress. |
| `PUT /api/judge/events/:eventId/entries/:entryId/draft` | Save draft | Save private whole scores for one team. |
| `POST /api/judge/events/:eventId/entries/:entryId/evaluation` | Submit scores | Submit all three criteria; revisions are preserved as versions. Send `Idempotency-Key` so a retry does not append another version. |

## Administrator

| Method | Operation | Purpose |
|---|---|---|
| `GET /api/admin/venues` | List venues | Read venue code, name and seats. |
| `POST /api/admin/venues` | Create venue | Create a unique venue with positive seats. |
| `PUT /api/admin/venues/:id` | Update venue | Rename or increase/reduce seats without invalidating allocations. |
| `GET /api/admin/payments` | Pending payments | Read pending simulated payments. |
| `POST /api/admin/payments/:id/verify` | Verify payment | Settle the invoice and record the verified amount. |
| `POST /api/admin/payments/:id/reject` | Reject payment | Record a required rejection reason. |
| `POST /api/admin/entries/:entryId/refunds` | Settle refund | Settle one installment using a distinct transaction ID. |
| `POST /api/admin/events/:id/cancel` | Cancel event | Cancel a published event before attendance opens. |
| `GET /api/admin/appeals` | Pending appeals | Read pending rulings. |
| `POST /api/admin/appeals/:id/:decision` | Rule appeal | Accept or reject with a reason and, for acceptance, a certified whole score. |
| `GET /api/admin/reports` | Financial reports | Filter jointly by organizer and event. |
| `GET /api/admin/history` | Financial history | Retrieve by entry ID or normalized payment reference. |
| `GET /api/admin/audit` | Audit history | List immutable operation records with event, action, actor and festival-time filters; paginated. |
| `GET /api/admin/audit/:id` | Audit detail | Retrieve one immutable audit record, including before/after values. |
| `GET /api/admin/users` | Account list | Read and filter accounts. |
| `POST /api/admin/users` | Create account | Create organizer or judge accounts. |
| `PUT /api/admin/festival` | Configure festival | Set title, date or initial clock. |
| `POST /api/admin/festival/advance-clock` | Advance clock | Move the stored clock forward and process crossed closings. |
| `GET /api/admin/festival` | Festival configuration | Read the administrator's festival settings. |

## Error and concurrency behavior

- The server enforces role and ownership checks independently of React.
- Mutations use the shared festival mutation lock and MongoDB transactions.
- Schedule moves require the current `scheduleVersion`.
- Payment and judge score submissions accept `Idempotency-Key`; identical retries return the recorded outcome without repeating writes.
- Schedule allocation/move accepts `Idempotency-Key`; identical retries do not create another allocation or notification.
- A key reused with a different request is rejected.
- A unique normalized payment reference prevents reuse after rejection.
- Refund transaction IDs are unique across the festival.
- Rejected operations do not persist partial changes.
