# SeatSecure

A secure event booking application with seat availability, booking management, and backend APIs.

# SeatSecure — Event discovery & fair-capacity booking

A responsive React + Vite event-booking app connected to a FastAPI + SQLAlchemy API. Includes seeded sample events, authentication, live availability, temporary seat holds, idempotent confirmation, booking cancellation and organiser event publishing.

## What's included

- Editorial-style responsive website with search, category filters and event detail / booking modal
- Six sample events seeded automatically on the first run
- Attendee registration/login and organiser registration/login
- Editable user profiles with JPEG, PNG or WebP profile pictures
- Event creation and editing for organiser accounts, including optional event image uploads
- Organiser event manager for updating or cancelling hosted events
- Seat hold + confirmation workflow; server enforces inventory inside a database transaction
- Booking history and cancellation
- PostgreSQL-ready backend and cloud deployment blueprint (`render.yaml`)

## Run locally in VS Code

Requirements: Python 3.11+, Node.js 20+.

### 1. Backend

Open a terminal in the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload
```

If PowerShell blocks activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` and activate again. The default local database is SQLite (`backend/seatsecure.db`). On first start, six sample events are inserted automatically. API docs: http://127.0.0.1:8000/docs

### 2. Frontend

Open a second VS Code terminal at the project root:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173). The frontend calls `http://127.0.0.1:8000` by default. Keep both terminals running while developing.

### Let other devices on your network connect

Use the computer's LAN IP address (for example `192.168.1.40`) instead of `localhost`:

1. Set `VITE_API_URL=http://192.168.1.40:8000` in `frontend/.env`.
2. Set `FRONTEND_ORIGINS=http://192.168.1.40:5173` in `backend/.env`.
3. Start the API with `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
4. Start Vite with `npm run dev -- --host 0.0.0.0`.
5. Allow ports 5173 and 8000 through the computer's firewall, then open `http://192.168.1.40:5173` from the other device.

### Run on a Docker-capable server

The Docker Compose setup runs the frontend, API and persistent PostgreSQL database together. It works on Docker-capable Linux servers and locally with Docker Desktop.

1. Install Docker Engine with the Compose plugin (or Docker Desktop).
2. Copy `.env.example` to `.env` and set unique `POSTGRES_PASSWORD` and `SECRET_KEY` values.
3. For public access, set `PUBLIC_API_URL` to the API's public URL, `FRONTEND_ORIGIN` to the frontend's public origin, and use HTTPS URLs when serving the frontend over HTTPS. For LAN testing, use the server's LAN IP instead of `localhost`.
4. Start the services from the project root:

   ```sh
   docker compose up --build -d
   ```

5. Open the frontend at `http://SERVER_ADDRESS:8080` (or the configured `WEB_PORT`). The API is available at `http://SERVER_ADDRESS:8000` (or `API_PORT`).

The API URL is embedded in the frontend at build time, so rebuild after changing `PUBLIC_API_URL`. Keep `.env` private. The PostgreSQL service is not exposed directly to the network; database data persists in a Docker volume. For internet-facing use, configure HTTPS and firewall rules on the server or reverse proxy.

## Demo flow

1. Open the website; sample events are visible without signing in.
2. Select an event and reserve seats. Sign in or create an attendee account when prompted.
3. A seat hold is created and confirmed through the API. Open **My bookings** to view or cancel it.
4. To publish an event, create an account and select **Event organiser**. Organiser accounts can publish events from **Host an event** and manage them from **My events**.

## Deploy so it runs online (not only on your PC)

The included `render.yaml` is a Render Blueprint for a hosted FastAPI service, static React site and managed PostgreSQL database.

1. Push the `seatsecure` folder to a GitHub repository.
2. In Render, choose **New → Blueprint**, connect the repository and apply `render.yaml`.
3. When prompted for `VITE_API_URL`, enter the public URL of the `seatsecure-api` web service (for example `https://seatsecure-api.onrender.com`).
4. After the static site is created, open the backend environment settings and set `FRONTEND_ORIGINS` to the exact public frontend URL shown by Render (instead of `*` for a tighter production CORS policy).
5. Redeploy the backend and frontend. Test `/health`, sign-up, event listing, booking and cancellation on the public site.

You need your own GitHub and hosting accounts to publish it. I cannot deploy it under your account or create cloud resources without your access/approval. The app is portable: the frontend can be hosted on a static host and the API on any Python host with PostgreSQL. Do not use SQLite for production or concurrency testing.

## Environment variables

Backend (`backend/.env`):

```env
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE
SECRET_KEY=replace-with-a-long-random-secret
FRONTEND_ORIGINS=http://localhost:5173
HOLD_TTL_SECONDS=120
```

Frontend (`frontend/.env`):

```env
VITE_API_URL=http://127.0.0.1:8000
```

## Important implementation notes

- A conditional SQL `UPDATE` reserves inventory only if `held_count + booked_count + requested <= capacity`; the counter update and hold insertion are in the same transaction.
- Expired holds are released before event availability is listed or new holds are created.
- Confirmation requires an idempotency key and database uniqueness constraints prevent duplicate bookings.
- Hold and booking cancellation endpoints enforce authenticated ownership.
- Event organisers can upload JPEG, PNG or WebP cover images up to 5 MB. Image files are stored in the database and served through the API.
- Signed-in users can update their name, email and profile picture from the profile button. Profile pictures use the same validated image storage as event cover images.
- Deleting a hosted event cancels it, releases active holds, marks confirmed bookings cancelled, and preserves booking history. Cancelled events are removed from discovery and cannot be booked.
- Availability is calculated from the persisted counters. Run the automated tests and concurrency checks against PostgreSQL before treating a production deployment as verified.

## Fresh local database after upgrading

If you ran an earlier SeatSecure version before adding event metadata, stop the backend and delete `backend/seatsecure.db` once. Restart the backend to create the updated schema and seed the sample events. This deletes only the local demo data.
