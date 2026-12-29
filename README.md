# SyncMeet

A modern, full-stack WebRTC video conferencing platform built with **React**, **Material UI**, **Express**, **Socket.IO**, and **MongoDB**.

## Architecture

```mermaid
flowchart LR
    A["Browser (React + WebRTC)"] -->|"REST API (JWT)"| B["Express API (/api/v1/users)"]
    A <-->|"Signaling, Chat, Reactions, Host Controls"| C["Socket.IO Server (Map Room Store)"]
    A <-->|"Peer-to-Peer Audio/Video (STUN/TURN)"| D["Other Participants"]
    B --> E[("MongoDB Atlas")]
```

## Key Features

- **Pre-Join Green Room (Lobby)**
  - Live mirrored camera preview with initials avatar fallback.
  - Real-time microphone level meter (Web Audio API).
  - Camera & microphone device selectors with live switching.
  - One-click invite link copying.
- **Reliable Peer-to-Peer Calling**
  - Clean `RTCPeerConnection` lifecycle (`addTrack` / `ontrack` / `replaceTrack`) with ICE candidate queuing.
  - Optional TURN server configuration via environment variables for cross-network reliability.
  - Smooth screen sharing start/stop (supports both in-app toggle and browser native "Stop sharing").
  - Independent camera/mic probing so a missing device never disables the other.
  - Camera off replaces outgoing video with a blank track (no frozen last frame).
- **Rich In-Call Experience**
  - Responsive grid for 1 to 6+ participants with click-to-pin spotlight layout.
  - Active speaker highlight border using Web Audio API volume analysis.
  - Call duration timer and participant count badge.
  - Raise Hand indicator & floating emoji reactions (`👍 👏 ❤️ 😂 🎉 😮 🔥`).
  - Side drawer with **Ephemeral Room Chat** (cleared automatically when the last participant leaves) + **Export Transcript (.txt)** and **People** list.
  - Keyboard shortcuts: `M` (mute), `V` (camera), `H` (raise hand), `C` (chat).
- **Host Controls**
  - First participant becomes Host (auto-transferred on disconnect).
  - Lock/unlock room, mute participants, and remove participants.
- **Authentication & History**
  - JWT authentication with expiration (`7d`) and server-side logout invalidation (`tokenVersion`).
  - Protected dashboard and meeting history with one-click rejoin and link copy.
  - Strict input validation against NoSQL query injection and prototype-pollution room IDs (`__proto__`, etc.).

## Local Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
# Fill in MONGO_URI, JWT_SECRET, and CLIENT_ORIGIN=http://localhost:3000
npm install
npm run dev
```

Generate a strong `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Health check endpoint: `GET http://localhost:8000/health`

### 2. Frontend

```bash
cd frontend
cp .env.example .env
# Set REACT_APP_BACKEND_URL=http://localhost:8000
npm install
npm start
```

## Environment Variables

### `backend/.env`

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | Server port (default `8000`) |
| `MONGO_URI` | Yes | Your MongoDB Atlas connection string |
| `JWT_SECRET` | Yes | Long random string used to sign JWTs |
| `CLIENT_ORIGIN` | No | Comma-separated allowed CORS origins (default `http://localhost:3000`) |

### `frontend/.env`

| Variable | Required | Description |
| --- | --- | --- |
| `REACT_APP_BACKEND_URL` | No | Backend base URL without trailing slash (default `http://localhost:8000`) |
| `REACT_APP_TURN_URL` | No | Optional TURN server URL (e.g. `turn:global.relay.metered.ca:80`) |
| `REACT_APP_TURN_USERNAME` | No | Optional TURN username |
| `REACT_APP_TURN_CREDENTIAL` | No | Optional TURN credential |

## Deployment Guide

1. **Database — MongoDB Atlas:** Create a free M0 cluster, create a database user, allow network access (`0.0.0.0/0` for cloud hosts), and copy the connection string into `MONGO_URI`.
2. **Backend — Render / Railway:**
   - Root directory: `backend`
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/health`
   - Env vars: `MONGO_URI`, `JWT_SECRET`, `CLIENT_ORIGIN=https://<your-frontend-domain>`
3. **Frontend — Vercel / Netlify:**
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Output directory: `build`
   - Env vars: `REACT_APP_BACKEND_URL=https://<your-backend-domain>` (+ optional `REACT_APP_TURN_*` from Metered.ca for strict NAT/mobile networks)
