<!--
  HERALD — ChangeLog.md
  Made By Project Sheet/Fr3aks, KS ID Number: 58403730

  Versioning: v.X.X.X, each digit 0–9, decided by impact:
    first digit  = major change (usually Code.gs + Index.html both change)
    second digit = minor change (one file, a feature or fix)
    third digit  = tiny change (wording, colour, a one-line fix)
  Every release also has a name. Planned: Lookout (1.0.0), Signal, Courier, Garrison.
-->

# Change Log

## v.1.2.2 "Lookout" — Fix for the Cloudflare deploy (2026-12-21)
**Files changed:** wrangler.jsonc (new), Cloudflare-Setup.md (rewritten for the current Cloudflare screens), ReadMe.md, ChangeLog.md
**Files NOT changed:** quick-clock/index.html (the page stays v.1.2.1), quick-clock/_headers, Guide.md

### Fixed
- Cloudflare's deploy step ran `npx wrangler deploy` and stopped with "Could not detect a directory containing static files". Cloudflare did not know the website was in the `quick-clock` folder. The new `wrangler.jsonc` in the main `herald` folder points it there.

### Notes
- Cloudflare now sets up this kind of site as a Worker with static files, so the link ends in `workers.dev` rather than `pages.dev`. The guide was rewritten to match.
- `_headers` still works the same way in the `quick-clock` folder.
- No functions to run: this page has no Google code.

## v.1.2.1 "Lookout" — New full name for the acronym (2026-12-21)
**Files changed:** quick-clock/index.html, ReadMe.md (rewritten), Guide.md (rewritten), Cloudflare-Setup.md, ChangeLog.md
**Files NOT changed:** quick-clock/_headers, and the Google Sheet / Apps Script files (they keep the old name while paused)

### Changed
- **📯 HERALD now stands for "Hub for Event Reminders, Alerts, Local time & Dates"**, because the page is now the Quick Clock plus calendar events, not the alliance and legion roster tool. The short form 📯 HERALD is unchanged.
- Updated in the subtitle under the title, the page description, and the comments at the top of the page. Version shown in the footer is v.1.2.1.
- **ReadMe.md and Guide.md rewritten** for the Quick Clock + Events site. The old ones described the paused Google Sheet version.
- **Cloudflare-Setup.md updated** for the events feature, a first-use check, and a note to choose your final address before players start.
- No behaviour changed. No functions to run.

## v.1.2.0 "Lookout" — Calendar events with labels and repeats (2026-12-21)
**Files changed:** quick-clock/index.html, ChangeLog.md
**Files NOT changed:** quick-clock/_headers, quick-clock/Cloudflare-Setup.md, and the Google Sheet / Apps Script files

### Added
- **My events** card on the Quick Clock page. Tap Add event to make a labelled reminder.
- **Labels:** pick from the 15 Kingshot events (including Bear Trap 1, 2 and 3 (shell)) or type your own, up to 24 characters.
- **Time entry:** type the time in your own time or in UTC game time. Switching keeps the same moment. A live preview shows both.
- **Repeats:** does not repeat, every day, every other day, every week, every 4 weeks, or custom (every N days or weeks), with a number of times.
- **Alerts:** none, 5, 15, 30 or 60 minutes before, or 1 day before.
- **Add to calendar:** makes a standard calendar (.ics) file for one event or all of them. Times are UTC, so repeats stay on game time.
- **Share links:** a leader can share one event or a list as a link. Players open it, see the times in their own zone and tap Add to calendar. The link's data is never sent to Cloudflare.
- **Back up:** the same link works as a backup. Paste it into the Share window on another device to bring events back.
- Events are remembered in this browser only. Edit and Delete (tap twice) are on every saved event.

### Safety
- Links from other people are checked entry by entry, shown as plain text, limited to 40 events, and never saved until the player taps Save.

### Notes
- If a country changes its clocks, a repeating event keeps its UTC game time, so the local clock time shifts by an hour.
- Changes made after an event is in a calendar app must be made in that calendar app too.
- No functions to run: this page has no Google code.

