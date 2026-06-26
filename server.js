// server.js — Railway / any-Node-host entry point.
//
// Railway runs a long-lived process (not Vercel-style serverless functions), so
// this Express server serves the static files AND mounts the same handlers that
// live in /api. The handler files are reused UNCHANGED — they already use the
// (req, res) signature Express shares — so the app runs on both Railway and Vercel.
//
// Start: `npm start` (node server.js). Listens on process.env.PORT (Railway sets it).

import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

import generate from "./api/generate.js";
import redeem from "./api/redeem.js";
import createCheckout from "./api/create-checkout.js";
import paymongoWebhook from "./api/paymongo-webhook.js";
import incrementCounter from "./api/increment_counter.js";
import { ensureSchema } from "./lib/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const json = express.json();

// ── API routes ─────────────────────────────────────────────────────────────
// JSON body parsing is applied per-route. The PayMongo webhook is mounted with
// NO parser so its handler can read the RAW body for signature verification.
app.post("/api/generate", json, (req, res) => generate(req, res));
app.get("/api/redeem", (req, res) => redeem(req, res));
app.post("/api/create-checkout", json, (req, res) => createCheckout(req, res));
app.post("/api/increment_counter", (req, res) => incrementCounter(req, res));
app.post("/api/paymongo-webhook", (req, res) => paymongoWebhook(req, res));

// ── Static files (only the public assets, not the source) ────────────────────
const send = (file) => (req, res) => res.sendFile(path.join(__dirname, file));
app.get("/", send("index.html"));
app.get("/index.html", send("index.html"));
app.get("/success.html", send("success.html"));
// Relative download link in the Registration tab (file added by Jenn/Derik):
app.get("/BayanihanBuilder_RegistrationTracker.xlsx", send("BayanihanBuilder_RegistrationTracker.xlsx"));

// Simple health check (handy for Railway).
app.get("/healthz", (req, res) => res.json({ ok: true }));

// Clean error responses (e.g. malformed JSON body) instead of HTML stack traces.
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "bad_json" });
  }
  console.error(err);
  res.status(500).json({ error: "server_error" });
});

// Create the database tables/functions on startup (no-op if DATABASE_URL unset).
ensureSchema();

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bayanihan Builder listening on :${PORT}`));
