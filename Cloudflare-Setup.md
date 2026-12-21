# HERALD Quick Clock: put it on Cloudflare
v.1.2.2 · Made By Project Sheet/Fr3aks, KS ID Number: 58403730

You get a free link such as `https://herald-clock.<your-account>.workers.dev`. It has no server and no sign-in. It shows your time, UTC game time, a converter and a My events list that makes calendar files and share links. Nothing is sent to any server.

## What goes where
| File | Where it goes | What it is |
|---|---|---|
| `index.html` | `herald/quick-clock/` | The whole page |
| `_headers` | `herald/quick-clock/` | Safety settings Cloudflare reads (blocks the page from loading anything from other sites). Keep it next to `index.html` |
| `wrangler.jsonc` | `herald/` (the main folder, **not** inside `quick-clock`) | Tells Cloudflare which folder is the website |

`ReadMe.md`, `Guide.md`, `ChangeLog.md` and this guide are for you and your players. Keep them in `herald/`, outside `quick-clock`.

```
herald/
  wrangler.jsonc
  quick-clock/
    index.html
    _headers
  Cloudflare-Setup.md  ReadMe.md  Guide.md  ChangeLog.md
```

## If your build failed with "Could not detect a directory containing static files"
That means Cloudflare found your repo but not the website folder. The fix is the `wrangler.jsonc` file:
1. Put `wrangler.jsonc` in your `herald` folder, next to (not inside) `quick-clock`.
2. In VS Code open **Source Control**, type a message such as `Add wrangler config`, click **Commit**, then **Sync Changes**.
3. Cloudflare starts a new build by itself. If it doesn't, open your project, go to **Deployments** (or **Builds**) and retry the failed build.
4. The log should now say it read your files from `quick-clock`, then show a link.

In the project's settings, leave **Build command** empty and keep the **Deploy command** as `npx wrangler deploy`. Leave the root directory as `/`.

The `name` line in `wrangler.jsonc` is `herald-clock`. If you gave your Cloudflare project a different name, change that line to match.

## First-time setup (from GitHub, updates itself)

### Step 1: Put the files in your repo
1. Open your `herald` folder in VS Code.
2. Make a folder inside it called `quick-clock` and put `index.html` and `_headers` in it.
3. Put `wrangler.jsonc` in the `herald` folder itself.
4. **Source Control**, type a message, **Commit**, then **Sync Changes**.
5. Check on github.com that `wrangler.jsonc` and `quick-clock/index.html` appear in your repo.

### Step 2: Free Cloudflare account
Go to cloudflare.com, click **Sign up**, and confirm your email. You don't need a domain or a payment card.

### Step 3: Connect the repo
1. In the dashboard, open **Workers & Pages** and click **Create application**.
2. Choose the option to import an existing **Git repository**, then **GitHub**. Allow Cloudflare to see your `herald` repo only.
3. Pick the `herald` repo. Cloudflare's screens change from time to time, so look for these settings:
   - **Project name:** `herald-clock`
   - **Production branch:** `main`
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory:** `/`
4. Save and deploy. After about a minute you get the link.

### Step 4: Check it
Open the link. You should see the HERALD header, your own time, UTC time, the converter and the **My events** card at the bottom. Try it once: tap **Add event**, pick a label, tap **Save & add to calendar**, and open the file it downloads.

### Updating later
Change the file, **Commit**, **Sync Changes**. Cloudflare publishes the new version by itself in about a minute.

## Your own address (optional)
In the project, open **Settings → Domains & Routes** and follow the steps. You need a domain you own. The free `workers.dev` link works without one.

Choose the address you want to keep **before** players start using it. Events a player saves, and share links a leader has posted, belong to the address they were made on. A new address starts with an empty My events list, and old links keep pointing to the old address.

## Things to know
- Cloudflare's help pages say private GitHub repos are supported. They don't spell out whether that is on every plan, so if Cloudflare tells you otherwise, the free workaround is a public repo that contains only these files, which is safe because the page has no secrets.
- Cloudflare's dashboard names change now and then. If a button name differs, look for the same idea: create a project from a Git repo, deploy command `npx wrangler deploy`, website folder `quick-clock`.
- Nothing from this page is sent to any server. Saved events and a time zone a player picks on purpose stay in that player's own browser. The data in a share link sits after the `#`, which browsers never send to Cloudflare.
- If a calendar button does nothing for a player, they should open the link in Chrome or Safari instead of an app's built-in browser (for example inside Discord).
- Calendar files have been checked in desktop Chrome only. Please have a few players try them on iPhone and Android before you announce it widely.