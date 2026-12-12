# Moneta

Moneta is a local-first money tracker built with React and TypeScript. It supports Supabase email/password authentication, a private PostgreSQL ledger protected by Row-Level Security, per-user IndexedDB caching, and offline retry for saved edits and deletions.

## Run locally

1. Install Node.js 20 or later and run `npm install`.
2. Create a Supabase project.
3. Apply `supabase/migrations/202612010001_initial_schema.sql` in the Supabase SQL Editor. This creates the five tables, RLS policies, and a signup trigger that seeds an account and default categories.
4. Copy `.env.example` to `.env.local`. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project’s API settings. Use the public anon key only; never put a service role key in the browser app.
5. In Supabase Auth settings, enable email/password sign-in and add `http://localhost:5173` as a redirect URL.
6. Run `npm run dev` and open the local URL printed by Vite.

With Supabase configured, create an account or sign in to load and sync your private cloud data. The sign-in screen also offers a device-only mode. That mode uses sample data on first run and stores edits in this browser’s IndexedDB; it does not send them to Supabase.

## Architecture status

- React + TypeScript PWA foundation and responsive UI: present.
- IndexedDB persistence, per-account cache, and offline retry: present.
- Deterministic cadence normalization and period views: present.
- Supabase email/password Auth and sync for profile, accounts, categories, transactions, and planned entries: wired; set project keys and apply the migration to enable it.
- Supabase schema and user-scoped RLS policies: included in `supabase/migrations/`.
- Capacitor Android project: generated and synced from the web build.
- iOS project/store build, automated e2e/unit checks, and production deployment: not completed. iOS packaging requires macOS/Xcode; production deployment requires a hosting project.

To refresh the Android project after web changes, run `npm run cap:sync`. `npm run cap:android` opens it in Android Studio when that tool is installed. Apply the SQL migration before creating an account so the signup trigger and RLS policies are ready.

All money values in the app and schema are stored in integer minor units (paise/cents). Planned entries are separate from actual transactions and do not change the account balance until logged as an actual.
