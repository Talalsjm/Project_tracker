# Project Tracker

A real-time team project update tracker. Post updates, see history by date, and your whole team stays in sync — live across all devices.

## Features
- Real-time sync across all browsers (Server-Sent Events)
- Persistent SQLite database — nothing lost on restart
- Add/edit/delete projects with status (Active / On hold / Done)
- Post updates with your name and timestamp
- Relative timestamps that update automatically

---

## Deploy to Railway (Free, ~3 minutes)

### Step 1 — Push to GitHub
1. Go to [github.com](https://github.com) and create a **new repository** (name it `project-tracker`)
2. On your computer, open a terminal in this folder and run:
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/project-tracker.git
git push -u origin main
```

### Step 2 — Deploy on Railway
1. Go to [railway.app](https://railway.app) and sign up (free)
2. Click **"New Project"** → **"Deploy from GitHub repo"**
3. Select your `project-tracker` repository
4. Railway automatically detects Node.js and deploys it
5. Click **"Generate Domain"** to get your public URL

### Step 3 — Share the URL
Send the Railway URL to your team. Everyone can open it in their browser and see live updates instantly.

---

## Run locally (for testing)

```bash
npm install
npm start
```
Then open http://localhost:3000

---

## Tech stack
- **Node.js + Express** — backend server
- **SQLite (better-sqlite3)** — persistent database
- **Server-Sent Events** — real-time push to all connected browsers
- **Vanilla JS** — no framework, fast and simple frontend
