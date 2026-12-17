# RAMA

Acoustic panel estimator for Senses Akustik, used by the design, sales and production teams. It is the web version of the RAMA desktop app (v1.34). The calculations are ported line for line, and tests check that they give the same results as the desktop app.

You enter a site's walls, sizes, openings, product, colour, sheet size and fabric. RAMA works out:

- the panel layout on each wall;
- how the panels are cut from raw sheets, reusing offcuts between walls of the same material;
- sheet and fabric quantities;
- wastage;
- sales quantities and a purchase forecast.

It also exports the Excel workbook, the sales PDF and the desktop project file. It imports desktop `.json` files and the RAMA Excel template.

**Stack:** Next.js 16 (App Router) · React 19 · Tailwind 4 · Prisma 7 + PostgreSQL · Better Auth (Google sign-in) · exceljs · pdf-lib.

## Access

- People sign in with their **@sensesakustik.com Google account**. There are no passwords.
- Only people a Super Admin has added on the **People** page can sign in. Suspending someone signs them out at once.
- Emails listed in `SUPERADMIN_EMAILS` are always Super Admins. Use this for the first admin. These people can't be demoted or suspended in the app.

| Access      | Can do                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------- |
| Super Admin | Everything below, plus managing people and the Activity log                               |
| Estimator   | Create, edit, import, duplicate and delete their own projects; download reports           |
| Viewer      | Open any project, see the estimate and download reports. Can't change anything            |

## Run it locally

You need Node 22 or later. As with the Senses website, **local development uses the staging database** (Neon `rama-staging`). **Never point `.env` at the live database.**

```bash
npm install
cp .env.example .env    # then fill it in (below)
npm run dev             # http://localhost:3000
```

In `.env`:

- **`DATABASE_URL` / `DATABASE_URL_UNPOOLED`:** the pooled and direct connection strings of `rama-staging`. This repo is linked to that Neon project (`neon.ts`), so `neon env pull` fills them in. Install the CLI with `npm i -g neon`, then run `neon login` once. You can also copy them from Vercel → Storage → the Neon database.
- **`BETTER_AUTH_URL`:** `http://localhost:3000`.
- **`BETTER_AUTH_SECRET`:** a secret just for your PC. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
- **`RAMA_DEV_LOGIN`:** `1`. The login page then offers "Sign in as…" for everyone with access and for the `SUPERADMIN_EMAILS` people, so you don't need Google on your PC.

The staging deploy creates and updates the tables, so you don't run migrations locally. Never run `prisma migrate reset` or `prisma db push` against the staging database: they can delete its data.

## Google sign-in setup (one time)

Do this with a Google Workspace admin account. It's free.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project named **RAMA**.
2. Open **Google Auth Platform → Branding**. Set the app name to RAMA and the support email to a company address.
3. Open **Audience** and choose **Internal**. Only accounts in your Workspace can then sign in.
4. Open **Clients → Create client → Web application**. Add these redirect URIs:
   - `https://rama.sensesakustik.com/api/auth/callback/google` (live)
   - `https://senses-rama-staging.vercel.app/api/auth/callback/google` (staging)
   - `http://localhost:3000/api/auth/callback/google` (for local development)
5. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

`BETTER_AUTH_SECRET` signs login sessions. Generate it with `openssl rand -base64 32` and keep it secret. If you change it, everyone is signed out.

## Checks

```bash
npm run typecheck
npm run lint
npm test          # calculation engine vs the desktop app (64 projects), plus catalogue rules
npm run build
```

### Engine tests against the desktop app

`lib/engine/` reproduces the desktop app's Python calculations exactly, including:

- Python rounding;
- `sum()` precision;
- sort order and tie-breaks;
- dictionary order.

`tests/golden/expected/` holds the desktop app's own results for 64 projects. These are random walls plus hand-made cases: openings, a pool of more than 250 pieces, and error cases. `npm test` checks every figure against them.

Re-create the expected results when the Python app changes:

```bash
export RAMA_PY="/path/to/RAMA_v1.34_dummy_login.py"
py -I scripts/golden/export_catalog.py   # desktop catalogue → tests/golden/desktop-catalog-data.ts
py -I scripts/golden/make_fixtures.py    # test projects → tests/golden/fixtures/
py -I scripts/golden/run_python.py       # desktop results → tests/golden/expected/
npm test
```

`node --conditions=react-server tests/golden/diff.ts random-01.json` prints the first differences for one project when a test fails.

The golden tests run on the desktop app's own catalogue (`tests/golden/desktop-catalog.ts`), not the database catalogue. So they check the calculations, whatever products the client sells.

