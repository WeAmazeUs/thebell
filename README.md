# Nest Doorbell Dashboard

A personal dashboard for a Google Nest doorbell. It shows camera status, doorbell history, browser alerts, and an on-demand live view. A ring opens the live view on its own.

GitHub Pages hosts the static dashboard. The API, database, Google OAuth secret, and live-stream signaling run at home with Docker. Pages cannot run that server.

## What you get

- One household account, with a bcrypt password hash and a signed session token
- Camera status, last ring, connection status, and an event log
- Live WebRTC view, fullscreen, and automatic reconnect
- Browser notifications, a doorbell chime, and mute
- Google Smart Device Management (SDM) sign-in, token refresh, and device sync
- Doorbell, motion, and person events from a Pub/Sub pull subscription
- SQLite history through Prisma
- Helmet, rate limits, and optional HTTPS on the API

## SDM limits

These are limits of Google's API, not of this app. The code keeps a small boundary around them so a future API change has one place to land (`backend/src/google`).

- Live video is WebRTC only. Nest doorbells on the Google Home app do not offer RTSP or HLS through SDM.
- The browser offer must list audio, then video, then a data channel. Audio is receive-only. The answer must be applied within 30 seconds.
- A live session lasts about five minutes. Wired cameras and the wired doorbell can extend it. A battery doorbell cannot. When extension is refused, the app stops the session and starts a new one.
- There is no "list recent events" call. Rings arrive only through Google Cloud Pub/Sub.
- Google-hosted Pub/Sub topics stop on **30 November 2026**. Use a topic in your own Google Cloud project. The publisher is `sdm-publisher@googlegroups.com`.
- Recorded clips are not part of SDM. This dashboard shows live video and event notifications.
- A Device Access project has a one-time registration fee. The project ID in the console is the enterprise ID used as `GOOGLE_PROJECT_ID`. It is not the Google Cloud project name.
- OAuth refresh tokens can be revoked if they go unused for about six months. The API refreshes the token on a schedule while it is running.

## Run it at home

Requirements: Docker, and a Google Cloud OAuth client plus a Device Access project.

```bash
cp .env.example .env
```

Edit `.env`. Generate `JWT_SECRET` with something like `openssl rand -base64 32`. Then:

```bash
docker compose up --build -d
```

Open `http://localhost:8080`. The first visit creates the only account. Further registration is closed.

The site on port 8080 proxies `/api` and Socket.IO to the API, so the backend URL in the dashboard can stay empty.

To run the processes yourself instead of Docker:

```bash
npm --prefix backend ci
npm --prefix backend run db:migrate
npm --prefix backend run dev

npm --prefix frontend ci
npm --prefix frontend run dev
```

The dev UI is `http://localhost:5173` and proxies the API on port 3000. Development builds include a **Test ring** button. Set `ALLOW_EVENT_SIMULATION=false` to hide it. Production hides it unless that variable is `true`.

### HTTPS

GitHub Pages is HTTPS. A page on Pages cannot call an `http://` API (mixed content), and the Google redirect URI has to match exactly. Terminate TLS in front of the API with Caddy, nginx, or a Cloudflare Tunnel, then set:

- `FRONTEND_URL` to the Pages URL, for example `https://YOUR_USER.github.io/thebell`
- `CORS_ORIGINS` to that same origin, without a path: `https://YOUR_USER.github.io`
- `GOOGLE_REDIRECT_URI` to `https://your-api.example.com/api/google/callback`

You can also set `SSL_CERT_PATH` and `SSL_KEY_PATH` and the API will serve HTTPS itself.

## Connect the doorbell

1. Create a [Device Access](https://console.nest.google.com/device-access) project and note its project ID.
2. In Google Cloud, create an OAuth client (Web) for that cloud project. Authorized redirect URI: the value of `GOOGLE_REDIRECT_URI`.
3. Enable the Smart Device Management API.
4. Put the client id, client secret, and Device Access project ID in `.env`.
5. Restart the API, sign in to the dashboard, and choose **Connect Google**. Approve the Nest permissions.
6. Choose **Sync doorbell**.

### Ring events

Create a topic and pull subscription in your Google Cloud project, then let SDM publish to it:

```bash
gcloud pubsub topics create nest-doorbell --message-retention-duration=0s
gcloud pubsub topics add-iam-policy-binding projects/YOUR_CLOUD_PROJECT/topics/nest-doorbell \
  --member="group:sdm-publisher@googlegroups.com" \
  --role="roles/pubsub.publisher"
gcloud pubsub subscriptions create nest-doorbell-pull --topic=nest-doorbell
```

In the Device Access console, enable events with the topic `projects/YOUR_CLOUD_PROJECT/topics/nest-doorbell`.

Create a service account that can pull the subscription, download its JSON key, and save it as `secrets/pubsub.json`. In `.env`:

```env
PUBSUB_SUBSCRIPTION=projects/YOUR_CLOUD_PROJECT/subscriptions/nest-doorbell-pull
GOOGLE_APPLICATION_CREDENTIALS=/secrets/pubsub.json
```

Docker Compose mounts `./secrets` at `/secrets`. Outside Docker, point `GOOGLE_APPLICATION_CREDENTIALS` at the real file path. Restart the API. Press the doorbell. The dashboard should chime, notify, and open live view.

Without the subscription, on-demand live view still works after you connect Google. Rings will not.

## GitHub Pages

The workflow `.github/workflows/pages.yml` builds the frontend and deploys it with GitHub Actions. The site path is `/thebell/` because that is the repository name. CI (`.github/workflows/ci.yml`) typechecks the UI and tests the API.

After the first successful deploy, the dashboard is at:

`https://YOUR_USER.github.io/thebell/`

On that site, open **Backend** and set the HTTPS URL of the home API. You can instead set a repository variable named `VITE_API_BASE_URL` before a build; a URL saved in the browser overrides it.

The Pages site is a static shell. It does not contain the OAuth secret, the database, or video. Those stay on the home server, behind the account password. The page sends `noindex`.

## Security

- Do not commit `.env` or `secrets/`.
- The first account wins. Pick a long password.
- Sessions are bearer tokens in the browser. Sign out on a shared computer.
- Auth routes are rate limited, and the API sends Helmet headers.
- Trust is set for one reverse-proxy hop so rate limits see the client address.
- Logs redact passwords, tokens, and stream descriptions.

## Environment

See `.env.example`. `GOOGLE_PROJECT_ID` is the Device Access project ID.

## Tests

```bash
npm --prefix backend test
npm --prefix frontend run build
```
