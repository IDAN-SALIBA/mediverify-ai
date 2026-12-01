# Registry snapshot

`greenbook-snapshot.json` in this folder is the local copy of the NAFDAC Greenbook used by the NAFDAC number check. Build it with:

```bash
npm run import:greenbook -- --input ./path/to/greenbook-export.json
```

The input can be any JSON export of Greenbook records with registration numbers and product names. See `scripts/import-greenbook.mjs` for the field names it accepts.

Without this file the app still works: NAFDAC checks fall back to format rules plus a link to the official Greenbook, and say so to the user.

Refresh the snapshot regularly (monthly is a sensible default). Users see its date on every result. Only obtain Greenbook data in ways NAFDAC's terms allow.
