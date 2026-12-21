# HERALD Quick Clock: put it on Cloudflare Pages
v.1.2.1 · Made By Project Sheet/Fr3aks, KS ID Number: 58403730

You get a free link like `https://herald-clock.pages.dev`. It has no server and no sign-in. It shows your time, UTC game time, a converter and a My events list that makes calendar files and share links. Nothing is sent to any server.

## What you are uploading
| File | What it is |
|---|---|
| `index.html` | The whole page |
| `_headers` | Safety settings Cloudflare reads (blocks the page from loading anything from other sites). Keep it next to `index.html` |

`ChangeLog.md` and this guide are for you. They don't go on the website, so keep them in your `herald` folder but outside `quick-clock`.

## Path 1 (recommended): from GitHub, updates itself
Use this if you want every change you push to GitHub to go live by itself. You pick the project's GitHub link once.

### Step 1: Put the files in your repo
1. Open your `herald` folder in VS Code.
2. Make a new folder inside it called `quick-clock` (right-click in the file list, **New Folder**).
3. Put `index.html` and `_headers` inside `quick-clock`.
4. Open **Source Control** (left bar), type a message such as `Add Quick Clock page`, click **Commit**, then **Sync Changes**.
5. Check on github.com that `quick-clock/index.html` appears in your repo.

### Step 2: Make a free Cloudflare account
Go to cloudflare.com, click **Sign up**, and confirm your email. You don't need to add a domain or a payment card.

### Step 3: Create the site
1. In the Cloudflare dashboard, open **Workers & Pages**.
2. Click **Create application**. If it asks, choose the link to continue to **Pages** (it may say **Get started** or **Continue to Pages**), then **Import an existing Git repository**.
3. Choose **GitHub** and sign in. Allow Cloudflare to see your `herald` repo only.
4. Pick the `herald` repo and click **Begin setup**.
5. Fill in:
   - **Project name:** `herald-clock` (this becomes the link)
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** leave empty
   - **Build output directory:** `quick-clock`
6. Click **Save and Deploy**. After about a minute you get the link.

### Step 4: Check it
Open the link. You should see the HERALD header, your own time, UTC time, the converter and the **My events** card at the bottom. Try it once: tap **Add event**, pick a label, tap **Save & add to calendar**, and open the file it downloads. If you get a blank page or "not found", the Build output directory is probably wrong (it must be `quick-clock`). Fix it under the project's **Settings → Builds**, then **Deployments → Retry deployment**.

### Updating later
Change the file, **Commit**, **Sync Changes**. Cloudflare publishes the new version by itself in about a minute.

## Path 2: drag and drop (no GitHub)
Quicker, but note that a project made this way **can't be switched to GitHub later**. You would make a new project instead.
1. Put `index.html` and `_headers` in one folder on your computer.
2. **Workers & Pages → Create application → Get started → Drag and drop your files**.
3. Enter a project name and drag the folder into the upload area.
4. Click **Deploy site**, then **Save and Deploy**.
5. To update later: open the project and click **Create a new deployment**, then upload the folder again and choose **Production**.

## Your own address (optional)
In the project, open **Custom domains** and follow the steps. You need a domain you own. The free `pages.dev` link works without one.

Choose the address you want to keep **before** players start using it. Events a player saves, and share links a leader has posted, belong to the address they were made on. A new address starts with an empty My events list, and old links keep pointing to the old address.

## Things to know
- Cloudflare's help pages say private GitHub repos are supported for Pages. They don't spell out whether that is on every plan, so if Cloudflare tells you otherwise, the free workaround is a public repo that contains only these two files, which is safe because the page has no secrets.
- Cloudflare's dashboard names change now and then. If a button name differs, look for the same idea: create a Pages project, connect GitHub, set the output folder to `quick-clock`.
- Nothing from this page is sent to any server. Saved events and a time zone a player picks on purpose stay in that player's own browser. The data in a share link sits after the `#`, which browsers never send to Cloudflare.
- If a calendar button does nothing for a player, they should open the link in Chrome or Safari instead of an app's built-in browser (for example inside Discord).
- Calendar files have been checked in desktop Chrome only. Please have a few players try them on iPhone and Android before you announce it widely.