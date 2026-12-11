# GitHub Repository Setup & Workflow (Phase 7)

- **Repository URL:** `https://github.com/rsrtechec-source/Dry-Fruits`
- **Primary Branch:** `main`
- **Excluded Files (`.gitignore`):** `.env`, `.env.*.local`, `node_modules/`, `data/*.json`, `data/*.tmp`, `data/uploads/`, `dist/`, `build/`, `*.log`, `logs/`, `*.bak`

## Pre-Push Verification Commands

Run these checks locally before committing or pushing:

```powershell
cd dakshayini-dry-fruits
npm run check
$env:DATABASE_URL="postgresql://dakshayini:placeholder@localhost:5432/dakshayini"; npm run db:validate
npm test
git status -s
```

## Standard Git Push Workflow

```powershell
git add -A
git commit -m "Describe your verified change"
git push -u origin main
```

Never force-push (`git push --force`) to `main` and never commit `.env` or secret keys.
