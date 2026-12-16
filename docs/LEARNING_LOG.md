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
| 2026-12-15 | Environment variables, `.env` vs `.env.example` | | `apps/api/.env.example` | `environment.ts` (but build-time) |
| 2026-12-15 | Dynamic module (`forRoot()`) | | `apps/api/src/app.module.ts` | `RouterModule.forRoot()` |
| 2026-12-15 | Global module (`isGlobal: true`) | | `apps/api/src/app.module.ts` | `providedIn: 'root'` |
| 2026-12-15 | `ConfigService` (typed with `ConfigService<Env, true>`) | | `apps/api/src/main.ts` | (none) |
| 2026-12-15 | Fail-fast config validation with a Zod schema (`z.infer`) | | `apps/api/src/config/env.schema.ts` | Reactive form `Validators` (but for config) |
| 2026-12-15 | ORM + Prisma (schema, CLI, generated client) | | `apps/api/prisma/schema.prisma` | Typed API client from codegen |
| 2026-12-15 | Driver adapter (`@prisma/adapter-pg`) | | `apps/api/src/prisma/prisma.service.ts` | (none) |
| 2026-12-15 | Lifecycle hooks (`OnModuleInit`, `OnModuleDestroy`) + `enableShutdownHooks()` | | `apps/api/src/prisma/prisma.service.ts`, `main.ts` | `ngOnInit`, `ngOnDestroy` |
| 2026-12-15 | `@Global()` module + `exports` | | `apps/api/src/prisma/prisma.module.ts` | `providedIn: 'root'` |
| 2026-12-16 | Feature module (imported by `AppModule`) | | `apps/api/src/health/health.module.ts` | Feature `NgModule` |
| 2026-12-16 | Route paths (`@Controller('api/health')`, `@Get()`) vs global prefix | | `apps/api/src/health/health.controller.ts` | Route config / Next.js `route.ts` |
| 2026-12-16 | Built-in HTTP exceptions (`ServiceUnavailableException` → 503) | | `apps/api/src/health/health.controller.ts` | (none; like `new Response(..., { status })`) |
| 2026-12-16 | `useValue` fake provider in a testing module | | `apps/api/src/health/health.controller.spec.ts` | `{ provide, useValue }` in `TestBed` |
| 2026-12-16 | Linter vs formatter (oxlint, Prettier, `no-floating-promises`) | | `apps/api/.oxlintrc.json`, `apps/api/.prettierrc` | `ng lint` (angular-eslint) + Prettier |
| 2026-12-16 | Line endings (CRLF vs LF), `.gitattributes` | | `.gitattributes` | (none) |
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
