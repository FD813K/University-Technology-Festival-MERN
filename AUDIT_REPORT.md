# UTFF Final Audit Report

**Audit date:** 17 December 2026  
**Follow-up update:** Task 2 implementation was added after the CSC336 Task 2 PDF was supplied; the migration remains unapproved and was not run.
**Scope:** Current workspace source, manifests/lockfiles, documentation, tests, and existing `UTFF.zip`.  
**Overall:** **NOT READY FOR FINAL CERTIFICATION.** Task 1 views/routes are retained and Task 2 team registration, waiting lists, invitations, notifications, organizer entry views, and closing processing have been implemented. Server unit tests and the frontend production build pass. Live multi-instance concurrency and database-backed HTTP acceptance checks remain unverified. No migration was run; legacy records, including CP606, remain unchanged by migration.

**Latest verification:** 20 December 2026 — Task 3 follow-up: `npm.cmd run check` passed (81 server tests; production client build), `node --check` passed for 86 backend JavaScript files, and `git diff --check` passed. Pakistan-time input conversion round-tripped correctly with host time zones `America/Los_Angeles`, `Europe/London`, and `Asia/Kolkata`. Earlier 18 December checks are historical and are not a substitute for the checks listed here. No authenticated browser/API acceptance tests or database-backed scenarios were run; the configured database was not verified as disposable. No seed/reset/migration command was run, no credentials or `.env` values were read or changed, and no package manifest or lockfile was changed. The Task 3 authoritative PDF was not found in the repository or inspected archives; implementation was checked against the supplied Task 3 brief and current project docs.

## Task 3 follow-up (20 December 2026)

Implemented the supplied Task 3 corrections across registration and waiting claims, schedule allocation, judging, appeals, invoices, audit history, organizer/admin reporting, participant views, event occurrence fields, and venue handling. Added focused regression tests for invoice snapshots, appeal rejection, audit filtering/system actors, judge assignment, schedule handling, and Task 3 business rules. These changes remain uncommitted and unstaged.

### Verification completed

- `npm.cmd run check`: 81 tests passed, 0 failed; Vite 6.4.6 production build succeeded (129 modules).
- Backend syntax: `node --check` passed for 86 JavaScript files under `server/src` and `server/test`.
- `git diff --check`: passed. Git emitted only line-ending normalization warnings for existing working-copy files.
- Karachi-time conversion round-trip passed under Los Angeles, London, and Kolkata host time zones.
- No npm audit, clean dependency installation, authenticated role/API test, or live database test was performed as part of code verification. A separate post-push deployment smoke check is recorded below.

### Task 3 acceptance still outstanding

- Full workflows A–G, including concurrent registrations/claims, organizer allocation refresh and stale-version behavior, judging submission, appeals, payments, and report filters.
- Authenticated role/ownership checks and browser refresh/independent-session behavior.
- Transaction, unique-index, rollback/retry, and cross-instance behavior against a confirmed disposable MongoDB replica set.
- Full Vercel build-log inspection and authenticated browser workflows remain outstanding; the Vercel dashboard requires an account login not available in this session.
- Requirement-by-requirement comparison against the authoritative Task 3 PDF, which was not present in the inspected workspace/archives.

Do not run seed, reset, migration, or authenticated mutation workflows against the configured database until its target is privately confirmed to be a dedicated disposable test database. No user credentials are needed in chat.

### Post-push deployment smoke check (20 December 2026)

Commit `7aa9aa1` was pushed to `origin/main`. The documented production frontend returned HTTP 200 and its served JavaScript bundle contained the Task 3 audit UI and schedule-version markers. The documented API's new `/api/admin/audit` endpoint returned the expected unauthenticated HTTP 401, confirming the protected route is present; no credentials or mutations were used. After the user logged in, the Vercel dashboard confirmed both `university-technology-festival-mern` and `techfest-api` have **Ready** deployments in **Production**, sourced from `7aa9aa1`. The API deployment summary lists three build warnings, but is marked Ready; detailed warning logs were not reviewed. This remains a deployment smoke check, not a full authenticated acceptance or database test.

