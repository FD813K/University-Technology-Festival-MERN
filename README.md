# University Technology Festival (UTFF)

UTFF is a MERN application for managing a university technology festival: public discovery, participant registration, team entry, program scheduling, simulated payment and refunds, attendance, judging, rankings, appeals, organizer management, and administrator controls.

## Technology

- React 18, React Router, Vite, and Tailwind CSS
- Node.js, Express, and Mongoose
- MongoDB, bcrypt password hashing, and JWT authentication

## Application views

The application retains the Task 1 views and direct routes. Task 2 adds Teams, Notifications, and Organizer Event Entries. Task 3 adds Statements, Organizer Program, Judge Dashboard, Public Results, and the administrator's Festival Operations view for venues, payments, appeals, refunds and financial reports. The frontend guards restricted routes, and the API independently enforces authentication, roles, ownership and event access.

Public registration creates participants only. Administrators create organizer and judge accounts from Users. Existing `organizer_pending` records, if any, remain unprivileged for compatibility; the application no longer creates or approves these accounts.

The festival spans the first date and the next two consecutive calendar days. In production, its stored clock advances only through an administrator action to a later Pakistan-time value at one-minute precision, and the first publication permanently locks festival dates. Recovery controls for resetting the clock, validating a first-date change, and resetting the festival are intentional development/testing exceptions for accidental clock advances, incorrect test dates, and clearing test data; they are not part of production behavior. Keep the environment, admin, confirmation, and transaction safeguards in place, and never use them on production data. The controls write an audit record; first-date recovery rejects changes that invalidate existing event schedules or registration closings. Each registration window must open before it closes, and registration must close strictly before 00:00 on the first festival date.

Each event also has a separate occurrence schedule: an event date within the festival's three days, start and end times in Pakistan Standard Time (PKT) at one-minute precision, and an optional venue. These fields do not affect registration state or competition-window checks; the existing opening and closing values continue to define the registration window. The new database fields are optional for compatibility with existing event records, while newly created events and drafts being published must have a valid occurrence schedule.

### Task 2 entries, teams, and waiting lists

- Task 2 adds participant views at `/teams` and `/notifications`, plus an organizer event-entry view at `/organizer/events/:id/entries`. The application navigation links to these views after sign-in. Direct routes are role-guarded in the client and the API; only participants can use participant team/entry/notice actions, and only organizers can inspect or manage their own events.
- Organizers create and publish competition events from Manage Events. Participants do not create competition events: they form a named team for an already-published competition while its registration window is open.

#### Participant team and entry flow

1. A participant opens an open competition from Events or its event-details page and chooses **Form a team**. The participant who creates it becomes its captain and its first accepted member. An account can belong to at most one team for a given competition, but can join different teams in different competitions.
2. The captain invites registered participants using their account email. Invitations are addressed to one competition and team, reserve no event capacity, and can be revoked only by the current captain while still pending. Only the recipient can accept or decline. A partial unique database index prevents duplicate outstanding invitations to the same person for the same team.
3. Accepting an invitation adds the recipient to the accepted roster; a team may have at most four accepted participants, including the captain. Forming or joining a team expires that participant's other pending invitations for the same competition. Invitation history records whether an invitation was sent or received, who was involved, its team and competition, its creation/decision times, and its outcome.
4. The captain may submit the team only when it has 2–4 accepted members. The submitted roster and captain are snapshotted. Submission is permitted only while registration is open. If a place is available and every member has fewer than five confirmed festival entries, the team is confirmed; otherwise, if the event is full, the valid team is put on the waiting list. A waiting entry consumes neither capacity nor anyone's allowance, including when a member already has five confirmations. A request for an available place is rejected if any member has reached the limit.
5. One workshop entry represents one participant; one competition entry represents one whole team. Each entry consumes one event place regardless of roster size. The participant dashboard and event details show entry status, capacity/occupancy, vacancies, queue size, and remaining allowance; the dashboard history retains the entry ID, event code, original roster and captain, submission time, confirmation time when confirmed, and current status. Promotion changes the existing entry's status and confirmation time; it does not replace its ID, roster, or submission time.
6. Confirmed and waiting entries both lock that competition team's roster and captaincy and expire its outstanding invitations. A team member can leave only while the competition is open and the roster unlocked. The current captain must first transfer leadership to another accepted member before leaving.

