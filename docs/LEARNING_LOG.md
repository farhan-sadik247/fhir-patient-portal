# Learning Log

One line per new concept learned, with where it is used in the code. Claude Code adds an entry when it introduces something new; I add my own notes in my own words.

Use this to revise before interviews.

| Date | Concept | What it is (my words) | Where in code | Angular equivalent |
|---|---|---|---|---|
| 2026-12-14 | Docker image vs container | | `docker-compose.yml` | (none; like class vs instance) |
| 2026-12-14 | Docker Compose service, port mapping, volume, healthcheck | | `docker-compose.yml` | (none) |
| 2026-12-14 | Module | | `apps/api/src/app.module.ts` | `NgModule` |
| 2026-12-14 | Provider / Service | | `apps/api/src/app.service.ts` | `@Injectable()` service |
| 2026-12-14 | Dependency injection | | `AppController` constructor | Same DI idea |
| 2026-12-14 | Controller | | `apps/api/src/app.controller.ts` | (no direct match; like a route handler) |
| 2026-12-14 | Bootstrap (`NestFactory`) | | `apps/api/src/main.ts` | `bootstrapApplication()` |
| 2026-12-14 | Testing module (`Test.createTestingModule`) | | `apps/api/src/app.controller.spec.ts` | `TestBed.configureTestingModule` |
| 2026-12-14 | ESM (`.js` imports, top-level `await`) | | `apps/api/src/main.ts` | (none) |
| | Pipe | | | Pipes, but for validating/transforming input |
| | Guard | | | Route guards (`CanActivate`) |
| | Interceptor | | | HTTP interceptors |
| | Exception filter | | | `ErrorHandler` |
| | Custom decorator | | | |
| | Cron job | | | |
| | Queue (BullMQ) | | | |
| | FHIR resource | | | |
| | FHIR Bundle | | | |
| | OperationOutcome | | | |

## Questions to revisit

- 

## Mistakes I made and what I learned

- 