## Product catalogue

Products, sizes, thicknesses, colours and fabrics come from the database, not the code. They live in four tables: `CatalogProduct`, `CatalogProductSize`, `CatalogFinishGroup` and `CatalogFinish`. The migration `20261217090000_catalogue` loads them from the client's Product & Finish Master (`data/product-finish-master.xlsx`).

The master file lists what is sold, but not how RAMA should lay it out or buy it. The rules come from `scripts/catalog/master-to-sql.mjs`:

- **Kind:** `SHEET` (cut from raw sheets, offcuts reused), `CARA` (always continuous, no reuse), `CUSTOM` (made to size, always fabric-wrapped) or `PIECE` (listed only, not on walls yet).
- **Usable size** of each sheet, and the **purchase material**.
- **Fabric wrap** per side, and the size **limits** of made-to-size products.
- **Older names**, so desktop files with Plain Panel or Arcstick A/B still open.

Every rule the file doesn't state is written to the product's `assumptions` column for the client to confirm.

To rebuild the seed SQL from an updated master file, run `node scripts/catalog/master-to-sql.mjs data/product-finish-master.xlsx > seed.sql`. Once the catalogue editor exists, Super Admins change the catalogue there instead.

## Deploying

Each environment has its own database, `BETTER_AUTH_SECRET` and `.env` settings.

| Branch    | Environment | Address                            | Runs on                                   |
| --------- | ----------- | ---------------------------------- | ----------------------------------------- |
| `staging` | Staging     | `https://senses-rama-staging.vercel.app` | Vercel, with a Neon database              |
| `main`    | Live        | `https://rama.sensesakustik.com`   | EC2 t3.medium with RDS PostgreSQL, Mumbai |

Work goes to `staging` first. Merge it into `main` to go live.

**Staging (Vercel).** Staging has no custom domain: it uses the project's Vercel address. The Production Branch is `staging`, and the ignored build step skips every other branch. The build command is `prisma migrate deploy && npm run build`. Settings come from `.env.example`, entered as Production variables in the Vercel project, with `BETTER_AUTH_URL` set to the Vercel address. `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are copied from Neon. Imports larger than 4.5 MB fail there, because of Vercel's upload limit.

**Live (EC2).**

- **Code:** cloned to `/home/ubuntu/rama`, with settings in `.env`.
- **Running:** the app runs under PM2 (`ecosystem.config.cjs`) on port 3000, behind nginx with a certbot HTTPS certificate. Set `client_max_body_size 10m` in nginx.
- **Deploys:** every push to `main` runs `.github/workflows/deploy.yml`. It pulls, runs migrations, builds into whichever of `.next-a` / `.next-b` isn't live, and reloads PM2, so there is no downtime.
- **Deploy secrets:** add `EC2_HOST` (the Elastic IP) and `EC2_SSH_KEY` (the server's private key) in GitHub → Settings → Secrets and variables → Actions.
- **First start:** run `npm ci && npx prisma migrate deploy && npm run build && pm2 start ecosystem.config.cjs && pm2 save` once.

The building step needs no database or secrets.

Remote databases connect over TLS. To also verify the RDS certificate, add Amazon's CA bundle to `ssl` in `lib/db.ts`.

The site sends `noindex` headers and `robots.txt` blocks all crawlers.

**Local sign-in without Google:** with `RAMA_DEV_LOGIN=1` in `.env`, `npm run dev` shows "Sign in as…" links on the login page for everyone with access. It works only under `next dev`, so a production build ignores the setting.

## Where things are

| Path                        | What                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| `lib/engine/`               | The calculations: layout, packing, fabric, estimate, sales, editing rules, desktop file format |
| `lib/catalog.ts`            | Loads the product catalogue from the database (`lib/engine/catalog.ts` has its lookups)  |
| `lib/estimate-service.ts`   | Runs an estimate and shapes it for the screens                                           |
| `lib/export/`, `lib/import/` | Excel and PDF exports, Excel import and template                                        |
| `lib/auth.ts`, `lib/session.ts` | Google sign-in, the access check on every request, roles                             |
| `app/actions/`              | Server actions (each checks access itself)                                               |
| `app/(app)/`                | Pages: projects, project editor, people, activity                                        |
| `components/editor/`        | Wall form, walls table, openings, elevation drawing, colour and fabric masters           |
| `components/results/`       | Estimate summary, sheet cut plans, sales and purchase, offcut log, fabric rolls          |

Projects are saved in the desktop app's JSON format, in `Project.doc`. Each project has a version number. If someone saved it after you opened it, your save is refused, so nobody overwrites another person's work.
