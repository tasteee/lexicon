# Lexicon

A phone-first notes app built on [zest](https://www.npmjs.com/package/@tasteee/zest) 2.0.0-rc.1. It is a rebuild of the notes example from `tasteee/fem`, with the fem elements swapped for zest's.

## Stack

- **Svelte 5** with runes, **Vite 6**, **TypeScript**
- **Bun** for installs and scripts
- **@tasteee/zest 2.0.0-rc.1** for every control, the theme and the tokens
- **Phosphor** icons, registered with zest's icon registry

## Run it

```sh
bun install
bun run dev
```

- `bun run build` builds to `dist/`
- `bun run typecheck` runs svelte-check

## What it does

- **List:** search, tag filter, pinned and other notes, empty state, new note button, light and dark theme
- **Editor:** title, rich text body, pin, settings drawer (pin, duplicate, share, delete with a confirm)
- **Editor bar:** text size, quote, lists and checklists, callouts, divider, and image, video and audio buttons that open the device's file picker (or the photo sheet on a phone)
- **Files:** on a computer, drag images, videos or audio files from the desktop onto the note. They land where you let go. Each file can be up to 50 MB.
- **Selection bar:** weight, italic, underline, strikethrough, eight text colors, links
- **Links:** tap a link to show Open and Remove above it. On a computer, Ctrl or Cmd and a click opens it right away.
- **Sync and sharing:** Google sign-in, notes synced across devices, live shared editing, invite by email or by link, presence avatars. Notes stay editable offline and merge when back online.

## How sync works

- **App:** each note is a [Yjs](https://yjs.dev) doc saved in IndexedDB, so the app works with no account and no network.
- **Worker:** `worker/` is a Cloudflare Worker on the free plan. It never pauses.
  - Google sign-in, with a signed session token
  - One Durable Object per note: stores the Yjs history, checks who can edit, relays live edits over a WebSocket
  - One Durable Object per person: their note list and pins
- **Files:** a note's body only names its files with a `<lexicon-media>` tag. The files themselves sit in a separate IndexedDB store on the device, and the tag draws them in its shadow root, so the synced text stays small. In a synced note each file goes up after the text in 1 MB pieces, stored as rows in the note's Durable Object, and other devices fetch and keep it the first time the note shows it. A cut-off upload resumes. Deleting the note deletes its files.
- **Sharing:** the owner invites by email or turns on a share link. Anyone invited can edit. The owner can remove people or turn the link off.
- **Limits:** invites send no email; share the link or tell them. Signing out removes synced notes from that device. Files are up to 50 MB each. A file taken out of a note stays stored until the note is deleted, so undo can bring it back.

### Free plan limits

Cloudflare's free plan resets daily at 00:00 UTC. For a personal app these are far away:

- 100,000 requests a day
- 100,000 stored edits a day (each saved change is one row)
- 5 GB of storage
- Live edits count 20 incoming messages as one request

### Local dev

```sh
cd worker && bun install
# worker/.dev.vars holds GOOGLE_CLIENT_SECRET and SESSION_SECRET
bun run dev                     # API on http://localhost:8787
cd .. && VITE_API_URL=http://localhost:8787 bun run dev
```

- `cd worker && bun run typecheck`
- `cd worker && LEXICON_API_URL=http://localhost:8787 bun test` runs the API tests against `bun run dev`
- `bun test` in the root runs the editor sync tests

## Where zest has gaps

These are built in the app instead:

- **Color palette:** zest has status and spark accents, not a full hue set. The eight note colors map onto those in `src/styles/base.css`, and blue is derived from cyan.
- **Icon types:** `registerIconLibrary` exists at runtime but is missing from the type file. `src/icons/zest-icons.d.ts` adds it.
- **Icons:** zest ships no icon set. Phosphor is registered as the default and fill libraries.
- **Clickable list rows:** `z-list-row` with `is-clickable` is not a focusable button, so note rows are native buttons inside it.
- **Color dots:** `z-color-swatch` is read-only, so the color picker row uses a small `ColorDot` component.
- **Display title field:** no borderless large text field, so the note title is a native input.
- **Rich text:** callouts, checklists and embeds live inside a `contenteditable` body, so they are app CSS, not zest elements.
- **Shadows:** floating panels cast shadows by default. The app sets the shadow tokens to `none` to stay flat.

## Deploy

- `.github/workflows/deploy.yml` builds and publishes the app to GitHub Pages on every push to `main`.
- `.github/workflows/deploy-worker.yml` deploys `worker/` to Cloudflare when `worker/` changes, or when run by hand.

### One-time sync setup

Without this the app still works, just local only.

**1. Cloudflare**

1. Open [dash.cloudflare.com](https://dash.cloudflare.com) and go to **Compute (Workers) > Workers & Pages**. If asked, pick a `workers.dev` subdomain. Your API URL will be `https://lexicon-api.<subdomain>.workers.dev`.
2. Copy your **Account ID** from the right side of that page.
3. Go to **My Profile > API Tokens > Create Token**, use the **Edit Cloudflare Workers** template, pick your account, and create it. Copy the token.

**2. Google**

1. Open [console.cloud.google.com](https://console.cloud.google.com) and create a project named `lexicon`.
2. Go to **APIs & Services > OAuth consent screen** (Google Auth Platform). Choose **External**, fill in the app name and your email, and save.
3. Under **Audience**, press **Publish app** so anyone can sign in. The app only asks for name, email and photo, so Google needs no review. Or stay in testing and add each person under **Test users**.
4. Go to **Clients > Create client**. Type **Web application**.
   - Authorized redirect URI: `https://lexicon-api.<subdomain>.workers.dev/auth/google/callback`
5. Copy the **Client ID** and **Client secret**.

**3. GitHub** (repo **Settings > Secrets and variables > Actions**)

Secrets tab:

- `CLOUDFLARE_API_TOKEN`: the token from Cloudflare
- `CLOUDFLARE_ACCOUNT_ID`: the account ID
- `GOOGLE_CLIENT_SECRET`: the Google client secret
- `SESSION_SECRET`: any long random string, for example from `openssl rand -hex 32`

Variables tab:

- `GOOGLE_CLIENT_ID`: the Google client ID
- `LEXICON_API_URL`: `https://lexicon-api.<subdomain>.workers.dev`

**4. Run it**

1. **Actions > Deploy sync worker > Run workflow**
2. **Actions > Deploy to GitHub Pages > Run workflow**

Open the app, tap the person icon, and sign in with Google.
