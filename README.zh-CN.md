# OpenData Shop 结构化网页数据（GitHub Action）

在 GitHub Actions 工作流里直接获取**结构化的公开网页数据**，写成 JSON、JSON Lines 或 CSV 文件：商品价格、电商列表、酒店价格、招聘职位、房源和企业名录，覆盖上百个公开数据源（实时清单见 https://ai.opendata.best/packs）。每行就是一个实体（一个商品、一条房源、一个职位、一家公司），可以直接交给后续步骤：提交快照、与昨天对比、自动开 Issue、喂给 LLM。

[English](README.md)

```yaml
- uses: kaneliu120/opendata-best-action@v1
  with:
    dataset: <source-slug>/search        # 用 dataset: catalog 免费查数据源
    query_json: '{"keyword": "data engineer", "location": "Berlin", "country": "de"}'
    max_rows: 20
    output_format: csv
    api_key: ${{ secrets.OPENDATA_API_KEY }}
```

## 配置

1. 在 [shop.opendata.best](https://shop.opendata.best) 注册，在 [API 密钥页](https://shop.opendata.best/pages/account/ai) 创建 API 密钥（`odk_...`）。每个账户可以在[余额页](https://shop.opendata.best/pages/account/balance)领取一次 1 美元免费额度（需要验证邮箱）。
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
| `dataset` | 是 | | 目录里的数据源标识（`<source-slug>`）、带端点的标识（`<source-slug>/search`）或 `catalog` |
| `endpoint` | 否 | `search` | 端点名称（`dataset` 中未写时使用） |
| `query_json` | 否 | `{}` | 端点参数，JSON 对象 |
| `max_rows` | 否 | `10` | 最多交付的行数，每个交付的行计费；目前每次调用最多返回 20 行 |
| `output_format` | 否 | `json` | `json`、`jsonl` 或 `csv`（嵌套字段展开为 `a.b` 列） |
| `output_path` | 否 | `opendata/<dataset>-<endpoint>.<format>` | 输出文件（相对工作区） |
| `api_key` | 取数时必填 | | 从 secret 传入；`catalog` 不需要 |
| `wait_seconds` | 否 | `300` | 长任务继续读取的最长时间 |
| `fail_on_empty` | 否 | `false` | 没有数据时让步骤失败 |

## 输出

`row_count`（写入行数）、`output_path`（文件路径）、`job_id`、`status`、`done`（等待超时时为 `false`）。步骤会在 Job Summary 写入一张小表，API 密钥在日志中自动隐藏。

## 示例

见 [`examples/`](examples)。每个示例都从仓库变量读取数据源和参数，在 **Settings → Secrets and variables → Actions** 里设一次即可。

- `daily-snapshot-diff.yml`：每天给一个数据源拍快照并和昨天对比，新增、消失和字段变化的行写进 Job Summary，并提交一份变化报告。**引用 `@v1.1.0`**。
- `price-snapshot.yml`：每日商品价格快照，以 CSV 提交，Git 历史即价格历史。
- `supplier-changes.yml`：每周 B2B 供应商名单，有新增或消失时自动开 Issue。
- `daily-listings-report.yml`：每日职位与房源日报，上传为 Artifact 并写入 Job Summary。

### 版本

`@v1` 仍指向 v1.0.0。v1.1.x 只改了文档、示例，以及日志、报错和 Job Summary 里的产品名，`@v1` 和 `@v1.1.2` 采集的数据完全一样。想直接照抄新示例 `daily-snapshot-diff.yml`，请引用 `kaneliu120/opendata-best-action@v1.1.0` 或更新的版本。

## 计费

按用量计费：每个交付的行从预付的 OpenData 余额扣费（默认每行 0.005 美元，各数据源价格见目录）。0 行结果、输入错误、数据源出错和超时都不收费。任务中途停止时，只按已交付的行收费。同一份余额也用于在店铺购买数据文件，充值在[余额页](https://shop.opendata.best/pages/account/balance)。Action 本身免费开源（MIT）。

## 数据政策

OpenData Shop 只提供网站上公开可访问的数据，在适用法律、robots.txt 指令和网站服务条款允许的范围内获取，不绕过访问控制、验证码或认证系统。详见 [Data Collection Compliance](https://kaneliu120.github.io/opendata-best-docs/compliance/)。
