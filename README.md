# OpenData Best Structured Web Data (GitHub Action)

[![GitHub Wiki](https://img.shields.io/badge/docs-GitHub%20Wiki-0969da)](https://github.com/kaneliu120/opendata-best-action/wiki) [![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/kaneliu120/opendata-best-action)

**All 127 Actors and Workers on every channel:** [docs/ACTORS_AND_CHANNELS.md](docs/ACTORS_AND_CHANNELS.md) · [Apify Store](https://apify.com/lentic_clockss) · [API.market store](https://api.market/store/opendata-best) · [Actor wiki directory](https://kaneliu120.github.io/wiki/apify-actors/)

Pull **structured public web data** into your workflow as JSON, JSON Lines or CSV: product prices,
marketplace listings, hotel rates, job postings, property listings and business directory records
from 181 public sources (321 endpoints in December 2026; the live list is at https://ai.opendata.best/packs).
Every row is one entity (one product, one listing, one job, one company),
ready for the next step: commit a snapshot, diff against yesterday, open an issue, feed an LLM.

[中文说明](README.zh-CN.md)

```yaml
- uses: kaneliu120/opendata-best-action@v1
  with:
    dataset: indeed-com/search
    query_json: '{"keyword": "data engineer", "location": "Berlin", "country": "de"}'
    max_rows: 20
    output_format: csv
    api_key: ${{ secrets.OPENDATA_API_KEY }}
```

## Setup

1. Create an account at [shop.opendata.best](https://shop.opendata.best) and generate an API key
   (`odk_...`). New accounts include a small free trial credit.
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
| `dataset` | yes | | Site slug (`amazon-com`), slug with endpoint (`amazon-com/products`), or `catalog` |
| `endpoint` | no | `search` | Endpoint, when not given in `dataset` |
| `query_json` | no | `{}` | Endpoint arguments as a JSON object |
| `max_rows` | no | `10` | Maximum rows to deliver; each delivered row is billed |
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

Complete workflows are in [`examples/`](examples):

| Workflow | What it does |
|---|---|
| [`price-snapshot.yml`](examples/price-snapshot.yml) | Daily competitor price snapshot from Amazon search results, committed as CSV so Git history becomes a price history |
| [`supplier-changes.yml`](examples/supplier-changes.yml) | Weekly B2B supplier list from ThomasNet; opens an issue when suppliers appear or disappear |
| [`daily-listings-report.yml`](examples/daily-listings-report.yml) | Daily job postings (Indeed) and property listings (Zillow) report uploaded as an artifact and posted to the job summary |

### Feed the rows to the next step

```yaml
- id: data
  uses: kaneliu120/opendata-best-action@v1
  with:
    dataset: booking-com
    query_json: '{"destination": "Singapore", "currency": "USD"}'
    max_rows: 10
    api_key: ${{ secrets.OPENDATA_API_KEY }}
- run: jq '.[] | {name, price}' "${{ steps.data.outputs.output_path }}"
```

## Pricing

Usage-based: each delivered row is charged to your prepaid OpenData Best account (default
US$0.005 per row; each source shows its own price in the catalog). Zero-row results, input errors,
source failures and timeouts are never charged. The action itself is free and open source (MIT).

## Data policy

OpenData Best provides access to publicly available data from websites, collected in compliance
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
