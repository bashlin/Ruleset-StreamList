# Ruleset-StreamList

把 [1-stream/1stream-public-utils](https://github.com/1-stream/1stream-public-utils) 的
`stream.list.json` 转换成 Clash/Mihomo 规则集，并自动发布到 `rule-set` 分支。

## 产物

| 路径（`rule-set` 分支） | 内容 |
| --- | --- |
| `rule-set-full/<分组名>.json` | 源文件里每个顶级分组一个文件，包含该分组下全部子项域名 |
| `rule-set-spe/<保存文件名>.json` | 依据 `config.json` 的 `spe.rules`，从指定分组中提取指定子项的域名 |

规则集格式为 `{"version": 2, "rules": [{"domain_suffix": [...]}]}`，域名统一小写、去重并排序。

## 配置 `config.json`

```json
{
  "source": {
    "url": "https://raw.githubusercontent.com/1-stream/1stream-public-utils/main/stream.list.json",
    "file": "stream.list.json"
  },
  "full": { "outputDir": "rule-set-full" },
  "spe": {
    "outputDir": "rule-set-spe",
    "rules": [
      {
        "filename": "hongkong",
        "group": "Hong Kong Media",
        "include": [],
        "exclude": ["BiliBili", "HBO / Max"]
      }
    ]
  }
}
```

| 字段 | 说明 |
| --- | --- |
| `source` | 源文件地址。可写成 URL 字符串，或 `{ "url", "file" }` 对象；`file` 是本地缓存文件名（默认取 URL 的文件名） |
| `full.outputDir` | `rule-set-full` 的输出目录，默认 `rule-set-full` |
| `spe.outputDir` | `rule-set-spe` 的输出目录，默认 `rule-set-spe` |
| `spe.rules[].filename` | 保存文件名称，自动补 `.json`；不能包含路径分隔符 |
| `spe.rules[].group` | 对应分组名，即源文件中的顶级分组（如 `Hong Kong Media`）；精确匹配优先，找不到时忽略大小写兜底 |
| `spe.rules[].include` | 包含子项名（分组内的服务名，如 `SG:meWATCH`）；留空表示全部子项 |
| `spe.rules[].exclude` | 过滤子项名（分组内的服务名）；从包含结果里剔除 |

`include`/`exclude` 的匹配语义：先按 `include` 取子项（为空则取全部分组子项），再剔除 `exclude` 中的子项。
`exclude` 里写了不存在的子项只会告警；`include` 里写错会直接报错，避免生成空规则集。

兼容别名：`file`/`name` 等价于 `filename`，`includes` 等价于 `include`，`filters`/`filter` 等价于 `exclude`。

## 本地运行

```bash
node rule-set-full.js
node rule-set-spe.js
```

可选参数：

```
-c, --config <path>      配置文件路径（默认 config.json）
-s, --source <url|path>  覆盖源文件（http(s) 地址或本地 JSON 路径）
    --refresh            忽略本地缓存，重新下载源文件
-h, --help               显示帮助
```

首次运行会下载源文件并缓存为 `stream.list.json`（已 gitignore）。生成时会清理输出目录中本次未生成的旧 `.json` 文件。

## CI 流程

`.github/workflows/generate-rules.yml` 在以下时机运行：

- push 到 `main`
- 每天 12:00 UTC 定时运行
- 手动 `workflow_dispatch`

流程：读取 `config.json` → 生成 `rule-set-full` / `rule-set-spe` → 切到 `rule-set` 分支（不存在则以孤立分支创建）→ 覆盖两个目录并提交推送。没有变化时不产生提交。