### Task 3 files changed

- `API_OPERATIONS.md`
- `client/src/components/EventSchedule.jsx`
- `client/src/components/RegistrationList.jsx`
- `client/src/pages/AdminTask3.jsx`
- `client/src/pages/ManageEvents.jsx`
- `client/src/pages/Notifications.jsx`
- `client/src/pages/OrganizerEventEntries.jsx`
- `client/src/pages/OrganizerProgram.jsx`
- `client/src/pages/ParticipantStatements.jsx`
- `client/src/pages/Results.jsx`
- `client/src/pages/Teams.jsx`
- `client/src/utils/karachiTime.js` (new)
- `server/src/controllers/eventController.js`
- `server/src/controllers/publicController.js`
- `server/src/controllers/task3Controller.js`
- `server/src/controllers/userController.js`
- `server/src/middleware/errorHandler.js`
- `server/src/models/AuditLog.js`
- `server/src/models/Evaluation.js`
- `server/src/routes/index.js`
- `server/src/seed/seed.js`
- `server/src/services/appealService.js`
- `server/src/services/auditService.js`
- `server/src/services/closingService.js`
- `server/src/services/entryService.js`
- `server/src/services/judgingService.js`
- `server/src/services/paymentService.js`
- `server/src/services/registrationService.js`
- `server/src/services/reportService.js`
- `server/src/services/scheduleService.js`
- `server/src/services/withdrawalService.js`
- `server/src/utils/eventValidation.js`
- `server/test/appealService.test.js` (new)
- `server/test/auditService.test.js` (new)
- `server/test/judgingAssignment.test.js` (new)
- `server/test/paymentService.test.js`
- `server/test/scheduleService.test.js`
- `server/test/task3Rules.test.js`

## Status summary

