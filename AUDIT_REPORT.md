# UTFF Final Audit Report

**Audit date:** 17 December 2026  
**Follow-up update:** 18 December 2026 — registration closing must precede the festival start; the date-rule tests and documentation now reflect this clarification.  
**Scope:** Current workspace source, manifests/lockfiles, documentation, tests, and existing `UTFF.zip`.  
**Overall:** **NOT READY FOR FINAL CERTIFICATION.** Participant-only registration and configuration fixes are implemented. The clean dependency install, automated tests, and frontend production build pass. On the follow-up run, the frontend responded on port 5173 and the API connected using the locally configured MongoDB URI and listened on port 5000. The examination PDF and Git metadata are absent, so PDF compliance and committed-secret history cannot be verified.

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
| Git credential-history check | **NOT VERIFIED** | The workspace has no `.git` metadata, so tracked files, branches, and commit history could not be examined. No common embedded MongoDB credential or password-assignment patterns were found in scanned source/docs; this does not prove credentials were never committed elsewhere. |
| Lockfiles and platform-specific Rollup dependency | **PASS** | Root/client/server lockfiles match their manifests. Linux GNU Rollup is present as a platform-optional dependency, alongside the Windows optional package; no Linux-only dependency was hardcoded. A clean Windows lockfile installation succeeded. |
| Automated server tests | **PASS** | `npm test`: 31 passed, 0 failed after the date-rule follow-up. Includes participant-only registration/admin account creation, production config validation, event-state boundaries, catalog ordering, calendar and event rules, and registration tests. |
| Clean install and frontend build | **PASS** | In an isolated clean copy, `npm run install:all` and `npm run check` succeeded. The follow-up Vite production build also passed. npm reported zero vulnerabilities in each installed package tree. |
| Backend startup / database connection | **PASS (configured development run)** | `npm run dev --prefix server` connected using the existing `server/.env` and listened on port 5000. A non-database probe returned the expected 404 and the configured frontend origin passed CORS. No business API route was called. The separate embedded-MongoDB mode still fails on this host because its binary requires the missing Microsoft Visual C++ runtime. |
| Examination-PDF compliance | **NOT VERIFIED** | No examination PDF was present in the workspace or current archive. The listed requirements were source-reviewed where possible, but the stated primary source of truth could not be checked. |
| Live dev-server smoke checks | **PASS** | Frontend root, transformed React entry, and React dependency modules returned HTTP 200 on port 5173. The API listened on port 5000, accepted the configured frontend origin, and returned the expected 404 for a non-existent probe route. No business API route was called. |
| Browser/role/API integration checks | **NOT VERIFIED** | No database-backed business endpoint or authenticated role flow was exercised. Direct-route refresh, live role enforcement, ownership, database persistence/concurrency, and browser behavior still need a dedicated test database and manual/browser checks. |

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

## Business-rule review

Registration windows require opening before closing and closing strictly before 00:00 PKT on the first festival date. Festival-date changes are checked against existing registration closings and scheduled occurrence dates, and the first publication locks the festival dates. Event occurrence dates remain within the festival's three days and use separate PKT start/end times. Stored-clock state boundaries, catalog ordering/tie-breaking, event capacity/fee/code validation, draft visibility, owner checks, publication restrictions, and same-fee competition overlap logic remain represented in source and covered by focused unit tests. The overlap suite includes a 500-schedule differential check and a 10,000-window stress case.

This is not a full acceptance pass: the assignment PDF is unavailable and no live database-backed API suite was run. Do not treat source review or unit tests as proof of all the examination requirements.

## Security and package checks

- No `.env` values were displayed, copied into source/report, or packaged. The supplied `server/.env` was left in place and used only to start the local API; the explicit request not to delete it was respected.
- The existing `UTFF.zip` contained 65 entries and no `.env`, `node_modules`, or `client/dist` entries.
- Source/documentation text scanning found no common embedded MongoDB credential URI or password-assignment pattern. Since Git metadata is absent, this does not establish whether any credential appeared in a remote repository or earlier history.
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
4. Provide and review the examination PDF before marking requirement-by-requirement compliance as complete.
5. Inspect Git history/remote in the actual repository and rotate any previously exposed MongoDB password separately.
6. Install the Microsoft Visual C++ runtime only if the optional embedded-MongoDB mode is needed on this Windows host.
