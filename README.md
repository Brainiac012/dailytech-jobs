# DailyTech Jobs

DailyTech Jobs is a US-focused software engineering job tracker with a web dashboard and a daily public job-feed collector.

## Current features
- Responsive job-search dashboard
- Search by title, company, location and description
- Filter by remote, hybrid and on-site
- Save jobs in the browser
- Daily GitHub Actions collection from configured public Greenhouse and Lever boards
- Duplicate removal by application URL
- Public employer application links and descriptions

## Run locally
Requires Node.js 20+ and Python 3.12+.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Run the collector manually
```bash
python scripts/collect_jobs.py
```

The collector writes `public/jobs.json`. GitHub Actions runs it daily at 07:00 UTC and can also be started manually from the Actions tab.

## Deploy the dashboard
Import this repository into Vercel and deploy it as a Next.js project. No Google Cloud billing account is required for the dashboard or the public job collector.

## Important limitations
- The initial collector covers a starter set of public Greenhouse and Lever boards, not every US employer or job board.
- The target of 100 listings is not guaranteed; only jobs actually returned by the configured sources and passing the US/software filters are shown.
- Work authorization and visa sponsorship are not inferred. They are marked as undisclosed until checked on the employer's own listing.
- Google Sheets synchronisation is a separate integration step. It requires a secure service-account credential or OAuth connection; never commit credentials to this repository.

## Spreadsheet columns
Company Name, Job Title, Location / Country, Remote, Hybrid or On-site, Job Application Link, Job Description.