#### Captaincy transfer and withdrawal

- The team creator is captain initially. With at least one other accepted member, the captain opens **My Teams** (`/teams`) and chooses **Make [member] captain**. Transfer is allowed only while competition registration is open and the team is unlocked. A captain cannot leave first and transfer later; leadership must be transferred before leaving.
- Before registration closes, a workshop entrant can withdraw their own entry, and the captain recorded on a team entry can withdraw that entry. An event owner can also withdraw an entry from their own event's entries view and must provide a reason. Other team members cannot withdraw a team entry as participants.
- Withdrawal is repeat-safe: repeating it makes no further change or notification. It marks the entry inactive, releases roster membership for a future entry, and unlocks the team. A confirmed withdrawal releases one place and the members' allowance usage; a waiting withdrawal releases no confirmed place, since it occupied none. A fresh entry gets a new ID and queue priority.
- After a withdrawal, the system settles eligible claims across all currently open published events, without displacing existing confirmations. It chooses the lowest-fee open event with a vacancy first; ties use ascending event code as text. Within an event, waiting claims rank by the division of the workshop participant or the team captain recorded at submission: B, then A, then C. Earlier queue sequence wins within a division, including requests made in the same minute. Claims blocked by a member's allowance remain in their original position, while a later eligible claim can be promoted.

#### Capacity, allowance, and organizer operations

- The allowance is at most five confirmed entries per participant across the festival, including confirmations for events whose registration window has closed. Each participant on a confirmed team entry uses one allowance. Waiting entries use none. A legacy confirmed registration is included unless it has been explicitly linked as superseded by a replacement entry.
- Event occupancy counts confirmed entries, not participants. A full event remains open to valid waiting requests until its registration window closes. Before a new application receives a free place, eligible waiting claims are settled first; a vacancy is not left unused while an eligible claim exists.
- Organizers can list, publish, and inspect only events they own. The event entries view reports capacity, occupancy, vacancies, queue size, ordered claims, roster snapshots, status, invitation details, and every roster member currently blocking a waiting claim because of the allowance. Organizers can withdraw their own event's active entries only with a reason.
- Each participant receives notices for entry confirmation or initial waitlisting, promotion, withdrawal (including any reason), waiting-entry expiry, and invitation receipt/revocation. Captains receive invitation acceptance and decline notices; invitees receive revocation notices. Notices identify the competition/event and related team or entry, are dated, persist in the database, and can be individually or collectively marked read. The unread count is calculated from persisted read state.

#### Festival clock and closing behavior

- The stored festival clock, not the browser's clock, determines whether registration, team changes, invitations, or withdrawals are allowed. Advancing the administrator-controlled clock processes every published event closing time crossed by the advance, in closing-time order.
- At each closing, pending invitations and waiting entries expire. Waiting entry memberships are deactivated, waiting teams are unlocked, and affected participants receive notices. Existing confirmations stand and remain part of the five-entry allowance. The closing is marked processed so refreshing or retrying does not duplicate its effects.
- Event, team, notification, and dashboard reads that surface these outcomes process due closings before returning data, so a refresh reflects the current stored festival time.

#### Consistency and concurrency

- Active entry uniqueness prevents a participant from appearing in two active entries for the same event, and exact duplicate submissions return the existing active entry instead of creating another. Database constraints and atomic queue-sequence increments protect invitation uniqueness, active memberships, entry membership, and queue order.
- Task 2 mutations are serialized through a shared database-backed festival lock and MongoDB transactions. Validation and writes—including entry records, allowance/capacity decisions, roster locking, invitation outcomes, notices, and waiting-claim promotions—commit together or roll back together. These rules also apply to simultaneous requests.
- Task 2 requires MongoDB transactions. Use a replica set (including a single-member replica set) or a sharded cluster; a standalone MongoDB server is not supported. The embedded local demo uses a single-member replica set.