| Area | Status | Result |
|---|---|---|
| Public participant-only registration | **PASS** | Registration form has no role selector; the API creates participants and rejects requests for privileged roles. Regression tests cover participant creation, organizer/judge/admin role rejection, and normalized duplicate email. |
| Administrator creation of organizers/judges | **PASS** | The admin-only Users API permits organizer/judge roles and rejects other roles; controller tests cover both accepted and rejected roles. API authorization was source-reviewed, not exercised over HTTP. |
| Organizer-pending workflow removal | **PASS** | Removed the pending screen/route, public request behavior, admin approval endpoint, approval UI, and pending-specific navigation. The old schema role remains only so existing records can still authenticate; no route grants it organizer privileges and no endpoint creates or approves it. |
| Production configuration validation | **PASS** | Production rejects missing/short/placeholder JWT secrets; MongoDB URI schemes are validated with non-secret error messages. Child-process tests verify these cases. |
| Festival/event date validation | **PASS (follow-up)** | New and changed registration windows must close before 00:00 on the first festival date. Festival-date changes are rejected if they invalidate existing registration closings or scheduled event dates. Existing event records are not migrated or rewritten. |
| Lost admin-password recovery | **PASS (tool added, not run)** | Added `npm run reset:admin`; it requires interactive confirmation, prompts for the replacement password without echoing it, updates only the predefined admin hash, and increments the token version. It has not been executed against the configured database. |
| Environment-file safety | **PASS (workspace/package only)** | `server/.env` was supplied for the follow-up run; it was used by the server without displaying, modifying, or deleting its contents. It is not included in the submission package. `.env.example` contains placeholders. Root ignore patterns cover `.env*`, local secrets, dependency folders, builds, and archives. Both archives were checked for real environment files. |
| Git credential-history check | **NOT VERIFIED** | Git metadata is available in the current workspace, but commit and remote history have not been scanned for secrets. No common embedded MongoDB credential or password-assignment patterns were found in scanned source/docs; this does not prove credentials were never committed elsewhere. |
| Lockfiles and platform-specific Rollup dependency | **PASS** | Root/client/server lockfiles match their manifests. Linux GNU Rollup is present as a platform-optional dependency, alongside the Windows optional package; no Linux-only dependency was hardcoded. A clean Windows lockfile installation succeeded. |
| Automated server tests | **PASS** | `npm run check`: 47 passed, 0 failed. Includes participant-only registration/admin account creation, production config validation, event-state boundaries, catalog ordering, calendar and event rules, waiting-claim rules, migration guards, duplicate-idempotency verification, and invitation revocation authorization. |
| Clean install and frontend build | **PASS** | In an isolated clean copy, `npm run install:all` and `npm run check` succeeded. The follow-up Vite production build also passed. npm reported zero vulnerabilities in each installed package tree. |
| Backend startup / database connection | **PASS (configured development run)** | `npm run dev --prefix server` connected using the existing `server/.env` and listened on port 5000. A non-database probe returned the expected 404 and the configured frontend origin passed CORS. No business API route was called. The separate embedded-MongoDB mode still fails on this host because its binary requires the missing Microsoft Visual C++ runtime. |
| Examination-PDF compliance | **REVIEWED; ACCEPTANCE INCOMPLETE** | The CSC336 Task 2 PDF and supplied clarifications were reviewed. Code and unit-test coverage address the stated rules, but live database and browser acceptance checks remain outstanding. |
| Live dev-server smoke checks | **PASS** | Frontend root, transformed React entry, and React dependency modules returned HTTP 200 on port 5173. The API listened on port 5000, accepted the configured frontend origin, and returned the expected 404 for a non-existent probe route. No business API route was called. |
| Browser/role/API integration checks | **PARTIAL** | Browser smoke-tested sign-in, registration, Events, and protected route redirects while logged out. After starting both services, the Events API proxy returned the seeded catalog successfully. Authenticated role flows, ownership, cross-instance persistence/concurrency, and all business workflows remain unverified. |
| Task 2 capacity and queue calculations | **IMPLEMENTED; TESTING REQUIRED** | Occupancy counts confirmed entries, vacancies are capacity less confirmed entries, queue size counts waiting entries, and a competition team consumes one place. Participant allowance is evaluated per roster member. |
| Task 2 cross-instance operations | **IMPLEMENTED; NOT LIVE-VERIFIED** | Task 2 mutations use a database-backed lease, fencing counter, MongoDB transactions, and unique/conditional database writes. Deployment requires a replica set or sharded cluster. Parallel API-instance acceptance tests have not been run. |
| Task 2 closing-time processing | **IMPLEMENTED; NOT LIVE-VERIFIED** | Closing marker, invitation/waiting expiry, member deactivation, team unlock, and notices are committed together and can be retried transactionally. Rollback/retry has not been exercised against a live replica set. |
| Legacy migration decision integrity | **GUARDED; NOT RUN** | Report-only mode lists affected records; apply requires explicit approved treatment per record. Option C preserves and links the old registration and excludes it from occupancy/allowance to avoid double counting. No record was migrated or changed; CP606 remains unchanged pending approval. |
| Task 1 application preservation | **SOURCE-REVIEWED** | The 11 original views/routes remain and Task 2 adds three views. Full authenticated browser verification remains outstanding. |
| Backend JavaScript syntax | **PASS** | `node --check` passed for all 56 JavaScript files under `server/src` and `server/test`. |
| Dependency advisory scan | **PASS** | `npm audit --omit=dev`, backend production audit, and frontend audit reported zero vulnerabilities. This does not replace code review or runtime testing. |

## Issues found and corrected