## v.1.1.1 "Lookout" — Quick Clock only page for Cloudflare (2026-12-20)
**Files changed:** quick-clock/index.html (new), quick-clock/_headers (new), quick-clock/Cloudflare-Setup.md (new), ChangeLog.md
**Files NOT changed:** Code.gs, Index.html, ReadMe.md, Guide.md (the Google Sheet / Apps Script version stays at v.1.1.0)

### Added
- **Standalone Quick Clock page** that runs on Cloudflare Pages with no Google Sheet, no Apps Script and no sign-in. It keeps your local clock, the UTC game clock, the "next UTC day starts at" line, the UTC-to-local converter, and the time zone picker with the "Use my device time" button.
- **`_headers` file** with security settings: no tracking, no camera/microphone/location, and the page cannot be put inside another site.
- **Cloudflare-Setup.md**: step-by-step guide for putting the page online (GitHub route and drag-and-drop route).

### Removed (from the Quick Clock page only)
- Full Schedule, My Events, sign-in and the Leader Panel. They still exist in the v.1.1.0 files above.

### Notes
- Nothing is sent anywhere. The only thing remembered is a time zone a player picks on purpose, and only in that browser.
- No functions to run: this page has no Google code.

## v.1.1.0 "Lookout" — Event catalog, repeats, trap labels (2026-12-20)
**Files changed:** Code.gs, Index.html, ReadMe.md, Guide.md, ChangeLog.md

### Added
- **Event catalog.** Every kingdom now has the full list of Kingshot events: KvK Prep, Swordland Summit League, Swordland Showdown, Tri-Alliance Clash, Bear Hunt, Sanctuary Battles, Castle Battle, Alliance Brawl, Viking Vengeance, Kingdom Transfer, Flamedragon Tyrant, Strongest Governor and Hero Rally. Leaders switch on only the ones their kingdom has. A new kingdom starts with only KvK Prep on.
- **Hints and unlock days** on each event type, clearly approximate and editable by leaders (some events roll out to groups of kingdoms, so the numbers differ).
- **Server start date** per kingdom, typed by a leader. The panel shows "server day N" and, beside each switched-off event, whether it may be available yet. A link to the Kingdom Age Tracker on Kingshot.net helps find the date.
- **Repeats.** "Repeat every N days, X times" (up to 30) creates ordinary events that share a series. Change or cancel one alone, or "this and all later" (later ones shift by the same amount of time).
- **Label** on group events (for example Trap 1, Trap 2, Trap 3 (shell) for Bear Hunt). It shows next to the event name for players and in the bot feed.
- Bot feed: events now carry `label` and `seriesId`, event types carry `unlockDay`, kingdoms carry `serverStart`.

### Changed
- The setup function is now called `setupHerald` (it was `setupWatch`), and the browser-storage keys now start with `herald_`. Every player's browser forgets any saved kingdom or time-zone choice once, which is harmless.
- Old type names are renamed in place (events follow): Sword Land Summit → Swordland Summit League, Land → Swordland Showdown, Tri-Alliance → Tri-Alliance Clash. Their on/off state is kept.
- Tabs gain columns on the right (Kingdoms: Server start; EventTypes: Unlock hint, Unlock day; Events: Label, Series ID). Old columns never move.
- **Upgrade step:** run `setupHerald` once after pasting. It is safe to repeat and never erases data.

## v.1.0.2 "Lookout" — Device time first (2026-12-20)
**Files changed:** Index.html, Code.gs (version number only), Guide.md, ReadMe.md, ChangeLog.md

### Changed
- The portal now uses the **device's own time zone** and reads it again on every visit, every sign-in, and whenever the page comes back to the front. A player who travels is no longer stuck on an old zone.
- Signing in no longer replaces the device zone with the one saved on the server. The server copy is refreshed from the device instead (the Discord bot will use it later).
- Only a zone the player picks on purpose is remembered. A new **Use my device time** button removes it.
- Picker simplified: city search plus the device button. The popular-cities chips and the UTC-offset list were removed.
- If a browser hides its zone and reports UTC while the player's saved zone is different, the page asks once whether to use the saved zone.
- Title: the 📯 sits outside the gradient so it always shows.