### Task 3 program, finance, attendance, judging, and appeals

Task 3 turns confirmed entries into a complete festival program and assessment workflow.

#### Public program and scheduling

- Visitors can browse events by festival day and venue code, open an event, and see capacity, vacancies, queue size and schedule. A published event awaiting allocation remains registerable and is identified as unscheduled.
- Administrators create unique venue codes/names with positive seat counts. A workshop requires one seat per advertised place; a competition requires four seats for every admitted team. Reducing venue capacity is rejected if it would invalidate an existing allocation.
- Organizers allocate or move only their own published events. A session is on one festival day, starts/ends on the hour or half hour between 09:00 and 18:00 PKT, and has positive duration. Back-to-back sessions are allowed. Venue, confirmed participant and assigned judge overlaps are rejected. A move requires the current allocation version; stale moves leave the original program unchanged.
- Schedule conflicts identify the affected event/allocation records to the organizer without exposing another event's private roster. First allocation and each successful move notify confirmed participants.
- A conflict involving a member prevents confirmation, but it does not prevent joining a full event's queue. Schedule changes and withdrawals settle eligible waiting claims across open events using the Task 2 fee/code and division/queue priorities.

#### Invoices and simulated payments

- Every confirmed entry has one invoice, including entries confirmed before the program was released. The invoice retains the original fee, original confirmation time, discount, rounded charge, verified amount, balance, refund entitlement and paid refunds.
- Confirmation strictly before the registration-window midpoint receives a 10% discount. The original confirmation time controls the charge even after waiting-list promotion. Rupee rounding uses nearest whole rupee with halves rounded up.
- The workshop entrant or recorded team captain submits a simulated payment for the complete outstanding balance. A zero-charge invoice settles immediately. Every submitted roster member retains statement access after withdrawal.
- References are trimmed, case-normalized and unique across the festival, including rejected submissions. Only one submission can be pending per entry. A settled invoice rejects further payment. Administrators verify or reject pending payments and record rejection reasons.
- Payment and refund operations use transactions and idempotency. Refund installments require distinct transaction IDs and cannot exceed the unpaid entitlement.

#### Attendance and cancellation

- After registration closes, an organizer opens attendance for a scheduled event. The operation fixes the venue, session and roster. Every confirmed member receives a present or absent decision before finalization. Present is allowed only for a fully settled entry. Final attendance cannot be revised.
- Voluntary withdrawal creates a 70% refund entitlement from the verified amount; organizer withdrawal creates a full entitlement. Outstanding balances and pending submissions are voided. Later registrations receive separate statements.
- An administrator may cancel a published event until attendance opens. Cancellation releases venue and judge commitments, withdraws active entries, expires pending invitations, removes the session and preserves the public cancellation record. Eligible claims elsewhere are settled without admitting anyone to the canceled event.
- Every verified payment for a canceled event becomes fully refundable, including payments on previously withdrawn entries. Cancellation replaces earlier entitlement and deducts already-paid refunds. Pending payments are distinguished from verified payments and are voided.

#### Judging, ranking, and appeals

- A scheduled competition requires exactly three distinct judges selected by its organizer. Judge assignments become fixed when the first evaluation is submitted. Judges see only assigned competitions and eligible teams.
- Teams qualify only when their recorded captain and at least 75% of their submitted roster are present; the required headcount is rounded up. Excluded teams receive a reason and no rank.
- Judges save private drafts and submit whole scores from 0 through 100 for Design, Execution and Impact. Submitted versions preserve author and festival time. Revisions before publication create new submitted versions without replacing the prior version; retrying the same submission is safe and does not append another version.
- Publication requires every eligible team to have three submitted evaluations and at least one qualifying team. The server averages current judge submissions, applies weights of 20%/35%/45%, ranks by unrounded total, then unrounded Impact, then original entry submission time. If festival timestamps are equal, original entry creation order provides a stable tie-break. Scores display to two decimals with halves rounded up.
- Only the event owner publishes. Publication locks ordinary edits, creates the first immutable ranking, and notifies every eligible member. Visitors can select a competition and publication version.
- The recorded captain may submit one appeal for one criterion per competition. The window starts at first publication and ends exactly 24 festival hours later. Timely appeals remain actionable after closing.
- Administrators rule once per appeal with reasons. A superseded ranking is reviewed against the current version. Acceptance requires a different certified whole score and publishes one new ranking of all teams; rejection preserves the ranking. Affected participants are notified when rank or displayed score changes.

