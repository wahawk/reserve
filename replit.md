# Workspace

## Overview

Restaurant Reservation Assistant — a full-stack app to track hard-to-get restaurant reservations across OpenTable, Resy, and Tock. Users can manage restaurants, track booking windows, and create reservation requests.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite, TailwindCSS, shadcn/ui, react-hook-form, date-fns, framer-motion

## Structure

```text
artifacts-monorepo/
├── artifacts/
│   ├── api-server/         # Express API server
│   └── reserve/            # Restaurant Reservation Assistant frontend
├── lib/
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── tsconfig.json
└── package.json
```

## Features

- **Restaurant Management**: Add/edit/delete restaurants with booking platform info (OpenTable, Resy, Tock), reservation window details (days in advance + time of day), cuisine type, city
- **Restaurant Search**: Search by name and/or city
- **Reservation Requests**: Create reservation requests specifying desired date, time, and party size. App computes exactly when the booking window opens.
- **Dashboard**: Overview of tracked restaurants and active reservation requests
- **SMS Reminders**: Twilio sends SMS alerts to TWILIO_TO_NUMBER at 24h and 30min before each reservation's booking window opens. Scheduler runs every 60s in the API server. Sent timestamps tracked in DB to prevent duplicates.

## SMS / Twilio

Twilio is integrated manually (not via Replit integration). Credentials stored as secrets:
- `TWILIO_ACCOUNT_SID` — Account SID from Twilio console
- `TWILIO_AUTH_TOKEN` — Auth token from Twilio console
- `TWILIO_FROM_NUMBER` — Twilio sending number (e.g. +15551234567)
- `TWILIO_TO_NUMBER` — Personal cell to receive alerts

If re-adding, use `proposeIntegration` for the Twilio connector, or ask the user for the 4 credentials above and store as secrets. Do NOT use the Replit integration flow (user has dismissed it twice).

## Database Schema

- `restaurants` — stores restaurant info including platform and booking window
- `reservations` — stores reservation requests linked to restaurants

## API Endpoints (all under /api)

- `GET /api/restaurants` — list all
- `GET /api/restaurants/search?query=&city=` — search
- `POST /api/restaurants` — create
- `PATCH /api/restaurants/:id` — update
- `DELETE /api/restaurants/:id` — delete
- `GET /api/reservations` — list all (with embedded restaurant)
- `POST /api/reservations` — create
- `PATCH /api/reservations/:id` — update
- `DELETE /api/reservations/:id` — delete

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`.

- **Always typecheck from the root** — `pnpm run typecheck`
- Root `tsconfig.json` lists lib packages as project references (not artifacts)

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build`
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes in `src/routes/`:
- `health.ts` — health check
- `restaurants.ts` — restaurant CRUD + search
- `reservations.ts` — reservation request CRUD with booking window computation

### `artifacts/reserve` (`@workspace/reserve`)

React + Vite frontend. Pages: Dashboard, Restaurants, Reservations, Search.

### `lib/db` (`@workspace/db`)

Database schemas: `restaurants.ts`, `reservations.ts`

Production migrations are handled by Replit when publishing. In development, use `pnpm --filter @workspace/db run push`.
