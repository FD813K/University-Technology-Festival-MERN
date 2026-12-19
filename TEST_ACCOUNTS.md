# Teacher Testing Accounts

The demo seed creates accounts for each application role. Use a disposable
development database when preparing these accounts.

| Email | Role | What to test |
|---|---|---|
| `admin@techfest.edu` | Administrator | Festival clock/configuration, user list and controls |
| `organizer1@techfest.edu` | Organizer | Manage events owned by organizer 1 and view entries |
| `organizer2@techfest.edu` | Organizer | Manage events owned by organizer 2 and view entries |
| `judge@techfest.edu` | Judge 1 | Assigned competition evaluation and private drafts |
| `judge2@techfest.edu` | Judge 2 | Assigned competition evaluation and private drafts |
| `judge3@techfest.edu` | Judge 3 | Assigned competition evaluation and private drafts |
| `participant1@techfest.edu` | Participant (Division A) | Registration, teams, invitations, waiting list and notifications |
| `participant2@techfest.edu` | Participant (Division B) | Cross-account team and invitation flows |

## Passwords

Passwords are deliberately not stored in this repository. A password in a
public README would give anyone access to the corresponding account.

For a fresh local test database:

1. Configure `MONGO_URI` in `server/.env` to point to a dedicated disposable
   MongoDB replica set. Do not use production or personal data.
2. Leave the eight `SEED_*_PASSWORD` variables unset for a local development
   seed, then run:

   ```powershell
   npm.cmd run seed
   ```

3. The seed prints a randomly generated password for each account exactly
   once. Save those values securely and share them with the teacher through a
   private channel, not a Git commit or public issue.

Alternatively, set these variables in the private `server/.env` before
seeding, using a distinct strong password for each:

```text
SEED_ADMIN_PASSWORD=
SEED_ORGANIZER1_PASSWORD=
SEED_ORGANIZER2_PASSWORD=
SEED_JUDGE_PASSWORD=
SEED_JUDGE2_PASSWORD=
SEED_JUDGE3_PASSWORD=
SEED_PARTICIPANT1_PASSWORD=
SEED_PARTICIPANT2_PASSWORD=
```

Keep actual values out of source control. The seed script will not print
configured passwords. Share them with the teacher privately.

The seed refuses to modify a non-empty database. Do not use `--reset` unless
the database is disposable and its existing users and festival configuration
may be cleared. A local demo can instead use the seeded accounts from its own
fresh database; its data disappears when the server stops.

## Running the application

From the repository root, install dependencies and start both apps:

```powershell
npm.cmd run install:all
npm.cmd run dev
```

Open `http://localhost:5173` and sign in using one of the emails above and its
privately supplied password. The API runs at `http://localhost:5000`.