#### Reports and audit trace

- Participants inspect original fee, discount, charge, verified amount, balance, refund entitlement, installments and refund due. Administrators retrieve history by entry ID or payment reference.
- Reports filter jointly by organizer and event and show entry counts by status, verified receipts, refunds paid, refunds outstanding and net cash retained.
- Audit records trace allocations, payments, cancellations and rulings with actor, role, festival time and before/after values. Automated actions are identified as `System`.
- The server computes all outcomes and enforces permissions. Independent sessions agree after refresh.

See [API_OPERATIONS.md](./API_OPERATIONS.md) for the API operations used by the React application.

#### Task 3 teacher test walkthrough

**Assessment links:** [Festival website](https://university-technology-festival-mern.vercel.app/) · [API base](https://techfest-api.vercel.app/api) · [GitHub repository](https://github.com/FD813K/University-Technology-Festival-MERN).

Use the public site for read-only review. For the full workflow below, use a dedicated assessment instance backed by a disposable MongoDB replica set: payments, appeals, cancellation and clock advances write persistent data, and clock advances process event closings. Do not run these steps against production. The seed accounts and private-password instructions are in [TEST_ACCOUNTS.md](./TEST_ACCOUNTS.md); never put passwords in the README or a public message.

To prepare a fresh assessment database, set `MONGO_URI` in `server/.env` to that disposable replica set, optionally set unique `SEED_*_PASSWORD` values, then run `npm run seed` and `npm run dev` from the repository root. The seed refuses to run on a non-empty database unless the destructive `--reset` option is used; do not use that option on production or on a database containing records you need.

The seed provides a ready-to-test competition, `CP606` (Capture the Flag Cybersecurity), owned by `organizer2@techfest.edu`. It is published, scheduled, open at the initial seeded clock, and has no test entries. The seed clock starts at 09:00 PKT on the seed date; the event's registration closes two days later at 18:00 PKT. The two seeded participant accounts can form a team, and the three seeded judge accounts are available for assignment.

1. **Check the program and scheduling rules.** Sign in as `organizer2@techfest.edu`, open **Program**, and confirm CP606 has a venue and session. Try moving it into ROB404's existing venue/time slot; expect a conflict and verify CP606's original allocation remains unchanged. Assign `judge@techfest.edu`, `judge2@techfest.edu`, and `judge3@techfest.edu` to CP606.
2. **Form and enter a team.** Sign in as `participant1@techfest.edu`, open CP606, form a team, and invite `participant2@techfest.edu`. Sign in as participant2 to accept, then return as participant1 and submit the team. Expect one confirmed entry, a two-person roster, and the captain/recipient notices.
3. **Test payment review.** From the participant's **Statements** page, submit a simulated payment with a unique reference. As the administrator, open **Festival Operations** and verify it. Confirm the invoice shows the verified amount and settled balance in Statements and the CP606 report. With the seeded clock unchanged, the early-confirmation discount should make the PKR 1,000 fee PKR 900.
4. **Close registration and record attendance.** As administrator, advance the stored festival clock to one minute after CP606's displayed closing time. This is intentionally a one-way operation and processes due closings; do it only in the disposable assessment instance. As organizer2, open attendance for CP606, mark both team members present, and finalize attendance. Expect attendance to become locked.
5. **Judge and publish results.** Sign in separately as each of the three judges. On **Judge Dashboard**, submit whole-number Design, Execution and Impact scores from 0 to 100 for the team. Then, as organizer2, publish results from **Program**. Check the public page at `/results/CP606`; expect a ranked, immutable result and participant notifications.
6. **Test an appeal and reports.** As participant1 (the recorded captain), submit an appeal for one criterion from **Statements**. As administrator, rule on it with a reason and, if accepting, a different certified whole score. Confirm the new ranking version and inspect **Festival Operations → Financial reports** and **Financial history**.
7. **Optional refund/cancellation checks.** On this disposable instance, use a separate workshop entry to test payment, withdrawal before its registration closes, the 70% refund entitlement, and a refund installment. Use a separate unused event to test cancellation; cancellation is permanent for that event.
8. **Check access control.** Try opening another role's pages and operations with the wrong account. The interface should deny the page, and the API should reject the request; an organizer must not be able to manage another organizer's event.

**Expected end state:** CP606 remains scheduled, attendance is finalized, the three judges' submissions are recorded, results are visible with a published version, the appeal has a recorded ruling, and the report/history pages reflect the verified payment. Disposable assessment records can be discarded with that assessment database after testing.

### Legacy registration migration

The migration command is report-only unless an explicit approved manifest is supplied:

```bash
npm run migrate:legacy --prefix server
```

Review the report for every affected legacy record before preparing the manifest. Each record requires an explicit treatment (`preserve_legacy`, `withdraw_legacy`, or `supersede_with_team_entry`) and an approval; unresolved records prevent apply. Apply only after confirming the target database, reviewing every consequence, and documenting the decision. For Option C (`supersede_with_team_entry`), the original `EventRegistration` document remains visible with a `supersededByEntry` link; it is excluded from occupancy and allowance when the linked replacement is counted, preventing double counting. The migration never deletes original registration documents or changes capacity/allowance to conceal conflicts. No migration is run automatically at startup.

The apply command requires an approved JSON manifest that covers every unresolved registration. Each record includes `registrationId`, `approved: true`, and a treatment; `withdraw_legacy` also requires a reason, and `supersede_with_team_entry` requires the approved `teamId`. The top-level manifest requires `approved: true`, `approvedBy`, and a valid `approvedAt` timestamp. Keep the manifest private and run apply only after obtaining explicit approval:

```bash
npm run migrate:legacy --prefix server -- --apply --approved-manifest <path-to-approved-manifest.json>
```

## Requirements

- Node.js 20 or later and npm
- MongoDB for persistent development and production use
- For the ephemeral local demo only, the server can start an embedded in-memory MongoDB replica set; its data disappears when the server stops. The replica set supports the development recovery transaction. This requires a compatible MongoDB binary and, on Windows, the supported Microsoft Visual C++ runtime. A local MongoDB service is the reliable option if that runtime is unavailable.

## Installation and local configuration

1. Install the exact dependency versions recorded in all three lockfiles:

   ```bash
   npm run install:all
   ```

2. If `server/.env` does not already exist, copy `server/.env.example` to `server/.env`. Do not overwrite or delete an existing `.env`. Replace the MongoDB and JWT placeholder values with your own local configuration. The example contains no credentials.

   - `MONGO_URI`: local or hosted MongoDB connection URI. Use a persistent database when running the seed command.
   - `JWT_SECRET`: unique random secret of at least 32 characters. Production rejects missing, short, and known placeholder values.
   - `PORT`: API port (default `5000`).
   - `CLIENT_ORIGIN`: trusted frontend origin(s) for cross-origin development/deployment.
   - `AUTO_SEED=1`: optional, seeds an empty database during that same API process. For an in-memory demo, leave `MONGO_URI` blank and use this option.
   - `SEED_*_PASSWORD`: optional seed-account passwords. In production, set all eight to distinct values of at least 12 characters before seeding.

3. Start the frontend and backend:

   ```bash
   npm run dev
   ```

   The frontend uses `http://localhost:5173` and the API uses `http://localhost:5000`. Open the frontend URL in a browser.

## Seeding accounts and events

With a configured persistent `MONGO_URI`, run:

```bash
npm run seed
```

The seed creates one administrator, two organizers, three judges, two participants, a configured festival, eight published events, and two drafts. Local seed passwords are randomly generated and printed once by the seed command; store them privately. In production, configure the eight `SEED_*_PASSWORD` variables instead—the script does not print those passwords. Seed accounts are:

| Account | Role | Password |
|---|---|---|
| `admin@techfest.edu` | Administrator | Generated locally or set privately |
| `organizer1@techfest.edu` | Organizer | Generated locally or set privately |
| `organizer2@techfest.edu` | Organizer | Generated locally or set privately |
| `judge@techfest.edu` | Judge 1 | Generated locally or set privately |
| `judge2@techfest.edu` | Judge 2 | Generated locally or set privately |
| `judge3@techfest.edu` | Judge 3 | Generated locally or set privately |
| `participant1@techfest.edu` | Participant | Generated locally or set privately |
| `participant2@techfest.edu` | Participant | Generated locally or set privately |

The seed refuses to modify a non-empty database. `npm run seed -- --reset` erases users, events, and festival configuration only for an intentionally disposable database; it archives legacy registrations and Task 2 entries and expires pending invitations rather than deleting registration history.

### Resetting a lost seeded administrator password

The administrator email is `admin@techfest.edu`, but the seed generates a random password unless `SEED_ADMIN_PASSWORD` was configured at seed time. Only its password hash is stored. If the one-time seed output is unavailable, run this from an interactive terminal:

```bash
npm run reset:admin
```

Before confirming, ensure `server/.env` points to the intended database. The command prompts for the new password without echoing it, updates only the predefined administrator's hash, and revokes existing sessions. It does not reset or erase other accounts.

## Build and tests

```bash
npm test       # Node.js server/unit tests
npm run build  # Vite production frontend build
npm run check  # tests, then frontend build
```

Build output is written to `client/dist`. In production, Express serves the built frontend and API from one origin. For a separately hosted frontend, set `VITE_API_BASE_URL` at client build time and set `CLIENT_ORIGIN` on the API server to the exact trusted frontend origin(s).

## Deploying on Vercel

Deploy this repository as two Vercel projects so the React frontend and Express API can use their appropriate runtimes:

1. Import the GitHub repository as the frontend project and set **Root Directory** to `client`. Vercel builds the Vite app from this directory. Note its deployed HTTPS origin.
2. Import the same repository again as the API project and set **Root Directory** to `server`. The rewrite in `vercel.json` sends every `/api/*` request to the shared function in `api/index.js`, which passes the original API path to Express. Configure these server environment variables in Vercel:
   - `MONGO_URI`: the persistent hosted MongoDB connection string.
   - `JWT_SECRET`: a unique secret of at least 32 characters.
   - `CLIENT_ORIGIN`: the exact frontend origin from step 1 (no path or trailing slash).
3. After the API deploys, set `VITE_API_BASE_URL` on the frontend project to the API's HTTPS origin followed by `/api`, then redeploy the frontend.

Vercel sets `NODE_ENV=production` for production deployments, which keeps development/testing festival recovery routes disabled. Do not set `AUTO_SEED` for deployment; deployment does not seed or reset the database. Use a dedicated database user and your MongoDB provider's recommended network restrictions. Vercel Hobby deployments may not have fixed outbound IPs, so confirm your database provider's current network-access options before deploying.

## Production and MongoDB security

- Set `NODE_ENV=production`, `MONGO_URI`, a unique `JWT_SECRET`, and `PORT` through the hosting provider's secret/environment configuration. Never put real credentials in source code or `.env.example`.
- Serve the app over HTTPS. Store database credentials in the deployment secret manager; use a dedicated MongoDB user with only the permissions the app needs.
- Restrict MongoDB network access to the application server's fixed egress IP addresses or private network. Do not use a public allow-all rule such as `0.0.0.0/0` except as a temporary, tightly controlled diagnostic.
- If a MongoDB URI or password has ever been included in a shared archive or otherwise exposed, rotate the database password separately. Removing a local file does not invalidate a previously exposed credential.
- Root `.gitignore` excludes environment files, dependency directories, build output, and common key/archive files. Submission archives must contain `.env.example` files only, never real `.env` files.

## Project layout

```text
client/       React application and Vite configuration
server/api/   Vercel serverless API function
server/src/   Express API, controllers, models, middleware, and business rules
server/test/  Node.js automated tests
package.json  Root development, install, test, build, and check scripts
```
