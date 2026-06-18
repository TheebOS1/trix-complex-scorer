# Deploy Online Guide

This version supports two database modes:

1. Local mode: SQLite, when there is no DATABASE_URL environment variable.
2. Online mode: PostgreSQL, when DATABASE_URL is set.

For free online hosting with saved results, use:

- Render for the Node.js web app
- Supabase for the PostgreSQL database

## Render settings

Build Command:

```bash
npm install
```

Start Command:

```bash
npm start
```

Environment Variable:

```text
DATABASE_URL=your_supabase_connection_string
```

## Local run

```bash
npm install
npm start
```

Then open:

```text
http://localhost:3000
```