1. **Public organizer registration:** the frontend exposed Participant and Organizer choices, and the API created `organizer_pending` accounts. The form now collects participant information only; the API always assigns `participant` and returns a clear 400 for any explicit non-participant role.
2. **Obsolete organizer approval flow:** removed the pending route/screen and the admin approval endpoint and UI. Existing pending-role database records remain readable for compatibility but cannot access organizer routes.
3. **Admin user creation:** retained organizer/judge creation and constrained the endpoint to those roles; the existing route requires authentication and the `admin` role.
4. **Production JWT placeholder:** the sample secret was long enough to pass the old length-only check. Production validation now rejects placeholder prefixes as well as missing/short secrets.
5. **MongoDB URI errors:** validate MongoDB URI syntax/protocol before connecting and report invalid values without echoing the supplied URI.
6. **Non-reproducible install script:** root `install:all` used `npm install`; it now uses `npm ci` for root, server, and client lockfiles.
7. **Missing registration tests:** `server/test/authRegistration.test.js` was empty; it now verifies participant-only registration, privileged-role rejection, normalized duplicate emails, and admin-created organizer/judge accounts.
8. **Missing configuration regression tests:** added production JWT/MongoDB error tests, including checks that rejected input values are not echoed.
9. **Outdated documentation:** replaced historical/inconsistent README and audit statements with current installation, environment, seed, test, deployment, network restriction, and credential-rotation guidance.
10. **Client dependency recovery:** an initial workspace `npm ci --prefix client` could not remove a locked Windows Rollup binary (`EPERM`) while the old Vite process was running. The verified Vite process was stopped, locked client dependencies were installed successfully, and Vite was restarted and smoke-tested. No lockfile or environment file was changed.
11. **Unrecoverable seeded admin password:** the seed generates a random password by default and stores only a bcrypt hash, so a lost password cannot be recovered. Added a private interactive reset command instead of exposing a credential in chat or source.
12. **Registration closing cutoff clarified:** after the requirement was confirmed, registration closings are again required to be strictly before 00:00 on the first festival date. Event creation, changed registration windows, and publication enforce the cutoff. Festival-date changes are rejected when they would invalidate existing event closings or occurrence dates; no event records are rewritten.

## Task 2 follow-up

The CSC336 Task 2 PDF and supplied technical clarifications were reviewed. Implemented flows use one entry per workshop participant or competition team, participant-specific allowance, B/A/C claim priority with an atomic per-event sequence, duplicate-first idempotency, and a transaction-backed closing processor. Pending invitations have a partial unique index. Registration, invitation, settlement, withdrawal, and closing operations use the shared database lease and MongoDB transactions.

The legacy migration utility is report-only by default and refuses unresolved records. No approved manifest was provided and no migration was executed. CP606 and all original `EventRegistration` documents therefore remain unchanged by migration. Seed reset and festival recovery archive registrations/entries rather than deleting registration records.

Validation still needs to cover the full acceptance list on a dedicated replica-set database, especially duplicate requests with zero duplicate writes/notices, eligible-claim priority, two simultaneous invitation requests, concurrent capacity/allowance enforcement across separate API instances, and failed-closing retry without partial state or duplicate notices.

During the 18 December review, a resolved invitation revocation returned an idempotent success before checking that the requester was the current captain. Authorization now precedes the duplicate response, with a regression test. The development reset confirmation was also corrected to distinguish deleted event documents from archived registration/entry history.

The local network error was caused by the frontend and API servers not running. Starting both with `npm run dev` restored the `/api` proxy; the browser displayed eight events. Vite initially bound only to IPv6 localhost, so `127.0.0.1` could not connect; the dev server now binds only to IPv4 loopback, and both URL forms were verified. Startup also emitted a duplicate `FestivalMutationLock.key` index warning. The redundant declaration was removed while retaining the unique schema index, and a regression test now verifies it is declared once.

## Business-rule review

Registration windows require opening before closing and closing strictly before 00:00 PKT on the first festival date. Festival-date changes are checked against existing registration closings and scheduled occurrence dates, and the first publication locks the festival dates. Event occurrence dates remain within the festival's three days and use separate PKT start/end times. Stored-clock state boundaries, catalog ordering/tie-breaking, event capacity/fee/code validation, draft visibility, owner checks, publication restrictions, and same-fee competition overlap logic remain represented in source and covered by focused unit tests. The overlap suite includes a 500-schedule differential check and a 10,000-window stress case.

This is not a full acceptance pass: although the task PDF and clarifications were reviewed, no live database-backed API suite was run. The API was unavailable during browser smoke testing, and no disposable replica-set was provisioned for concurrency/transaction tests. Do not treat source review or unit tests as proof of all the examination requirements.

