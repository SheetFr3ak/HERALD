<!--
  HERALD — ReadMe.md (owner guide) · v.1.1.0 "Lookout"
  Made By Project Sheet/Fr3aks, KS ID Number: 58403730
  Audience: the Sheet owner. Players read Guide.md instead.
-->

# 📯 HERALD: Hub for Event Reminders, Alliance Legions & Duties 📯
**Owner guide · v.1.1.0 "Lookout"**

HERALD is a schedule for every kind of Kingshot event across many kingdoms. Leaders type events and place players using a **web panel**, so nobody but you (and people you trust with Sheet access) ever needs to open the Sheet. A separate Discord bot (a later release) reads a read-only feed to send reminders.

## 1. Files

| File | Where it goes |
|---|---|
| `Code.gs` | Apps Script editor, file `Code.gs` |
| `Index.html` | Apps Script editor, HTML file named exactly `Index` |
| `ReadMe.md`, `Guide.md`, `ChangeLog.md` | Not installed. Keep for reference; share `Guide.md` with players |

## 2. First-time setup

1. New **Google Sheet** (e.g. "HERALD Data"). Keep it private.
2. **Extensions → Apps Script** (it must be opened from the Sheet).
3. Replace all of `Code.gs` with the supplied file.
4. **+ → HTML**, name it `Index`, paste `Index.html`. Save.
5. Run the function `onOpen` once and accept the permission prompts. Reload the Sheet.
6. Run the function `setupHerald` once. It creates the tabs, adds kingdom 321 with alliances APT, NXT, WPX, GOD, and creates the secret pepper.
7. In the Sheet use **Portal Settings → 2. Create the owner account…**. Enter your KS ID (58403730), name, and kingdom. **Write down the temporary code it shows.**
8. **Deploy → New deployment → Web app**: Execute as **Me**, access **Anyone**. Copy the URL for players.
9. Open the URL, sign in with your KS ID and the temporary code, then change the code under **Email & edit code**.

### Updating later
Paste the new files, then **Deploy → Manage deployments → pencil → New version → Deploy**. Saving alone does not update the live page.
When a release says so (v.1.1.0 does), also run `setupHerald` once. It is the upgrade step: safe to repeat, it adds new tab columns and catalog entries and never erases data.

## 3. Functions: run and don't run

**Run from the editor:** `onOpen` (once, to authorize) and `setupHerald` (once).
**Run from the Sheet menu "Portal Settings":** every `menu…` item. They need the Sheet's pop-ups, so running them from the editor fails.
**Never run from the editor:** any `api_…` function (the page calls them), and any function ending in `_`.

## 4. The Portal Settings menu

| Item | Use it to |
|---|---|
| 1. First-time setup | Same as `setupHerald` (safe to repeat, does not erase data) |
| 2. Create the owner account… | Make your owner login with a temporary code |
| Add a kingdom… | Add another kingdom (gets the default event types) |
| Add a leader… / Remove a leader… | Give or take leader rights for one kingdom. The person must already be registered |
| Reset a player's edit code… | Give a temporary code to a player who is locked out |
| Bot feed link & key… | Show the feed URL and its key for the bot's owner |
| Rebuild Coverage tab | Refresh Coverage manually |
| Protection status & email quota | Players, circuit breaker, emails left today |

## 5a. The event catalog, repeats and labels

- Each kingdom has the full catalog in its **EventTypes** rows. Leaders switch types on or off in **Leader Panel → Settings**. A new kingdom starts with only KvK Prep on.
- The hints and unlock days are **approximate community information**, not rules, and differ between kingdoms. Leaders can correct them. Nothing is switched on automatically.
- A kingdom's **server start date** (typed by a leader; the Kingdom Age Tracker on Kingshot.net shows when a kingdom opened) lets the panel say "server day N" and whether an event may be available yet.
- **Repeats:** when adding a group event a leader can choose "repeat every N days" and how many in total (up to 30). They become separate events, so a changed time or a cancelled date is one edit, or "this and all later".
- **Label:** a short tag on group events, mainly for Bear Hunt traps (Trap 1, Trap 2, Trap 3 (shell)). Create one event series per trap.

