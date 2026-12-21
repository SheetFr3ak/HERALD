<!--
  HERALD — ReadMe.md (owner guide) · v.1.2.2 "Lookout"
  Made By Project Sheet/Fr3aks, KS ID Number: 58403730
  Audience: you, the owner. Players read Guide.md instead.
  Why this file was rewritten: the project is now one static page on Cloudflare
  Pages. The old version of this file described the Google Sheet / Apps Script
  portal, which is paused (see section 7).
-->

# 📯 HERALD: Hub for Event Reminders, Alerts, Local time & Dates
**Owner guide · v.1.2.2 "Lookout"** (the page itself, `index.html`, is v.1.2.1)

HERALD is one web page for Kingshot players. It shows their own time next to UTC game time, converts UTC times, and lets anyone make labelled, repeating calendar events with alerts. A leader can share events as a link. There is **no server, no sign-in and no Google Sheet**, so there is nothing for you to keep running.

## 1. Files

| File | Where it goes | What it is |
|---|---|---|
| `index.html` | `herald/quick-clock/` | The whole website |
| `_headers` | `herald/quick-clock/` | Safety settings Cloudflare reads. Keep it next to `index.html` |
| `wrangler.jsonc` | `herald/` (main folder, not inside `quick-clock`) | Tells Cloudflare which folder is the website. Without it the deploy fails |
| `Cloudflare-Setup.md` | `herald/` | Step by step: put the page online |
| `ReadMe.md` | `herald/` | This file |
| `Guide.md` | `herald/` | The player guide. Share it with players |
| `ChangeLog.md` | `herald/` | What changed in each version |

Only the two files in `quick-clock` are the website. `wrangler.jsonc` points Cloudflare at that folder. The rest are for you and your players.

```
herald/
  wrangler.jsonc
  quick-clock/
    index.html
    _headers
  Cloudflare-Setup.md
  ReadMe.md
  Guide.md
  ChangeLog.md
```

## 2. Putting it online
Follow `Cloudflare-Setup.md`. In short: commit the files to your private GitHub repo `herald`, then connect the repo in Cloudflare. The `wrangler.jsonc` file in the repo tells Cloudflare the website is in `quick-clock`, and the deploy command stays `npx wrangler deploy`. You get a free link like `herald-clock.<your-account>.workers.dev`.

**Choose your final address before players start using it.** Saved events and shared links belong to the address they were made on, so moving to a new address later means starting with empty lists.

## 3. Updating later
1. Replace the file(s) in your folder.
2. In VS Code: Source Control, type a message, **Commit**, then **Sync Changes**.
3. Cloudflare publishes the new version by itself in about a minute.

Keep `ChangeLog.md` current with every release. Versions are v.X.X.X (each digit 0 to 9): first digit for a big change, second for a feature or fix in one file, third for wording or a tiny fix.

**Functions to run:** none, ever. This version has no Google code.

## 4. What the page does

| Part | What it does |
|---|---|
| Your time | The device's own clock and time zone, read again every visit. A player can pick another zone on purpose and switch back |
| UTC | Game server time, plus when the next UTC day starts in the player's time |
| Convert a UTC time | UTC time and day in, the player's local time out, with the 30-minute game slot |
| My events | Make, edit, delete and sort a player's own events. Each has a label, a start time, a length, an alert and an optional repeat |
| Add to calendar | Downloads a standard calendar file (`.ics`) for one event or all of them |
| Share or back up | Makes one link that holds the events. Opening it shows them in the viewer's time. Nothing is saved until they tap Save |

**Event options**
- **Label:** pick from the 15 Kingshot events (KvK Prep, Bear Trap 1, Bear Trap 2, Bear Trap 3 (shell), Castle Battle, Swordland Summit League, Swordland Showdown, Tri-Alliance Clash, Sanctuary Battles, Alliance Brawl, Viking Vengeance, Kingdom Transfer, Flamedragon Tyrant, Strongest Governor, Hero Rally) or type your own, up to 24 characters.
- **Time:** typed in the player's own time or in UTC, with a switch. Switching keeps the same moment.
- **Length:** 15 minutes, 30 minutes, 1, 2, 3 or 5 hours, or 24 hours. New events start at 30 minutes.
- **Alert:** none, 5, 15, 30 or 60 minutes before, or 1 day before. New events start at 15 minutes.
- **Repeat:** does not repeat, every day, every other day, every week, every 4 weeks, or custom (every N days or weeks), with a total number of times from 2 to 365.

**Limits:** 60 saved events per browser, 40 events per share link, dates from 2024 to 2035, and a repeating series can run for at most 5 years.

## 5. Privacy and safety
- **Nothing is sent anywhere.** The page has no server. Saved events and a chosen time zone stay in the player's own browser.
- **Share links hide their data after the `#`.** Browsers never send that part to Cloudflare, so the events in a link are not visible to anyone but the people who have the link.
- **Links from other people are treated as untrusted.** Each entry is checked, shown as plain text, and not saved until the player taps Save.
- **`_headers`** stops the page from loading anything from other sites and from being placed inside another site.
- A browser can forget saved events (cleared data, private mode). The copy in the player's calendar app is the one that lasts. The page says this in a help bubble.

## 6. Known limits and things not yet verified
- **Calendar files have been checked in desktop Chrome only.** Nobody has tried them on a real iPhone or Android yet. Ask a few volunteers before you announce it widely.
- **Alerts depend on the calendar app.** Apple Calendar should honour the alert in the file. Google Calendar may ignore it when importing, so check before promising alerts.
- **Changes after adding:** if a player edits an event on the page after adding it to their calendar, the calendar copy does not change. They must change it in the calendar app too. Deleting on the page does not delete the calendar copy.
- **Inside Discord and other apps:** a built-in browser may not download files. Players should open the link in Chrome or Safari.
- **Game dates:** the page does not know when any event happens. Leaders and players type the times. The page never guesses from game rules.

## 7. The paused Sheet version
The Google Sheet and Apps Script portal (rosters, legions, KvK prep slot picking, leader panel, bot feed) was left out of this version because it needed too much setup. It is still in your repository history as **v.1.1.0**, and its files keep the old name. Nothing here depends on it.

## 8. Planned, not built
These come only when you say go: a KvK countdown (needs a confirmed prep Monday), Discord channel reminders (Signal), personal Discord messages (Courier), and growth tools (Garrison). A Discord bot needs a place to read events from, which this page does not have, so that decision comes first.