# API (NestJS)

The main backend of the FHIR Patient Portal. It serves FHIR R4 resources under `/fhir` and non-FHIR endpoints under `/api`.

See the [root README](../../README.md) and [`docs/`](../../docs) for the full project.

## Run

```bash
# from the repo root: start Postgres and Redis
docker compose up -d

# from apps/api
npm install
npm run start:dev      # http://localhost:3001, restarts on file changes
```

## Scripts

| Command | What it does |
|---|---|
| `npm run start:dev` | Dev server with watch mode |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start:prod` | Run the compiled app |
| `npm run seed` | Create fake users in the local database (password: `SEED_PASSWORD` in `.env`) |
| `npm test` | Unit tests (Vitest, `src/**/*.spec.ts`) |
| `npm run test:e2e` | End-to-end tests (Vitest + Supertest, `test/`). Needs Postgres and Redis |
| `npm run test:cov` | Unit tests with coverage |
| `npm run lint` | Lint with oxlint |
| `npm run format` | Format with Prettier |

## Notes

- The project is **ESM**: relative imports end in `.js` (e.g. `import { AppService } from './app.service.js'`), and `__dirname` doesn't exist (use `import.meta.dirname`).
- Tests use **Vitest**: mocks are `vi.fn()`, not `jest.fn()`.
