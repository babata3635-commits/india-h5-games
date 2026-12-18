#!/usr/bin/env node
/**
 * Fetches a publisher-authorized GameMonetize catalog endpoint into data/games-feed.json.
 * GameMonetize's public site exposes a catalog, but feed credentials/URLs can vary by publisher account.
 * Set GAMEMONETIZE_FEED_URL to the endpoint supplied for your account; this script never downloads game binaries.
 */
import { mkdir, writeFile } from "node:fs/promises";
const endpoint = process.env.GAMEMONETIZE_FEED_URL;
if (!endpoint) { console.error("Missing GAMEMONETIZE_FEED_URL. Use the catalog/feed URL provided in your GameMonetize publisher account."); process.exit(1); }
const response = await fetch(endpoint, { headers: { accept: "application/json, application/xml, text/xml" } });
if (!response.ok) throw new Error(`GameMonetize feed returned HTTP ${response.status}`);
const text = await response.text();
let raw;
try { raw = JSON.parse(text); } catch { throw new Error("Feed was not JSON. Export the authorized feed as JSON or adapt normalizeFeed() for its XML schema."); }
const items = Array.isArray(raw) ? raw : raw.games || raw.items || raw.data || [];
const clean = items.map((item) => { const title = String(item.title || item.name || "Untitled Game").trim(); const slug = String(item.slug || item.id || title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); return { slug, title, hindiTitle: title, category: String(item.category || "Action"), emoji: "🎮", accent: "#7b61a8", thumb: item.thumb || item.thumbnail || item.image || "", url: item.url || item.game_url || item.embed || "", description: String(item.description || `Play ${title} online on mobile.`), hindiDescription: String(item.description || `मोबाइल पर ${title} ऑनलाइन खेलें।`), type: "external", provider: "GameMonetize", iframeUrl: item.url || item.game_url || item.embed || "", views: "New", tags: [String(item.category || "Action"), "mobile", "India"] }; }).filter((item) => item.slug && item.url).slice(0, 60);
if (!items.length) throw new Error("The feed returned no games. Check the endpoint and response schema.");
await mkdir("data", { recursive: true }); await writeFile("data/games-feed.json", JSON.stringify({ fetchedAt: new Date().toISOString(), source: endpoint, games: clean }, null, 2) + "\n");
console.log(`Saved ${clean.length} playable catalog records to data/games-feed.json`);
