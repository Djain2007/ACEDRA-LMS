# Contributing to Acedra LMS

Thank you for your interest in contributing to Acedra LMS.

## Development Workflow

1. **Fork & Clone**: Fork the repository on GitHub and clone your fork locally.
2. **Runtime Requirements**: Use Node.js 22 LTS (`.nvmrc`) and npm 10+.
3. **Install Dependencies**:
   ```bash
   npm ci
   ```
4. **Create a Feature Branch**:
   ```bash
   git checkout -b feat/short-descriptive-name
   ```
5. **Keep Demo Data Out of Production**:
   - Never hardcode fictional institutions, demo users, or sample credentials in application code (`src/app/`, `src/components/`, `src/config/`).
   - Synthetic test fixtures belong in `tests/`. Development-only seeding belongs exclusively in `src/server/db/demo-seed.ts` and must remain blocked in production.
6. **Verify Before Opening a Pull Request**:
   ```bash
   npm run lint
   npm run typecheck
   npm run test
   npm run verify:release
   npm run build
   ```

## Commit Conventions

Use clear, descriptive commit messages following [Conventional Commits](https://www.conventionalcommits.org/):

- `feat: ...` — new user-facing capability
- `fix: ...` — bug fix or security patch
- `docs: ...` — documentation updates
- `chore: ...` — build, CI, or dependency maintenance
- `test: ...` — automated tests

## Pull Request Checklist

- Ensure all CI checks pass across Linux, Windows, and macOS.
- Add or update tests for every behavior or security change.
- Update relevant documentation under `docs/` when changing configuration, APIs, or deployment behavior.
- Never include `.env`, local databases (`.data/`), or credentials in commits.
