# CampusHub

CampusHub is a student-first campus information workspace. It keeps campus information, course requirements, people and places, how-to guides, saved actions and issue reports in one responsive web app.

## What is included

- Responsive student dashboard with a searchable campus information library.
- Category filters, all-term search and relevance-ranked results, with the information source, last-updated date and confirmation state visible on each entry.
- Student registration and sign-in with hashed passwords and server-side sessions.
- PostgreSQL-backed profiles, campus information, saved actions and issue reports. These follow the account across browsers and devices.
- Personal My Actions list with To do / Completed filters, completion toggles and remove / clear-completed actions.
- Separate people and campus locations sections, including consultation details, course spaces and step-by-step guides.
- Administrator workspace for viewing student reports, updating report status, adding campus information and confirming entries.
- Preloaded campus information so the first launch is populated. Entries begin in the “Needs confirmation” state until an administrator reviews them.
- Render Blueprint (`render.yaml`) that creates the web service and PostgreSQL database together.

## Deploy to Render

1. Download and extract the project ZIP.
2. Create a new GitHub repository and upload the extracted files. The `render.yaml` file must be in the repository root.
3. In Render, choose **New → Blueprint** and connect the GitHub repository.
4. When Render asks for the secret environment variables, enter:
   - `ADMIN_EMAIL`: the email address to use for the first administrator account.
   - `ADMIN_PASSWORD`: a unique password of at least 12 characters. Use a password manager and do not reuse a personal password.
5. Review the services and apply the Blueprint. Render creates the `campushub` web service and `campushub-db` PostgreSQL database in Singapore. The Blueprint uses a free web service plus a small paid PostgreSQL plan so saved accounts and campus records do not expire with the free database limit. The app initializes its tables and starter information during startup.
6. Open the generated `https://…onrender.com` URL. Sign in using the administrator email and password you supplied. Students can create their own accounts from the sign-in screen.
7. From **Manage information**, review the starter records, confirm the entries whose source is correct, publish any institution-specific corrections, and process student reports.

Render's Blueprint specification and database/service options are documented at <https://render.com/docs/blueprint-spec>. The included Blueprint uses Render's free web-service plan, which spins down after 15 minutes without traffic and can take about a minute to wake. Its PostgreSQL database uses the small paid `0.1c-256mb` plan to avoid the 30-day expiry of Render's free Postgres tier. For continuous availability, change the web-service `plan` in `render.yaml` to a paid plan before applying the Blueprint. Check Render's current limits and pricing before deploying.

## Local run

Requirements: Node.js 22+ and PostgreSQL.

```bash
npm install
```

Create a `.env` file in the project root:

```env
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/campushub
SESSION_SECRET=replace-with-a-long-random-secret
ADMIN_EMAIL=admin@yourcollege.edu
ADMIN_PASSWORD=use-a-unique-password-at-least-12-characters
NODE_ENV=development
PORT=3000
```

Then run:

```bash
npm start
```

Open <http://localhost:3000>.

## Important setup notes

- The preloaded campus information is included so the app is populated at first launch. Entries appear as regular information cards and begin with **Needs confirmation** until an administrator checks the source and details.
- Before treating CampusHub as an official campus information source, the administrator should check every starter entry against the responsible college office and update or remove anything that is not accurate. Use current official dates and contact details rather than relying on unreviewed starter content.
- New student accounts are always created with the `student` role. The first administrator account is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD`; admin credentials are not hardcoded in the repository.
- Passwords are hashed with bcrypt. Sessions use HTTP-only, SameSite=Lax cookies stored in PostgreSQL. Login and write endpoints are rate-limited.
- This package does not connect to the institution's ERP, official timetable, email service or identity provider. Those integrations require the institution's APIs and credentials.
- Back up the PostgreSQL database before major changes. Keep `SESSION_SECRET`, database credentials and admin credentials private.

## Main routes

- `GET /api/health` — service and database health check.
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` — account and session management.
- `GET /api/items` — search and list published campus information.
- `/api/actions` — account-specific saved actions.
- `POST /api/reports` — submit an information issue.
- `/api/profile` — update student profile details.
- `/api/admin/*` — administrator-only report and campus information management.

## Validation

Run `npm run check` to check JavaScript syntax. Run `npm start` with a reachable PostgreSQL database to exercise the full service. The `/api/health` endpoint returns `database: connected` when the database is reachable.

## Troubleshooting: account creation shows Request failed (404)

CampusHub must run as a **Render Web Service using Node**, not as a Render Static Site. The browser calls the same-origin endpoint `POST /api/auth/register`, which is implemented in `server.js`.

1. Open `https://YOUR-SERVICE.onrender.com/api/health`.
2. A working app server returns JSON with `status: "ok"` and `database: "connected"`.
3. If that URL returns a Render 404 page, the wrong service type or deployment root is being used. Recreate the service from **New → Blueprint** using this repository, or change the service to a Node Web Service.
4. The GitHub repository root must contain `render.yaml`, `package.json`, `server.js`, and the `public` folder. Inside `public`, both `index.html` and `app.js` must exist. Do not put these files one level down inside another `CampusHub_Render` folder.
5. In the Web Service settings, the build command must be `npm install` and the start command must be `npm start`. The runtime must be Node. Do not create a Static Site for this project.
6. After correcting the service, trigger **Manual Deploy → Deploy latest commit**, wait for it to finish, then hard-refresh the site (Ctrl+Shift+R / Cmd+Shift+R).

If `/api/health` returns `database: "unavailable"` or HTTP 503 instead of 404, the Node server is running but the database connection needs attention. In Render, check that `DATABASE_URL` is populated from the `campushub-db` database and that the database is available. Do not delete the database if it already contains user accounts.
