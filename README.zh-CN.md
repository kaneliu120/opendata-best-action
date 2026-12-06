# OpenData Best 结构化网页数据（GitHub Action）

在 GitHub Actions 工作流里直接获取**结构化的公开网页数据**，写成 JSON、JSON Lines 或 CSV 文件：商品价格、电商列表、酒店价格、招聘职位、房源和企业名录，覆盖 181 个公开数据源（321 个接口，2026 年 12 月的数字，实时清单见 https://ai.opendata.best/packs）。每行就是一个实体（一个商品、一条房源、一个职位、一家公司），可以直接交给后续步骤：提交快照、与昨天对比、自动开 Issue、喂给 LLM。

[English](README.md)

```yaml
- uses: kaneliu120/opendata-best-action@v1
  with:
    dataset: indeed-com/search
    query_json: '{"keyword": "data engineer", "location": "Berlin", "country": "de"}'
    max_rows: 20
    output_format: csv
    api_key: ${{ secrets.OPENDATA_API_KEY }}
```

## 配置

1. 在 [shop.opendata.best](https://shop.opendata.best) 注册并生成 API 密钥（`odk_...`），新账户附带少量免费试用额度。
2. 在仓库 **Settings → Secrets and variables → Actions** 中新建名为 `OPENDATA_API_KEY` 的 secret。
3. 免费查看可用数据源（无需密钥）：

   ```yaml
   - uses: kaneliu120/opendata-best-action@v1
     with:
       dataset: catalog
       query_json: '{"query": "real estate"}'
       max_rows: 50
   ```

   每个端点的完整参数可通过免费发现端点 `https://ai.opendata.best/public/mcp` 的 `describe_source` 查看。

## 输入

| 输入 | 必填 | 默认值 | 说明 |
|---|---|---|---|
| `dataset` | 是 | | 站点标识（`amazon-com`）、带端点的标识（`amazon-com/products`）或 `catalog` |
| `endpoint` | 否 | `search` | 端点名称（`dataset` 中未写时使用） |
| `query_json` | 否 | `{}` | 端点参数，JSON 对象 |
| `max_rows` | 否 | `10` | 最多交付的行数，每个交付的行计费 |
| `output_format` | 否 | `json` | `json`、`jsonl` 或 `csv`（嵌套字段展开为 `a.b` 列） |
| `output_path` | 否 | `opendata/<dataset>-<endpoint>.<format>` | 输出文件（相对工作区） |
| `api_key` | 取数时必填 | | 从 secret 传入；`catalog` 不需要 |
| `wait_seconds` | 否 | `300` | 长任务继续读取的最长时间 |
| `fail_on_empty` | 否 | `false` | 没有数据时让步骤失败 |

## 输出

`row_count`（写入行数）、`output_path`（文件路径）、`job_id`、`status`、`done`（等待超时时为 `false`）。步骤会在 Job Summary 写入一张小表，API 密钥在日志中自动隐藏。

## 示例

见 [`examples/`](examples)：

- `price-snapshot.yml`：每日竞品价格快照（Amazon 搜索结果），以 CSV 提交，Git 历史即价格历史。
- `supplier-changes.yml`：每周 B2B 供应商名单（ThomasNet），有新增或消失时自动开 Issue。
- `daily-listings-report.yml`：每日职位（Indeed）与房源（Zillow）日报，上传为 Artifact 并写入 Job Summary。

## 计费

按用量计费：每个交付的行从预付的 OpenData Best 账户扣费（默认每行 0.005 美元，各数据源价格见目录）。零行、参数错误、数据源失败和超时均不收费。Action 本身免费开源（MIT）。

## 数据政策

OpenData Best 只提供网站上公开可访问的数据，在适用法律、robots.txt 指令和网站服务条款允许的范围内获取，不绕过访问控制、验证码或认证系统。详见 [Data Collection Compliance](https://kaneliu120.github.io/opendata-best-docs/compliance/)。