## 5. Leaders and the Leader Panel

- The **Admins** tab lists who is a leader: a KS ID plus a kingdom number, or `*` for owner (all kingdoms).
- Leaders use the **Leader Panel** on the site: Events, Roster, Slots, Settings. The server checks leader rights on every action, so hiding the Sheet is enough protection.
- Leaders only see and change their own kingdom. The owner can switch between kingdoms.
- To make someone a leader: they register as a player first, then use **Add a leader…**.

## 6. Sheet tabs

| Tab | Holds |
|---|---|
| Kingdoms | One row per kingdom: name, Discord server and channel IDs, server start date |
| Alliances | Tags per kingdom, old-name aliases, active flag |
| EventTypes | The event catalog per kingdom: kind (Group or Appointment), switched on or off, hint, approximate unlock day |
| Events | Every event: kingdom, type, audience, start, end, note, status, label (e.g. Trap 2), series ID (events created by one repeat share it) |
| Roster | Per player and kingdom: alliance, legion, Starter/Sub/Pending, delivery channel (Discord for now) |
| Players | KS ID, name, time zone, dates. Codes and emails are **not** here |
| Admins | Leaders |
| Availability | One row per player, event and day, with slot offsets and the assigned slot |
| Coverage | Which players can play each slot |
| Activity | Small log, trimmed automatically |

Slot offsets are minutes after that day's 00:00 UTC (`-15` is the first edge slot). Days 1–4 have 49 slots, Day 5 has 69. Prep runs 130 hours, Monday 00:00 to Saturday 10:00 UTC. Avoid hand-editing while players are saving.

## 7. The bot feed

`…/exec?feed=1` returns JSON (`herald-feed/1`) of kingdoms, alliances and events. It holds **no player data**.
- `&kingdom=321` limits it to one kingdom. `&since=<version>` returns a short "unchanged" answer when nothing changed. `&key=…` is needed if you turned the key on.
- Poll every 1–2 minutes. Use **Bot feed link & key…** to see the link.

## 8. Sign-in and privacy

- KS ID plus an edit code (6–32 characters). Codes are stored only as salted and peppered SHA-256 hashes, repeated 120 times, in Script Properties.
- 5 wrong codes lock a KS ID for 15 minutes. Sessions last 6 hours.
- Optional reset email with one-time codes. Limits: 10 minutes between emails, 3 per day per KS ID, 5 per hour per browser, and the last 20 of Google's daily quota are never used.
- Anyone can register a KS ID that isn't theirs first. If that happens use **Reset a player's edit code…** and give the temporary code to the real owner.
- Players can delete themselves; leaders can delete a player. Both erase Players, Roster, Availability and the stored secrets.
- **Never delete the `PEPPER` script property.** Every code depends on it.

## 9. Limits

- Email quota is per Google account. If P.R.I.S.M. uses the same account, they share it.
- Script Properties hold about 500 KB (about 200 bytes per player).
- Each save takes a second or two.
- Phase 1 is Discord-only. Players without Discord miss reminders; the roster keeps a Delivery channel column so email or a calendar feed can be added later.
- The iPhone Apple Calendar download inside the Apps Script frame is untested. Please test once.

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| "Server not reachable" | You opened a preview, not the web app URL |
| Changes don't show | Make a **New version** under Manage deployments |
| "Authorization required" | Run `onOpen` once and accept permissions |
| Menu missing | Reload the Sheet; script must be opened from Extensions |
| Player sees no events | They are Pending, or on the wrong kingdom. Place them in the Roster tab |
| Leader button missing | They aren't in Admins for that kingdom, or must sign in again |

## 11. Roadmap
1. **Lookout** (this release): schedule foundation.
2. **Signal**: channel reminders with a role ping.
3. **Courier**: personal DM reminders.
4. **Garrison**: growth, extra delivery channels, webhook roster posts.
Each phase is tested by 10–20 volunteers first.