## v.1.0.1 "Lookout" — Renamed to HERALD (2026-11-27)
**Files changed:** Code.gs, Index.html, ReadMe.md, Guide.md, ChangeLog.md

### Changed
- The project is now **📯 HERALD: Hub for Event Reminders, Alliance Legions & Duties 📯** (was W.A.T.C.H.). The short form 📯 HERALD is used for the browser tab and the header, with the full expansion as a small subtitle.
- Emails ("HERALD email check", "HERALD edit code reset"), the copied availability text, calendar files (`herald-kvk-prep.ics`) and the delete confirmation now say HERALD.
- Bot feed format name is now `herald-feed/1` (was `watch-feed/1`). The bot must expect the new name.
- New `applyHeraldName` function (also in the Portal Settings menu) renames the spreadsheet file. `setupWatch` calls it too.
- Left unchanged on purpose: the function name `setupWatch`, the browser-storage keys that start with `watch_`, and every Sheet tab name (the script looks tabs up by name).

## v.1.0.0 "Lookout" — Schedule foundation (2026-11-27)
**Files changed:** Code.gs, Index.html, ReadMe.md, Guide.md, ChangeLog.md (all five rewritten)

HERALD (then called W.A.T.C.H.) grows from a KvK prep helper into a schedule for every kind of event, for many kingdoms.

### Added
- **Kingdoms.** One central Sheet holds every kingdom. Kingdom 321 is set up first. Each kingdom has its own name, Discord server ID and channel ID.
- **Alliances per kingdom.** 321 starts with APT, NXT, WPX, GOD. Leaders can add, rename (old name kept as an alias) and switch tags off.
- **Events.** Leaders type each event by hand (date, time in UTC, who it is for, note). Types start as KvK Prep, Sword Land Summit, Land and Tri-Alliance, and leaders can add more. Audience is the whole kingdom, one alliance, or one legion of an alliance.
- **Two kinds of event.**
  - *Players sign up* (KvK Prep): players mark the slots they can play, a leader gives each player one slot per day, and the reminder follows that slot.
  - *Group* (the rest): legion, alliance or kingdom based.
- **My Events** page: every upcoming event in your own time zone and in UTC, a countdown, and a Mine / Whole kingdom filter.
- **Leader Panel** (web page, no Sheet access needed): Events, Roster, Slots and Settings tabs. Rights are checked on the server for every action.
- **Roster.** A leader places each player: alliance, legion 1 or 2, Starter or Sub. New players show as Pending until placed.
- **Slot assignment** by a leader, with one player per slot and one slot per player per day.
- **Bot feed.** A read-only JSON link (`?feed=1`) for the Discord bot. It holds no player data and can be limited by kingdom or by a key.
- **Delete my data.** Players can remove themselves completely. Leaders can remove a player.
- **Owner menu** items: create the owner account, add a kingdom, add or remove a leader, bot feed link.

### Changed
- Registration now picks a kingdom and an alliance from lists. Alliance and legion are confirmed by a leader.
- Full Schedule shows the next KvK Prep for your kingdom.
- Edits by a stale page can no longer erase a slot a leader assigned.

### Not in this release (planned)
- Discord reminders: channel (Signal), personal DMs (Courier). Growth tools (Garrison).
- Email or calendar-feed reminders for players without Discord.
- Webhook roster posting.

### Known / to test
- The iPhone Apple Calendar (.ics) download inside the Apps Script frame is untested.
- Nothing from v.0.9.x was installed anywhere, so there is no data migration.

## v.0.9.1 — Portal link removed (2026-11-24)
Removed the "KS Private Portal" back button, because the portal is for all kingdoms.

## v.0.9.0 — First build (2026-11-24)
Quick Clock, time zone picker, KvK prep availability grid, accounts with KS ID + edit code, optional reset email, Coverage tab, admin menu, P.R.I.S.M. look.