## Security and package checks

- No `.env` values were displayed, copied into source/report, or packaged. The supplied `server/.env` was left in place and used only to start the local API; the explicit request not to delete it was respected.
- The existing `UTFF.zip` contained 65 entries and no `.env`, `node_modules`, or `client/dist` entries.
- Source/documentation text scanning found no common embedded MongoDB credential URI or password-assignment pattern. Git history and remote content have not been scanned, so this does not establish whether any credential appeared there.
- The generated `UTFF_Submission.zip` excludes `.env` files, dependencies, build output, Git metadata, archives, and common key files; `.env.example` files, source, manifests, lockfiles, README, and this report are included.
- If a MongoDB password was previously exposed in any other archive or shared location, rotate it separately. Restrict MongoDB network access to trusted application-server addresses/private networking, use a least-privilege database user, and keep credentials in deployment secrets. No external credentials or database settings were changed.

## Files changed

- `package.json` — use `npm ci` for each package and add the `reset:admin` command.
- `server/.env.example` — replace connection/secret sample values with placeholders.
- `server/src/controllers/authController.js` — force participant registration; reject requested privileged roles.
- `server/src/controllers/userController.js` — remove organizer approval handler and pending-role filter support.
- `server/src/controllers/eventController.js` — validate registration closing against the first festival date.
- `server/src/controllers/festivalController.js` — reject festival-date changes that invalidate existing events.
- `server/src/routes/index.js` — remove the organizer-approval API route; retain role-protected admin user creation.
- `server/src/middleware/auth.js` — reject placeholder JWT secrets in production.
- `server/src/config/db.js` — reject invalid MongoDB URI formats with a clear, non-echoing error.
- `server/src/scripts/resetAdminPassword.js` — add a confirmed, hidden-input password reset for the predefined administrator.
- `server/src/models/User.js` — document why the legacy pending role remains in the schema.
- `server/src/utils/festivalRules.js` — validate the registration cutoff and existing-event compatibility on festival-date changes.
- `server/src/seed/seed.js` — remove the obsolete event-closing boundary comment.
- `server/test/authRegistration.test.js` — add participant/admin account creation regression tests.
- `server/test/businessRules.test.js` — verify the strict registration cutoff and festival-date change compatibility.
- `server/test/configuration.test.js` — add safe production configuration validation tests.
- `server/test/mongooseValidation.test.js` — identify the pending-role validation case as legacy compatibility.
- `client/src/App.jsx` — remove the pending-organizer route.
- `client/src/pages/Register.jsx` — remove role selection and submit participant data only.
- `client/src/pages/Users.jsx` — remove organizer approval UI and pending-role filtering.
- `client/src/context/AuthContext.jsx` — remove pending-role landing behavior.
- `client/src/components/Navbar.jsx` — remove pending-specific role navigation/labels.
- `client/src/pages/ManageEvents.jsx` — enforce the registration closing cutoff in the event form.
- `client/src/pages/OrganizerAccessPending.jsx` — deleted as obsolete.
- `README.md` — replace stale setup/audit claims and document current workflows and security guidance.
- `AUDIT_REPORT.md` — record findings, verification, limitations, and remaining checks.
- `UTFF_Submission.zip` — generated clean source package; the existing `UTFF.zip` was left unchanged.

## Remaining work before submission

1. Run `npm run reset:admin` in an interactive terminal after verifying `server/.env` points to the intended database; choose and enter the new password privately.
2. Run database-backed HTTP tests against a dedicated test database for duplicate email races, participant/organizer/judge/admin route restrictions, draft privacy, event ownership, publication rollback, overlap concurrency, and festival-clock changes.
3. Test all 11 views and refresh/sign-out behavior in a browser with each role, including responsive layout.
4. Complete requirement-by-requirement acceptance checks against the reviewed task PDF, including live role and browser flows.
5. Inspect Git history/remote in the actual repository and rotate any previously exposed MongoDB password separately.
6. Install the Microsoft Visual C++ runtime only if the optional embedded-MongoDB mode is needed on this Windows host.
