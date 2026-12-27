---
name: verify-and-release
description: >-
  Verification, debugging, and safe Git commit/push workflow for PIXEL
  WILDERNESS on Windows PowerShell 5.1. Activate when running typecheck/build/
  tests, checking the dev server, or committing and pushing to origin main.
---

# Verify & Release Workflow (Windows PowerShell 5.1)

## 1. Full Verification Command
Run in a single PowerShell call (never use `&&`):
```powershell
npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm test
```
Expected result:
- `tsc --noEmit`: 0 errors
- `vite build`: clean production bundle in `client/dist/`
- `node --test tests/game.test.js`: 7/7 tests passing

## 2. Local Dev Server
- Start as background daemon: `npm run dev` (Backend `http://localhost:3000`, Vite Client `http://localhost:5173`).
- If port `3000` is squatted by a stale node process, check with `Get-NetTCPConnection -LocalPort 3000` before restarting.

## 3. Safe Git Commit & Push (Only When User Asks)
1. Inspect workspace first:
   ```powershell
   git status --short; git branch -vv
   ```
2. Confirm **no** `.env`, `data/*.db*`, or temporary scratch files appear in staged/untracked output.
3. Stage, commit with a concise conventional message, and push:
   ```powershell
   git add -A; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git commit -m "feat: <summary>"; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git push origin main; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git log -n 2 --oneline
   ```
