# SplitMate

**Split expenses. Not friendships.**

![CI](https://github.com/SautrikCh14/splitmate/actions/workflows/ci.yml/badge.svg)

A full-stack group expense manager for trips, flatmates and teams. Add shared expenses, see who owes whom, and settle up with as few payments as possible.

## Features

- **Groups** with invite codes and three roles: owner, admin and member.
- **Four ways to split:** equally, by exact amounts, by percentage, or by shares, with a live preview.
- **Balances and settle-up:** who owes whom, a minimal payment plan, and a payment history with cancellation.
- **Recurring expenses:** daily, weekly, monthly or yearly, with pause and resume.
- **Analytics:** spending by month, category and person.
- **Activity timeline and comments** on expenses.
- **CSV export** of expenses and payments.
- **Account:** profile, password change, log out of all devices, and account deletion.

## Tech stack

| Part | Tools |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, React Router, Axios, Recharts |
| Backend | Node.js, Express 5, Zod |
| Database | PostgreSQL with Prisma |
| Auth | JWT in an HttpOnly cookie, bcrypt |
| Tests | Vitest, Testing Library, Supertest, axe-core |

## Decisions worth a look

**Money is never a floating-point number.** Every amount is stored and calculated as a whole number of paise (or cents). Typed amounts are read from the text directly.

**Splits always add up.** ₹100 between three people is 33.34, 33.33 and 33.33. Leftover paise go to the largest remainders, and ties go to whoever joined the group first.

**Balances are calculated, never stored.** They come from expenses and payments every time, so they cannot drift out of step with the history.

**Fewest payments.** For up to 16 people with a balance, the settle-up plan is the true minimum number of payments. Larger groups use a greedy method.

**Recurring expenses are not created twice.** Each one is locked while it is processed, and the new expense and the next date are saved in one transaction. A monthly bill on the 31st stays on the 31st, falling back to the last day in shorter months.

**Currencies never mix.** A group has one currency, and totals are shown per currency.

## Security

- Passwords are hashed with bcrypt. The login cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
- Changing or resetting a password signs out other devices.
- Every input is validated on the server, and people outside a group get "not found".
- Rate limits on the API, with stricter ones on sensitive routes.
- CSV cells that a spreadsheet could run as a formula are neutralised.
- Error logs hide passwords, tokens and database details.
- The server refuses to start in production with a weak secret or a non-HTTPS site address.
- Deleting an account anonymises it, so other people's balances stay correct.

## Getting started

You need **Node.js 22 or newer** and **PostgreSQL 15 or newer**.

### 1. Clone and create the databases

```bash
git clone https://github.com/SautrikCh14/splitmate.git
cd splitmate
```

Create two empty PostgreSQL databases: `splitmate` and `splitmate_test`.

### 2. Set up the server

```bash
cd server
npm install
cp .env.example .env
cp .env.example .env.test
```

Edit `.env` with your database password and a random secret. In `.env.test`, set `NODE_ENV=test` and point `DATABASE_URL` at `splitmate_test`.

```bash
npx prisma generate
npx prisma migrate deploy
NODE_ENV=test npx prisma migrate deploy
npm run dev
```

The API runs at `http://localhost:5000`. Check `http://localhost:5000/api/health`.

The `NODE_ENV=test` line works in Git Bash, macOS and Linux.

### 3. Set up the client

In a second terminal:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

### 4. Add demo data (optional)

```bash
cd server
npm run seed:demo
```

Then log in as `eren@example.com` with the password `Demo@1234`. Other demo users are `mikasa@`, `armin@` and `levi@example.com`. These are public demo accounts, so never use them for real data.

## Tests

```bash
cd server && npm test
cd client && npm test && npm run lint
```

Server tests run against `splitmate_test`, which they **empty**. Never point it at a database you care about.

## API overview

| Area | Base path |
| --- | --- |
| Accounts and sessions | `/api/auth` |
| Groups and members | `/api/groups` |
| Expenses | `/api/expenses` |
| Comments | `/api/expenses/:id/comments`, `/api/comments/:id` |
| Balances | `/api/balances`, `/api/groups/:id/balances` |
| Payments | `/api/settlements` |
| Recurring expenses | `/api/recurring` |
| Analytics | `/api/analytics` |
| Activity | `/api/activity` |
| Export | `/api/exports` |
| Profile | `/api/profile` |

## Project structure

```
splitmate/
├── client/          React app
│   ├── src/         pages, components, services, utils
│   └── tests/
└── server/
    ├── prisma/      schema and migrations
    ├── src/         routes, controllers, services, validators
    ├── scripts/     demo data
    └── tests/       unit and API tests
```

## Known limitations

- There is no email service. Password reset prints a link in the server terminal, in development only.
- Recurring dates use UTC.
- Payments are recorded, not processed. No money moves through the app.
- Frontend tests do not yet cover every screen.

## Live URL
splitmate.sautrik.in

## Architecture

```mermaid
flowchart TD
    A["User / Browser"] --> B["React + Vite Frontend"]

    subgraph Vercel["Vercel - Frontend Hosting"]
        B
    end

    B -->|"HTTP Requests / Axios"| C["Express.js REST API"]

    subgraph Render["Render - Backend Hosting"]
        C --> D["Routes & Middleware"]
        D --> E["Controllers"]
        E --> F["Services & Validation"]
        F --> G["Prisma ORM"]
    end

    G -->|"Database Queries"| H[("PostgreSQL Database")]

    subgraph Neon["Neon - Database Hosting"]
        H
    end

    H -->|"Query Results"| G
    G --> F
    F --> E
    E --> D
    D -->|"JSON API Response"| B

    style A fill:#64748b,color:#fff,stroke:#475569
    style B fill:#2563eb,color:#fff,stroke:#1d4ed8
    style C fill:#16a34a,color:#fff,stroke:#15803d
    style D fill:#16a34a,color:#fff,stroke:#15803d
    style E fill:#16a34a,color:#fff,stroke:#15803d
    style F fill:#16a34a,color:#fff,stroke:#15803d
    style G fill:#7c3aed,color:#fff,stroke:#6d28d9
    style H fill:#7c3aed,color:#fff,stroke:#6d28d9
    ```

## Deployment Architecture

SplitMate uses the following services for production deployment:

- **Vercel:** Hosts the React + Vite frontend.
- **Render:** Hosts the Express.js backend REST API.
- **Neon:** Provides the hosted PostgreSQL database.

The frontend communicates with the backend through REST API requests, while the backend uses Prisma ORM to interact with the Neon PostgreSQL database.

```mermaid
flowchart TD
    A["User / Browser"] --> B["Frontend"]
    B --> C["Backend API"]
    C --> D[("PostgreSQL Database")]

    subgraph Vercel["Vercel"]
        B
    end

    subgraph Render["Render"]
        C
    end

    subgraph Neon["Neon"]
        D
    end

    style A fill:#64748b,color:#fff
    style B fill:#2563eb,color:#fff
    style C fill:#16a34a,color:#fff
    style D fill:#7c3aed,color:#fff
    ```

## Screenshots

<div align="center">

  <img src="screenshots/landing.png" width="48%" alt="Landing Page"/>
  <img src="screenshots/dashboard.png" width="48%" alt="Dashboard"/>

  <img src="screenshots/group.png" width="48%" alt="Groups"/>
  <img src="screenshots/balances.png" width="48%" alt="Balances"/>

  <img src="screenshots/analytics.png" width="48%" alt="Analytics"/>

</div>

