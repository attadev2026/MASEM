# MASEM — Multi-Agent Smart Energy Manager

[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-Backend-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-Agents-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![IoT / ESP32](https://img.shields.io/badge/IoT-ESP32-E7352C?logo=espressif&logoColor=white)](https://www.espressif.com/)
[![MQTT](https://img.shields.io/badge/MQTT-Telemetry-660066?logo=eclipse-mosquitto&logoColor=white)](https://mqtt.org/)
[![CSS](https://img.shields.io/badge/CSS-Responsive-1572B6?logo=css3&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/CSS)

## Executive Summary

MASEM (Multi-Agent Smart Energy Manager) is a smart-energy prototype with a React/Vite operations dashboard, PostgreSQL-backed operator accounts and allocation runs, and an optional read-only MQTT telemetry pipeline. A Python collector validates meter messages and forwards readings to the Node.js API; the IoT Monitor displays the latest saved readings.

The repository includes read-only ESP32/PZEM firmware and an optional authenticated local MQTT broker. Real readings remain unavailable until compatible hardware is installed, configured, and connected to the telemetry stack. Dashboard sample loads remain examples; no relay or load-control commands are implemented.

---

## Implementation Status

| Layer | Repository State | Verified Entry Point |
|---|---|---|
| React/Vite dashboard | Six operational pages plus sign-in/sign-up | `masem-frontend/src/App.jsx` |
| ESP32 + PZEM firmware | Read-only PlatformIO firmware; five-second UTC telemetry publish | `iot/iot/esp32_mqtt/` |
| Local MQTT broker | Optional authenticated Mosquitto Compose service with per-device publish ACLs | `masem-backend/mqtt/` |
| Python telemetry collector | Read-only MQTT subscriber, validates readings, and forwards them over authenticated HTTPS/HTTP | `masem-agents/masem_agent/collector.py` |
| Node.js API | PostgreSQL-backed auth, persistent sessions, allocation runs, health check, and protected telemetry ingestion/latest-reading endpoints | `masem-backend/src/server.js` |
| Demo database | PostgreSQL migrations for energy model, persistent sessions, allocation ownership, and device telemetry | `masem-backend/database/migrations/` |
| Deployment and CI | Docker image, Compose stack, Render Blueprint, GitHub Actions tests, and firmware build | `Dockerfile`, `render.yaml`, `.github/workflows/ci.yml` |

The status table distinguishes implemented software from hardware that still needs local installation and validation.

---

## Key Features

- **Interactive energy allocation:** Simulates five campus loads with critical, standard, and flexible priorities.
- **Capacity balancing:** Adjust the available site capacity and immediately see suggested load allocations.
- **Saved allocation runs:** The authenticated **Run balancing cycle** action recalculates from the PostgreSQL demo load data, writes the result, per-load outcomes, and audit event to PostgreSQL, and restores the operator's latest run after refresh.
- **Six dashboard pages:** Operational Overview, IoT Monitor, Agent Ledger, Cluster Lab, Vault Health, and Contact Desk.
- **Explainable operations ledger:** Shows fresh telemetry, saved allocation runs, and measured readings; these are deterministic software roles, not autonomous AI agents.
- **Live vault checks:** Reports API/database health, authentication implementation, telemetry-token configuration, SMTP configuration, and saved activity from backend responses.
- **Scenario lab:** Compares peak-demand, reduced-supply, and low-demand allocation scenarios locally.
- **Repository readiness view:** Distinguishes existing database/schema scaffolding from integrations that are not implemented.
- **Contact request form:** Opens WhatsApp with a prefilled support request after the operator submits the form; the operator reviews and sends it there. MASEM does not store or send the message.
- **Account access:** Email/password signup and sign-in with PostgreSQL persistence, bcrypt password hashes, persistent HttpOnly sessions with no server-side expiry, and rate-limited auth endpoints.
- **Password recovery:** One-hour, single-use reset links; SMTP email in configured deployments and a local-only link for development. Resetting a password revokes all active sessions.
- **Deployment workflow:** Docker Compose for local full-stack runs, a Render Blueprint, and CI checks for tests, migrations, frontend builds, and container builds.
- **Read-only telemetry integration:** An optional Python MQTT subscriber validates messages for registered sample devices and stores their readings in PostgreSQL. It never publishes MQTT messages.
- **Physical meter prototype:** ESP32/PZEM firmware publishes real meter readings to a local authenticated MQTT broker; install and validate mains-connected hardware with a qualified electrician.

Hardware readings are live only after a compatible meter publishes the documented MQTT topic and payload to a configured broker and the collector is running. Overview load values, activity chart, and gateway signal bars remain explicitly labelled demo data; the Agent Ledger uses saved API readings and allocation runs.

## Rule-Based Allocation Simulation

The frontend implements a local demonstration of the allocation policy:

1. Read the enabled loads and the operator-selected site capacity.
2. Allocate available power to critical loads first.
3. Allocate remaining capacity to standard and then flexible loads.
4. Report curtailed demand and show the rule explanation in the dashboard.

| Condition | Intended Response |
|---|---|
| Demand within available capacity | Supply enabled loads up to their requested demand |
| Demand exceeds available capacity | Protect critical loads, then curtail lower-priority demand |
| Load disabled in the scenario | Exclude it from the simulated allocation |
| Capacity adjusted | Recalculate the suggested allocation locally |

The Overview's energy readings and editable load state use frontend sample data. Its **Run balancing cycle** sends the selected capacity and enabled sample loads to the authenticated API; the API recalculates from the PostgreSQL sample schema and persists the resulting run, line items, and audit record. The simulation does not use incoming meter readings, publish control commands, or provide production safety guarantees. The IoT Monitor displays separate read-only readings received through the telemetry pipeline. Cluster Lab comparisons remain local-only simulations.

---

## Target System Architecture

```mermaid
flowchart LR
    A["Arduino + PZEM<br/>Electrical telemetry"] --> B["ESP32/MQTT Gateway<br/>Wi-Fi transport"]
    B -->     C["MQTT Broker<br/>Read-only telemetry"]
    C --> D["Python Collector<br/>Validate and forward"]
    D --> E["Node.js Backend<br/>REST API"]
    E --> F["PostgreSQL<br/>Energy schema and operator accounts"]
    E --> G["React/Vite Dashboard<br/>Port 8080"]
    G -->|REST action| E

    classDef hardware fill:#F5E6D8,stroke:#C84B31,color:#1F2937;
    classDef edge fill:#E2ECF4,stroke:#2878A5,color:#1F2937;
    classDef agent fill:#EDE3F5,stroke:#7C3AED,color:#1F2937;
    classDef backend fill:#DCF0E3,stroke:#15803D,color:#1F2937;
    classDef ui fill:#DBEAFE,stroke:#2563EB,color:#1F2937;

    class A hardware;
    class B,C edge;
    class D agent;
    class E,F backend;
    class G ui;
```

**Current runtime:** React/Vite renders the dashboard and authentication pages. The Node.js API serves the production frontend, manages operator sessions, persists authenticated Overview allocation runs, and accepts device readings using a separate ingest token. The Python collector only subscribes to MQTT telemetry and forwards validated data. The IoT Monitor reads saved values from the API; no equipment commands are issued.

**Hardware-dependent:** Meter installation, broker/device credentials, device topic configuration, and end-to-end testing with actual hardware still need local commissioning.

---

## Complete Tech Stack

### Hardware / IoT

| Technology | Current/Planned Role |
|---|---|
| PZEM-004T v3 | Electrical measurements consumed by the ESP32 firmware |
| ESP32 | PlatformIO firmware reads the meter and sends five-second read-only MQTT telemetry in `iot/iot/esp32_mqtt/` |
| Mosquitto | Optional authenticated local broker with per-device ACLs in `masem-backend/mqtt/` |
| MQTT | Read-only telemetry transport; credentials are supplied by the operator |
| Relays/load controllers | Not implemented; this software does not control physical loads |

### Python Background Agents

| Technology | Target Role |
|---|---|
| Python | Validate subscribed telemetry and forward readings |
| Paho MQTT | Subscribe to `masem/v1/sites/+/devices/+/telemetry`; no publish operation is used |
| REST client | Submit readings to the token-protected backend telemetry endpoint |

The collector validates topic, timestamp, quality, payload size, and bounded non-negative measurements. The API accepts only registered sample device IDs, stores readings in PostgreSQL, and serves the latest reading to signed-in dashboard operators. The Agent Ledger derives its states and readings from the saved telemetry and allocation APIs; policy evaluation remains deterministic and operator-triggered, not autonomous AI. Automatic device control is not implemented.

### Node.js Backend

| Technology | Target Role |
|---|---|
| Node.js + Express | REST API and static frontend server |
| bcryptjs | Hash account passwords before storage |
| Nodemailer | SMTP password-reset email delivery |
| HttpOnly cookie sessions | Store only a SHA-256 token hash in PostgreSQL |
| express-rate-limit + Helmet | Limit auth attempts and set HTTP security headers |
| Read-only telemetry API | Token-protected ingestion and authenticated latest-reading endpoint |
| PostgreSQL / `pg` | Store operator accounts, sessions, allocation runs, and device readings |

The running API supports signup, sign-in, session lookup/logout, health checks, one-time password-reset requests/confirmation, allocation persistence, and telemetry ingestion/latest readings. SMTP credentials are required to deliver reset links by email in production. MQTT is handled by the separate Python collector; Socket.io and email verification are not implemented.

### React/Vite Frontend

| Technology | Actual Implementation |
|---|---|
| React 18 | Component UI and interactive local simulation state |
| Vite 8 | Development/build tooling |
| CSS | Responsive dashboard styling in `src/App.css` |
| HTTP integration | Auth, allocations, and the IoT Monitor use the same-origin Node.js API |

---

## Project Folder Structure

```text
MASEM/
├── .github/
│   └── workflows/
│       └── ci.yml                 # Unit/integration tests, build, container build
├── .dockerignore
├── .gitignore
├── Dockerfile                     # Multi-stage production image
├── package-lock.json
├── package.json                   # npm workspace scripts
├── render.yaml                    # Render web service + PostgreSQL Blueprint
├── README.md
├── iot/
│   └── iot/
│       └── esp32_mqtt/           # ESP32/PZEM read-only firmware and PlatformIO project
├── masem-agents/
│   ├── masem_agent/collector.py  # Read-only MQTT telemetry collector
│   ├── tests/test_collector.py   # Collector parsing tests
│   ├── Dockerfile
│   └── requirements.txt
├── masem-backend/
│   ├── .env.example              # Local database/API settings template
│   ├── docker-compose.yml        # PostgreSQL + API services
│   ├── mqtt/                     # Local Mosquitto config and per-device ACL
│   ├── package.json
│   ├── src/
│   │   ├── app.js                # Auth/health API, security middleware, static host
│   │   ├── auth-store.js         # PostgreSQL account/session queries
│   │   ├── allocation-store.js   # Persisted, operator-owned allocation runs
│   │   ├── telemetry-store.js    # PostgreSQL meter readings
│   │   ├── database.js           # Connection pool and migrations
│   │   ├── password-reset-mailer.js # SMTP reset-email delivery
│   │   └── server.js             # API entry point
│   ├── database/
│   │   └── migrations/
│   │       ├── 001_initial_schema.sql
│   │       ├── 002_authentication.sql
│   │       ├── 003_persistent_sessions_password_resets.sql
│   │       ├── 004_allocation_run_ownership.sql
│   │       └── 005_read_only_device_telemetry.sql
│   └── test/
│       ├── auth.test.js
│       └── database.test.js
└── masem-frontend/
    ├── public/
    └── src/
        ├── App.css               # Responsive dashboard styling
        ├── App.jsx               # Auth, six dashboard pages, and local allocation simulation
        └── main.jsx              # React entry point
    ├── package.json
    └── vite.config.js
```

The frontend dashboard and sign-in/sign-up flows are implemented in `App.jsx` and styled in `App.css`.

---

## Local Installation and Run

### Prerequisites

- Node.js 24 or newer
- npm
- Docker Desktop with Docker Compose for the complete local stack
- GitHub account/repository and Render account only if deploying to Render

### 1. Install Workspace Dependencies

From the project root:

```powershell
npm install
```

### 2. Run the Full Stack Locally with Docker

Copy the environment template, set a private local database password in both `POSTGRES_PASSWORD` and the password portion of `DATABASE_URL`, then start the services:

```powershell
Copy-Item .\masem-backend\.env.example .\masem-backend\.env
notepad .\masem-backend\.env
Set-Location .\masem-backend
docker compose up --build
```

Keep this command in the foreground while using the app; press `Ctrl+C` to stop it. Open `http://localhost:8080`, choose **Create account**, and register an operator. Migrations run automatically when the API starts. The API and frontend are served from one origin; PostgreSQL is exposed only on `127.0.0.1:5433`. In local Docker Compose, the reset form returns a development-only link on screen. Configure SMTP to send reset emails instead.

`docker compose down` stops the services without deleting the database volume. Keep `.env` private; never publish the template password as a real deployment secret.

### Optional: Run the Physical Meter Telemetry Path

The repository includes an optional local Mosquitto broker, a read-only ESP32/PZEM firmware project, and the existing Python → API → PostgreSQL → dashboard telemetry path. First configure a private `masem-backend/.env`; set a random `MQTT_PASSWORD` for the `collector` account and generate a unique API token of at least 32 characters for `TELEMETRY_INGEST_TOKEN`:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

The collector's broker password and API token must match their respective services. Keep both private.

From `masem-backend`, create the broker's hashed password file interactively (Mosquitto prompts for each password). The collector account must match `MQTT_PASSWORD`; add a device account whose password matches the firmware's `MQTT_PASSWORD`:

```powershell
docker run --rm -it -v "${PWD}\mqtt:/mosquitto/config" eclipse-mosquitto:2 mosquitto_passwd -c /mosquitto/config/passwordfile collector
docker run --rm -it -v "${PWD}\mqtt:/mosquitto/config" eclipse-mosquitto:2 mosquitto_passwd /mosquitto/config/passwordfile GW-NORTH-019
```

The broker defaults to loopback-only. For the ESP32 to reach it, set `MQTT_BIND_IP` to the host's private LAN IP in `.env`, allow port `1883` only from the trusted IoT LAN in the host firewall, and use that same IP as `MQTT_HOST` in `iot/iot/esp32_mqtt/include/secrets.h`. Do not expose this plaintext demo broker to the internet or an untrusted network. Create `include/secrets.h` from `include/secrets.example.h`, then set the Wi-Fi credentials and matching device MQTT credentials. The example uses the already-registered `north-campus` device `GW-NORTH-019`.

Start the full stack and local broker/collector with:

```powershell
Set-Location .\masem-backend
docker compose --profile telemetry --profile local-broker up --build
```

The collector subscribes only to `masem/v1/sites/+/devices/+/telemetry`; it never publishes commands. Devices may publish only their own registered topic according to `mqtt/acl`. Each payload needs a timezone-qualified ISO-8601 `measuredAt`, numeric non-negative `powerKw`, and `quality` set to `valid` or `estimated`. The authenticated IoT Monitor refreshes stored readings every five seconds. See [the ESP32/PZEM setup guide](iot/iot/esp32_mqtt/README.md) for firmware build, meter safety, and hardware requirements.

For a remote broker, set `MQTT_HOST`, `MQTT_PORT`, credentials, and `MQTT_TLS=true` in `.env`, and set `TELEMETRY_NODE_ENV=production`; then start only the `telemetry` profile. The production collector requires authentication and TLS.

For local development without Docker, install `masem-agents/requirements.txt` in a Python environment, set `MQTT_HOST`, `TELEMETRY_INGEST_TOKEN`, and (when needed) the broker settings in the shell, then run `python -m masem_agent.collector` from `masem-agents` while the Node API is running. Set `MASEM_API_URL` if the API is not at `http://127.0.0.1:8081`.

### 3. Run Frontend/Backend in Developer Mode

Start only the database first:

```powershell
Set-Location C:\Atta-Projects\MASEM\masem-backend
docker compose up database
```

Keep the database command running in its terminal. With the same `.env` file configured, start the API and frontend in two additional project-root terminals. Stop each process with `Ctrl+C` when done:

```powershell
# Terminal 1
npm run dev:api
```

```powershell
# Terminal 2
npm run dev
```

The Vite server runs on port `8080` and proxies `/api` requests to the Node API on port `8081`.
The project is configured for Brevo SMTP (`smtp-relay.brevo.com`, port `587`). Without credentials, local password-reset requests display a development-only reset link. To send actual email, create a Brevo sender, then set `SMTP_USER`, `SMTP_PASSWORD` (the SMTP key), `SMTP_FROM` (a verified sender), and `APP_BASE_URL` in `masem-backend/.env`; keep the SMTP key private.

### 4. Tests and Production Build

```text
npm test
npm run build
```

The backend tests use in-memory repositories for API behavior. Set `TEST_DATABASE_URL` to an isolated PostgreSQL test database to run schema migrations and persistence checks for sessions, allocations, and telemetry; `npm test` also runs the Python collector tests. The GitHub Actions workflow starts PostgreSQL and runs the suites automatically.

### 5. Deploy with Render

`render.yaml` defines one Docker-based web service and a private PostgreSQL database. To deploy:

1. Push this repository to a GitHub repository.
2. In Render, create a Blueprint from that repository and inspect the planned resources and current pricing.
3. Apply the Blueprint, wait for the `/api/health` check to pass, and use the generated HTTPS URL.
4. Configure a custom domain and review backups, retention, and account-access policies before production use.

The Blueprint uses paid compute/database plans and prompts for `APP_BASE_URL`, SMTP credentials/sender, and `TELEMETRY_INGEST_TOKEN`. It is preconfigured for Brevo SMTP on port `587`. Set `APP_BASE_URL` to the final HTTPS service URL, provide a unique token of at least 32 characters, and add your SMTP login, SMTP key, and verified sender; reset-email delivery remains unavailable until those values are set. No cloud account is linked or resources are created by this repository; deployment requires your Render account and approval of its current charges.

### Remaining Physical Validation

Physical hardware is not present in the repository or connected to this development environment. The firmware and broker configuration are implemented, but actual wiring, meter accuracy, Wi-Fi reachability, broker credentials, and end-to-end operation still require the specified components and a local commissioning test. The telemetry path is read-only and currently accepts only the documented sample site/device IDs. Dashboard load toggles and allocation remain demonstrations; no relay commands are implemented. Do not connect this prototype to relays or use its readings for protection or safety decisions.

---

## Dashboard Screenshots

Add screenshots after capture and commit the image files under `docs/screenshots/`.

| View | Screenshot File |
|---|---|
| Energy Overview | `docs/screenshots/overview.png` |

Add final screenshots here using:

```markdown
![Overview Dashboard](docs/screenshots/overview.png)
```

## Live Demo

- **Deployment URL:** Not deployed; use the Render Blueprint after reviewing its paid resource plans
- **Demo Video:** Not published
- **API health:** `GET /api/health`
- **Authentication API:** `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/password-reset/request`, `POST /api/auth/password-reset/confirm`

## Operator Details

An operator account is required to open the dashboard. Accounts and hashed session tokens are stored in PostgreSQL; sessions do not expire automatically and end when the operator signs out, the password is reset, or the account is removed. Browsers and users can still clear stored cookies. Authenticated Overview allocation runs and validated telemetry readings are stored in PostgreSQL. Readings are only real when a configured device and broker are actively supplying them. No load commands are sent. The WhatsApp support link opens a prefilled message to the configured number, but does not send it without the operator's action.

## Security

- Passwords are hashed with bcrypt; the raw session token is held in a persistent HttpOnly, SameSite=Lax cookie while only its SHA-256 hash is stored in PostgreSQL.
- Password-reset tokens are one-time, hashed in PostgreSQL, expire after one hour, and are emailed through the configured SMTP provider. Configure SMTP secrets and an HTTPS `APP_BASE_URL` in production.
- Authentication endpoints are rate limited; production cookies use the Secure attribute and Helmet supplies security headers.
- Email verification is not configured. Permanent sign-in sessions increase risk on shared devices: always sign out on shared computers, and do not treat this prototype as a production identity system without a security review.
- Keep Wi-Fi, broker, database, API, and cloud credentials out of source control. `.env` files are ignored. The WhatsApp support number is a public contact detail.
- Validate every MQTT payload before persistence; telemetry is read-only.
- Allow only registered device IDs and approved topics.
- Do not connect simulated load toggles to physical relays without authenticated, authorized, audited control endpoints and independent safety interlocks.
- Enter fail-safe mode when critical telemetry or broker connectivity is lost.
- Preserve an audit trail for agent decisions.

## Contributing

1. Create a focused feature branch.
2. Run `npm test` and `npm run build`.
3. Keep firmware, agents, backend, and UI changes independently reviewable.
4. Update this README when APIs, environment variables, or integrations change.

## License

This Final Year Project is licensed under the MIT License. See [LICENSE](LICENSE).