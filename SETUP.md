# Animated square profile README for @Noqxen

Based on the "Github Readme." guide: every card is a self-contained animated SVG
(CSS keyframes only, no JavaScript), drawn twice — light and dark — and embedded
in `README.md` with `<picture>` + `prefers-color-scheme`.

## What's in here

| Path | Purpose |
|---|---|
| `profile/config.json` | **The only file you edit later**: name, role, location, about lines, stack, projects, links |
| `profile/avatar.jpg` | Drop your photo here (clear face, plain light background) for the 40×40 pixel avatar; if missing, a placeholder grid is used |
| `profile/fetch.mjs` | Reads real public GitHub numbers via GraphQL into `profile/data/github.json` (uses `GITHUB_TOKEN`) |
| `profile/render.mjs` | Draws 15 cards × 2 themes into `profile/cards/` and writes `README.md` |
| `profile/preview.html` | Local preview with Auto / Dark / Light toggle at GitHub README width |
| `.github/workflows/profile-cards.yml` | Daily + on-push job that fetches, renders, and commits changes |
| `.gitignore` | Ignores `node_modules/` and `profile/data/` |

## First run

Requires **Node.js 22+**:

```bash
npm install
npm run render          # uses sample data until a token is available
```

Open `profile/preview.html` in your browser and check both dark and light mode.
When the face isn't clear, crop `avatar.jpg` tighter (hair to chin) and rerun
`npm run render`. Change colors by editing `PALETTES` in `profile/render.mjs`.

## Put it on your profile

Your profile repo already exists: https://github.com/Noqxen/Noqxen

1. Copy these files into the root of `Noqxen/Noqxen` (keeping the existing `.git/`).
2. Review `profile/config.json` — replace `[CITY, COUNTRY]`, Instagram, LinkedIn and email placeholders.
3. Add `profile/avatar.jpg`.
4. Push:
   ```bash
   git add .
   git commit -m "New profile README"
   git push
   ```
5. On GitHub open **Actions → Profile cards → Run workflow**.
   The built-in `GITHUB_TOKEN` fetches your real numbers and commits the refreshed cards.
   If the job fails while pushing, go to **Settings → Actions → General → Workflow
   permissions → Read and write permissions**, save, and rerun.

After that, numbers update daily. To change your details, edit only
`profile/config.json` (run `git pull` first, since the daily job commits).

### No local Node.js needed

You can also upload the files directly in GitHub's web editor; the Actions
workflow installs Node 22 and generates the SVGs in the cloud. Commit
`package-lock.json` if you run `npm install` locally so `npm ci` can pin
transitive dependencies.
