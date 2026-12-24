# FHIR Patient Portal

An open-source patient portal built on the **HL7 FHIR R4** standard. Patients can book appointments, view prescriptions and see lab results. Doctors can record visits, prescribe medicines and add results. A Python service reads uploaded lab reports and turns them into structured FHIR data.

> Status: in development. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Features (planned)

- FHIR R4 REST API for Patient, Practitioner, Appointment, Encounter, MedicationRequest and Observation
- Role-based access for patients, practitioners and admins
- Appointment booking and medicine reminders (scheduled jobs + queues)
- Lab report upload with automatic extraction into `Observation` resources (FastAPI service)
- Health trend insights (for example, blood pressure over time)
- Swagger/OpenAPI documentation

## Tech stack

NestJS · PostgreSQL · Prisma · Redis · BullMQ · FastAPI · Next.js · Tailwind · Docker

## Getting started

### Prerequisites
- Node.js LTS
- Python 3.12
- Docker Desktop

### Setup

```bash
git clone https://github.com/farhan-sadik247/fhir-patient-portal.git
cd fhir-patient-portal

# 1. Start database and redis
docker compose up -d postgres redis

# 2. API
cd apps/api
cp .env.example .env     # then set JWT_SECRET and INSIGHTS_API_KEY (the same as in step 4)
npm install
npx prisma migrate dev
npm run seed             # fake users, e.g. admin@portal.test (password: SEED_PASSWORD in .env)
npm run start:dev        # http://localhost:3001  (Swagger at /docs)

# 3. Web
cd ../web
cp .env.example .env.local
npm install
npm run dev              # http://localhost:3000

# 4. Insights service (from Phase 5)
cd ../../services/insights
python3.12 -m venv .venv                 # Windows: py -3.12 -m venv .venv
source .venv/bin/activate                # Windows: .venv\Scripts\activate (Git Bash: source .venv/Scripts/activate)
pip install -r requirements-dev.txt      # requirements.txt is enough without the tests
cp .env.example .env                     # then set INSIGHTS_API_KEY
pytest
uvicorn app.main:app --reload --port 8000
```

## Documentation

| Doc | Purpose |
|---|---|
| [Project brief](docs/PROJECT_BRIEF.md) | Goals, users, scope |
| [Architecture](docs/ARCHITECTURE.md) | System design and data flow |
| [FHIR guide](docs/FHIR_GUIDE.md) | Supported resources and conventions |
| [Data model](docs/DATA_MODEL.md) | Database schema |
| [API spec](docs/API_SPEC.md) | Endpoints |
| [FastAPI service](docs/FASTAPI_SERVICE.md) | Python service spec |
| [Roadmap](docs/ROADMAP.md) | Phases and progress |
| [Decisions](docs/DECISIONS.md) | Architecture decision log |

## Disclaimer

This is a learning and portfolio project. It is **not** a certified medical system and must not be used with real patient data.

## License

MIT
