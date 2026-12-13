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
- **Editor bar:** text size, quote, lists and checklists, callouts, divider, image, audio and video blocks
- **Selection bar:** weight, italic, underline, strikethrough, eight text colors, links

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

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. It only runs once Pages is turned on in the repo settings with **GitHub Actions** as the source.
