# Lesson 01: Docker and Docker Compose

**Date:** 2026-12-14
**Roadmap step:** `docker-compose.yml` with postgres and redis
**Files:** [`docker-compose.yml`](../../docker-compose.yml)
**Docs:** https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/ · https://docs.docker.com/compose/intro/compose-application-model/

---

## 1. Why Docker?

Without Docker, every developer installs Postgres and Redis on their own machine. Versions differ, settings differ, Windows behaves differently from Linux, and you get "works on my machine" bugs.

With Docker, **the environment is described in a file that lives in Git**. Anyone (you on a new laptop, a teammate, a CI server) runs one command and gets the exact same Postgres 17 and Redis 7.

## 2. New terms

| Term | Meaning | Analogy |
|---|---|---|
| **Image** | A read-only package with a program + everything it needs (libraries + a tiny Linux). Downloaded, never edited. | A **class** |
| **Container** | A running instance of an image. Isolated from Windows: its own filesystem, network, processes. Can be started, stopped, deleted. | An **instance** (`new Postgres()`) |
| **Registry / Docker Hub** | Where images are downloaded from. | npm registry / PyPI |
| **Tag** | Version label after the `:`. `postgres:17-alpine` = Postgres 17 built on Alpine Linux (very small). | `"react": "18.2.0"` |
| **Port mapping** | `"5432:5432"` = host port → container port. A container is like a separate small computer; without a mapping, your code on Windows can't reach it. | Port forwarding on a router |
| **Volume** | Docker-managed storage that **outlives the container**. Without it, deleting the container deletes the database. | An external hard drive plugged into the container |
| **Service** | Compose's word for "one container + its config". | One entry in the file |
| **Healthcheck** | A command Docker runs regularly to ask "are you actually ready?". *Running* ≠ *ready*: Postgres needs a few seconds to start accepting connections. | A `/health` endpoint |
| **Detached (`-d`)** | Run in the background and give the terminal back. | `&` in bash |
| **`exec`** | Run a command **inside** an already running container. | SSH into it, briefly |
| **Eviction** | Redis deleting keys automatically when memory is full. | Cache clearing itself |

## 3. The file, line by line

```yaml
services:
  postgres:
    image: postgres:17-alpine
```
Always **pin the version**. With `postgres:latest`, one day you'd get Postgres 18, which can't read your Postgres 17 data files, and the container won't start.

```yaml
    restart: unless-stopped
```
If Docker Desktop restarts (e.g. after a reboot), bring this container back, unless *you* stopped it.

```yaml
    environment:
      POSTGRES_USER: portal
      POSTGRES_PASSWORD: portal
      POSTGRES_DB: portal
```
Environment variables **inside** the container. The official Postgres image reads these **on first start only** (when the data folder is empty) to create the user and database. Changing them later does nothing unless you delete the volume.
They match `DATABASE_URL=postgresql://portal:portal@localhost:5432/portal` in [ARCHITECTURE.md](../ARCHITECTURE.md). Hard-coded passwords are fine **only** for a throwaway local database; real ones go in `.env`.

```yaml
    ports:
      - "127.0.0.1:5432:5432"
```
Format: `hostIP:hostPort:containerPort`.
**Security point:** without `127.0.0.1`, Docker binds to `0.0.0.0`, meaning *every network interface*. Anyone on the same Wi-Fi could connect with `portal`/`portal`. Docker also bypasses the Windows firewall for published ports. With `127.0.0.1`, only your own machine can connect.

```yaml
    volumes:
      - postgres-data:/var/lib/postgresql/data
```
`volumeName:pathInsideContainer`. `/var/lib/postgresql/data` is where Postgres stores its files. That folder now lives in the named volume `postgres-data` (declared at the bottom), so it survives `docker compose down`.

```yaml
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U portal -d portal"]
      interval: 5s
      timeout: 5s
      retries: 10
```
Every 5 seconds, run `pg_isready` inside the container. After it succeeds, the status becomes `(healthy)`. `docker compose up -d --wait` waits for healthy, not just started. Later, other services can use `depends_on: { postgres: { condition: service_healthy } }`.

```yaml
  redis:
    image: redis:7-alpine
    command: ["redis-server", "--maxmemory-policy", "noeviction"]
```
`command` overrides the image's default start command. `noeviction` matters for **BullMQ**: if Redis ever evicted keys to free memory, queued jobs (e.g. a dose reminder) would **silently disappear**. With `noeviction`, Redis returns an error instead, and an error is a problem you can see.

```yaml
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
```
`redis-cli ping` answers `PONG` when Redis is ready.
`CMD` vs `CMD-SHELL`: `CMD` runs the program directly; `CMD-SHELL` runs the string through a shell (needed when you want shell features).

```yaml
volumes:
  postgres-data:
  redis-data:
```
Declares the named volumes. Docker creates them on first `up`.

**Container names:** Compose names containers `<folder>-<service>-<number>`, so `fhir-patient-portal-postgres-1`.

## 4. Commands

```bash
docker compose up -d              # start everything in the background
docker compose up -d --wait       # ...and wait until healthy
docker compose ps                 # status (look for "healthy")
docker compose logs -f postgres   # follow one service's logs (Ctrl+C to stop)
docker compose exec postgres psql -U portal    # SQL prompt inside the container
docker compose exec redis redis-cli            # Redis prompt
docker compose stop               # stop containers, keep them
docker compose down               # stop + remove containers (volumes stay = data stays)
docker compose down -v            # also delete volumes = WIPES THE DATABASE
```

## Try it yourself

```bash
docker compose ps
docker compose exec postgres psql -U portal
#   \l          list databases
#   \dt         list tables (none yet; Prisma will create them)
#   \q          quit
docker compose exec redis redis-cli
#   SET hello world
#   GET hello
#   exit
docker compose down && docker compose up -d
docker compose exec redis redis-cli GET hello     # still "world"? Why?
```

## What we verified

- Both containers `(healthy)`.
- `select version();` → `PostgreSQL 17.12`.
- `redis-cli ping` → `PONG`; `config get maxmemory-policy` → `noeviction`.

## Check yourself

1. Image vs container: explain with the class/instance analogy.
2. What does `127.0.0.1:` in the port mapping protect against?
3. You change `POSTGRES_PASSWORD` in the file and restart. Why can't you log in with the new password?
4. What's the difference between `down` and `down -v`?
5. Why must Redis use `noeviction` for BullMQ?
6. Why pin `postgres:17-alpine` instead of `postgres:latest`?
