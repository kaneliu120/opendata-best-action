# OpenData Shop Structured Web Data (GitHub Action)

[![GitHub Wiki](https://img.shields.io/badge/docs-GitHub%20Wiki-0969da)](https://github.com/kaneliu120/opendata-best-action/wiki) [![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/kaneliu120/opendata-best-action)

**All 127 Actors and Workers on every channel:** [docs/ACTORS_AND_CHANNELS.md](docs/ACTORS_AND_CHANNELS.md) · [Apify Store](https://apify.com/lentic_clockss) · [API.market store](https://api.market/store/opendata-best) · [Actor wiki directory](https://kaneliu120.github.io/wiki/apify-actors/)

Pull **structured public web data** into your workflow as JSON, JSON Lines or CSV: product prices,
marketplace listings, hotel rates, job postings, property listings and business directory records
from a catalog of public sources (live list: https://ai.opendata.best/packs).
Every row is one entity (one product, one listing, one job, one company),
ready for the next step: commit a snapshot, diff against yesterday, open an issue, feed an LLM.

[中文说明](README.zh-CN.md)

```yaml
- uses: kaneliu120/opendata-best-action@v1
  with:
    dataset: <source-slug>/search        # find sources with dataset: catalog (free)
    query_json: '{"keyword": "data engineer", "location": "Berlin", "country": "de"}'
    max_rows: 20
    output_format: csv
    api_key: ${{ secrets.OPENDATA_API_KEY }}
```

## Setup

1. Create an account at [shop.opendata.best](https://shop.opendata.best) and create an API key
   (`odk_...`) on the [API keys page](https://shop.opendata.best/pages/account/ai). Every account
   can claim a one-time US$1 free credit on the [Balance page](https://shop.opendata.best/pages/account/balance) (verified email needed).
2. Add it as a repository secret named `OPENDATA_API_KEY`
   (**Settings → Secrets and variables → Actions**).
3. Find a source and its arguments. List sources for free, without a key:

   ```yaml
   - uses: kaneliu120/opendata-best-action@v1
     with:
       dataset: catalog
       query_json: '{"query": "real estate"}'
       max_rows: 50
   ```

   The catalog rows show each source's `site` slug, endpoints, price per row and row limit. The
   full input schema of every endpoint is published by the free discovery endpoint
   `https://ai.opendata.best/public/mcp` (`describe_source`).

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `dataset` | yes | | Source slug from the catalog (`<source-slug>`), slug with endpoint (`<source-slug>/search`), or `catalog` |
| `endpoint` | no | `search` | Endpoint, when not given in `dataset` |
| `query_json` | no | `{}` | Endpoint arguments as a JSON object |
| `max_rows` | no | `10` | Maximum rows to deliver; each delivered row is billed. The service currently returns up to 20 rows per call |
| `output_format` | no | `json` | `json`, `jsonl` or `csv` (nested fields flattened to `a.b` columns) |
| `output_path` | no | `opendata/<dataset>-<endpoint>.<format>` | File to write, relative to the workspace |
| `api_key` | for data | | Your key, from a secret. Not needed for `catalog` |
| `wait_seconds` | no | `300` | How long to keep reading a long-running job |
| `fail_on_empty` | no | `false` | Fail the step when no rows come back |
| `base_url` | no | `https://ai.opendata.best` | Change only for testing |

## Outputs

| Output | Description |
|---|---|
| `row_count` | Rows written |
| `output_path` | File written |
| `job_id` | Collection job ID |
| `status` | Final job status |
| `done` | `false` when `wait_seconds` ran out before the job finished |

The step also writes a short table to the job summary. The API key is masked in logs.

## Examples

Complete workflows are in [`examples/`](examples). Each one reads the source and its arguments from
repository variables, so you pick the source once in **Settings → Secrets and variables → Actions**.

| Workflow | What it does |
|---|---|
| [`daily-snapshot-diff.yml`](examples/daily-snapshot-diff.yml) | Daily snapshot of one source compared with yesterday: new rows, rows that disappeared and changed fields go to the job summary and are committed as a change report. **Uses `@v1.1.0`** |
| [`price-snapshot.yml`](examples/price-snapshot.yml) | Daily product price snapshot, committed as CSV so Git history becomes a price history |
| [`supplier-changes.yml`](examples/supplier-changes.yml) | Weekly B2B supplier list; opens an issue when suppliers appear or disappear |
| [`daily-listings-report.yml`](examples/daily-listings-report.yml) | Daily job postings and property listings report uploaded as an artifact and posted to the job summary |

### Versions

`@v1` stays on v1.0.0. v1.1.x changes only documentation, examples and the product name in
log, error and Job Summary text, so `@v1` and `@v1.1.2` collect the same data. To copy the new
`daily-snapshot-diff.yml` example as written, reference `kaneliu120/opendata-best-action@v1.1.0`
or later.

### Feed the rows to the next step

```yaml
- id: data
  uses: kaneliu120/opendata-best-action@v1
  with:
    dataset: <source-slug>/search
    query_json: '{"destination": "Singapore", "currency": "USD"}'
    max_rows: 10
    api_key: ${{ secrets.OPENDATA_API_KEY }}
- run: jq '.[] | {name, price}' "${{ steps.data.outputs.output_path }}"
```

## Pricing

Usage-based: each delivered row is charged to your prepaid OpenData balance (default
US$0.005 per row; each source shows its own price in the catalog). Zero-row results, input errors,
source errors and timeouts are never charged. If a job stops partway, you pay only for the rows
already delivered. The same balance pays for data file orders in the shop; top it up on the
[Balance page](https://shop.opendata.best/pages/account/balance).
The action itself is free and open source (MIT).

## Data policy

OpenData Shop provides access to publicly available data from websites, collected in compliance
with applicable laws, robots.txt directives and website terms of service. It does not bypass
access controls, CAPTCHAs or authentication systems. See
[Data Collection Compliance](https://kaneliu120.github.io/opendata-best-docs/compliance/).
Check the terms of the source sites before republishing data.

## Development

```bash
npm test                 # unit tests and an end-to-end run of src/index.js (no network)
npm run test:live        # also calls the live catalog endpoint
```

The action has no runtime dependencies and no build step.

## License

MIT
