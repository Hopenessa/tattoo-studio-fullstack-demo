# Tattoo Studio — Full-stack Local Demo

An isolated portfolio demonstration of a tattoo studio website, scheduling API, admin workspace and Telegram bot workflow. **All client records and contacts are fictional. This repository contains no production database, credentials, Git history or server deployment details.**

## Run locally

Use Node.js 24 and npm:

```sh
npm ci
npm run demo
```

- Portfolio: http://127.0.0.1:5194
- Admin: http://127.0.0.1:5195 — username `demo`, password `demo-only-password-2026`
- Telegram simulator: http://127.0.0.1:8898

Sign in to the admin, then approve the matching login request in the **local Telegram simulator**. Book a fictional session or request a consultation to see live updates and notifications. The simulator supports commands, inline confirmation/cancellation/rescheduling buttons and security approvals. Changes persist in an ignored, locally generated SQLite file under `server/data/`; no database file is distributed. Close the demo before deleting that generated data directory if you want fresh fixtures.

The launcher uses different ports from the original project, sanitizes its environment and does not load an `.env` file. Node API fetch requests to external services are blocked. Simulated verification replaces Cloudflare in the local UI; the real Turnstile validation module and its tests remain as integration examples. All listeners bind to loopback. Do not expose or deploy this demo to the internet.

## Features

- React/TypeScript portfolio, responsive artwork gallery, modal booking and accessibility support.
- SQLite reservations with conflict checks, editable intervals, consultation conversion and live updates.
- Separate admin frontend, password hashing, Telegram approval flow, recovery-code handling and idle session expiry.
- Bot command views, booking administration, retrying notification outbox and reminders, demonstrated using a local transport.
- Retention, online SQLite backups, encrypted offsite-transfer and health-assessment modules with tests. External backup/monitor deployment is not configured by this demo.

## Validation

```sh
npm run test:booking
npm run build
npm run build:admin
npm run audit:publication
npm run package:publication
```

`package:publication` assembles a new allowlisted `publication/` folder, without runtime data, dependencies, build outputs, local settings or Git metadata, and scans it. Do not upload the entire local folder blindly. Review the generated publication report before creating a repository. No command here pushes, deploys or contacts the original installation.

## Scope and security

This is an intentionally modified demo, not the live deployment. Real bot tokens, Google credentials, private recovery keys, live domains/IPs, owner identities, production deployment scripts and operational incident notes are absent. Do not replace placeholders with real values in tracked files. Backend source visibility can still help someone study shared implementation patterns; this copy does not prove that another deployment has no vulnerabilities.

Sample contacts use reserved example domains and fictional 555 numbers. Do not enter real client data. The application is not a legal client-record, medical-consent or payment system. Its local privacy page describes the demo rather than representing a business policy.

## Artwork

The included visual assets originated in a tattoo portfolio and retain their respective owners' copyright. Their inclusion does not grant permission to reuse, sell or redistribute the artwork. No open-source license for those assets or the whole project is implied. Confirm permission from the rights holder before publishing or reusing them.
