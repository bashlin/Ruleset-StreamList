# Ruleset-StreamList

把 [1-stream/1stream-public-utils](https://github.com/1-stream/1stream-public-utils) 的
`stream.list.json` 或客户端无关的 Canonical Rules（规范化规则源）转换成
**Quantumult X**、**Surge**、**sing-box** 与 **Mihomo（Clash）** 四款代理客户端的分流规则集，并自动发布到 `rule-set` 分支。

> **规则下载地址**：完整的多客户端规则订阅 / 下载地址清单请直接查看 **[rule-urls.md](rule-urls.md)**（涵盖 `rule-set-spe` 定制规则集与 `rule-set-full` 全量分组规则集）。

## 规则下载地址

所有产物均发布至本仓库的 `rule-set` 分支，可直接通过 GitHub Raw（或 jsDelivr CDN）订阅。按客户端分类的完整下载地址请查看 **[规则下载地址清单（rule-urls.md）](rule-urls.md)**：

| 客户端 | 推荐格式 | 快速入口 |
| --- | --- | --- |
| **sing-box** | 二进制 `.srs` / 源码 `.json` | [sing-box 规则下载地址](rule-urls.md#sing-box) |
| **Mihomo（Clash）** | Domain `.mrs` / Domain `.yaml` / Classical `.yaml` | [Mihomo 规则下载地址](rule-urls.md#mihomo) |
| **Surge** | RULE-SET `.list` / DOMAIN-SET `.txt` | [Surge 规则下载地址](rule-urls.md#surge) |
| **Quantumult X** | Filter `.list` | [Quantumult X 规则下载地址](rule-urls.md#quantumult-x) |
| **兼容与报告** | 旧版根目录 `.json` / `report.json` | [向后兼容格式与转换报告](rule-urls.md#向后兼容格式与转换报告) |

- **GitHub Raw 前缀**：`https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set`
- **jsDelivr CDN 镜像**：`https://cdn.jsdelivr.net/gh/bashlin/Ruleset-StreamList@rule-set`
- Fork 用户将 URL 中的 `bashlin/Ruleset-StreamList` 替换为自己的 `<user>/<repo>` 即可。

## 产物目录结构

`rule-set-full/`（按上游顶级分组全量生成）与 `rule-set-spe/`（按 `config.json` 的 `spe.rules` 定制提取）均采用统一的客户端子目录结构：

| 路径（以 `rule-set-spe/` 为例） | 客户端 / 格式 | 说明 |
| --- | --- | --- |
| `rule-set-spe/sing-box/<name>.json` | sing-box Source JSON | Headless Rule JSON（默认 `version: 3`） |
| `rule-set-spe/sing-box/<name>.srs` | sing-box Binary SRS | 当检测到 `sing-box` CLI 或 CI 运行时自动编译（空规则集不编译） |
| `rule-set-spe/mihomo/classical/<name>.yaml` | Mihomo Classical | `payload:` YAML（如 `DOMAIN-SUFFIX,example.com`） |
| `rule-set-spe/mihomo/domain/<name>.yaml` | Mihomo Domain | `payload:` YAML（使用 `+.domain` 同时匹配根域名与子域名） |
| `rule-set-spe/mihomo/domain/<name>.mrs` | Mihomo Domain MRS | 当检测到 `mihomo` CLI 或 CI 运行时自动编译 |
| `rule-set-spe/mihomo/ipcidr/<name>.yaml` / `.mrs` | Mihomo IPCIDR | 仅在规则集中包含 IP CIDR（或开启 `emitEmptyIpcidr`）时输出 |
| `rule-set-spe/surge/rule-set/<name>.list` | Surge RULE-SET | 纯文本规则行（不含策略名，策略在主配置绑定） |
| `rule-set-spe/surge/domain-set/<name>.txt` | Surge DOMAIN-SET | 扁平域名集合（`.domain` 前导点匹配根域名及子域名） |
| `rule-set-spe/quantumult-x/<name>.list` | Quantumult X Filter | 纯文本过滤规则（如 `HOST-SUFFIX,example.com,proxy`、`IP6-CIDR`） |
| `rule-set-spe/<name>.json` | 向后兼容格式 | `legacyRootJson: true` 时保留原 `version: 2` `domain_suffix` JSON |
| `rule-set-spe/report.json` | 转换报告与校验和 | 记录源文件指纹（`url` / `etag` / `lastModified` / `sha256`）、编译器状态、四端产物路径与 SHA-256、跳过的不兼容规则类型与原因 |

## 各客户端订阅示例

以下示例均以定制规则集 `hongkong` 为例，更多地区与全量分组地址请见 [rule-urls.md](rule-urls.md)。

### sing-box（推荐使用 `.srs` 二进制，或 `.json` 源格式）

```json
{
  "route": {
    "rule_set": [
      {
        "tag": "stream-hk",
        "type": "remote",
        "format": "binary",
        "url": "https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/hongkong.srs",
        "download_detour": "DIRECT"
      }
    ],
    "rules": [
      {
        "rule_set": "stream-hk",
        "outbound": "HK"
      }
    ]
  }
}
```

### Mihomo / Clash（推荐 `domain` + `mrs`，也支持 `yaml` / `classical`）

```yaml
rule-providers:
  stream-hk:
    type: http
    behavior: domain
    format: mrs
    url: "https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/hongkong.mrs"
    path: ./ruleset/hongkong.mrs
    interval: 86400

rules:
  - RULE-SET,stream-hk,HK
```

### Surge（RULE-SET 或 DOMAIN-SET）

```ini
[Rule]
RULE-SET,https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/rule-set/hongkong.list,HK
# 或使用高性能扁平域名集合（注意 DOMAIN-SET 不支持单标签顶级域如 .com）
DOMAIN-SET,https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/domain-set/hongkong.txt,HK
```

### Quantumult X

```ini
[filter_remote]
https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/quantumult-x/hongkong.list, tag=HongKong, force-policy=HK, enabled=true
```

## 配置 `config.json`

| 字段 | 说明 |
| --- | --- |
| `source` | 源文件地址。可写成 URL 字符串，或 `{ "url", "file" }` 对象；`file` 是本地缓存文件名（默认 `stream.list.json`） |
| `targets` | 目标客户端开关与参数（支持对象或客户端名数组，支持 `singbox`/`clash`/`qx` 别名）：`sing-box.version`（`2`/`3`）、`mihomo.behaviors`（`classical`/`domain`/`ipcidr`）、`mihomo.emitEmptyIpcidr`、`surge.formats`（`rule-set`/`domain-set`）、`quantumult-x.policy` |
| `binary` | 二进制编译模式：`auto`（默认，存在 CLI 时编译 `.srs`/`.mrs`，缺失则跳过）、`always`（缺失报错）、`never`（不编译）；也接受布尔值 |
| `legacyRootJson` | 是否在输出目录根部保留兼容的 `<name>.json`（默认 `true`） |
| `full.outputDir` | `rule-set-full` 的输出目录，默认 `rule-set-full` |
| `spe.outputDir` | `rule-set-spe` 的输出目录，默认 `rule-set-spe` |
| `spe.rules[].filename` | 保存文件名称（别名 `file` / `name`），自动补 `.json`（多端产物取基础名）；不能包含路径分隔符 |
| `spe.rules[].group` | 对应分组名，即源文件中的顶级分组（如 `Hong Kong Media`） |
| `spe.rules[].include` | 包含子项名（别名 `includes`）；留空表示全部子项 |
| `spe.rules[].exclude` | 过滤子项名（别名 `excludes` / `filter` / `filters`）；从包含结果里剔除 |
| `spe.rules[].policy` | 可选，覆盖 Quantumult X 该条规则集的默认策略名（空字符串 `""` 则省略策略列） |

当前仓库默认配置的 `spe.rules` 包含 5 份定制流媒体规则集：

| 输出名 | 源分组 | 筛选条件 |
| --- | --- | --- |
| `hongkong` | `Hong Kong Media` | 排除 `BiliBili`、`HBO / Max` |
| `taiwan` | `Taiwan Media` | 排除 `BiliBili`、`HBO / Max` |
| `japan` | `Japan Media` | 全部子项 |
| `singapore` | `SouthEastAsia media` | 仅包含 `SG:meWATCH`、`SG:StarHub` |
| `malaysia` | `SouthEastAsia media` | 仅包含 `MY:sooka` |

## 本地运行与 Canonical Rules 转换

要求 Node.js 18+（CI 使用 Node.js 22），无第三方 npm 依赖。

```bash
# 运行测试套件
node --test

# 预检远程源文件是否存在及是否有更新
node check-source.js

# 从 stream.list.json 生成全量与定制四端规则集
node rule-set-full.js
node rule-set-spe.js

# 转换自定义 Canonical Rules JSON（支持 domain / domain_suffix / domain_keyword /
# domain_wildcard / domain_regex / ip_cidr / ip_cidr6 / source_ip_cidr / source_ip_cidr6 /
# geoip / ip_asn / port / source_port / process_name / process_path / process_path_regex /
# package_name / user_agent / url_regex）
node rule-set-convert.js -i canonical.json -o rule-set-converted
```

常用命令行参数（适用于 `rule-set-full.js` / `rule-set-spe.js`）：

```
-c, --config <path>      配置文件路径（默认 config.json）
-s, --source <url|path>  覆盖源文件（http(s) 地址或本地 JSON 路径）
-f, --force              忽略“源文件未更新”检测，强制重新生成（仍检查源文件是否存在）
    --refresh            --force 的兼容别名
    --source-meta <path> 复用 check-source.js 预检保存的源文件元数据 JSON
-t, --targets <list>     覆盖输出客户端（sing-box,mihomo,surge,quantumult-x）
    --binary <mode>      二进制编译模式：auto（默认）| always | never
    --no-legacy-root     不生成根目录兼容 .json 文件
-h, --help               显示帮助
```

运行说明：
- **远程源文件预检与增量跳过**：默认运行 `node rule-set-full.js` / `node rule-set-spe.js` 时，会先请求远程 `source.url`（携带上次生成写入 `report.json` 的 `ETag` / `Last-Modified` 并校验响应体 `SHA-256`）：
  - 若远程返回 `404` / `410`（源文件不存在），则跳过更新转换并保持已有产物不变。
  - 若远程返回 `304 Not Modified` 或响应体 `SHA-256` 与上次生成一致（且产物文件完整），则跳过更新转换；需要强制重建时可加 `-f` / `--force`。
- **独立预检 CLI**：`node check-source.js` 可单独执行预检，支持 `--prev-full`、`--prev-spe`、`--meta-out`、`--github-output` 与 `-f` / `--force` 供 CI 跨分支对比与复用缓存。
- **自定义二进制编译器路径**：本地默认自动探测 `PATH` 中的 `sing-box` 与 `mihomo` CLI，也可通过环境变量 `SING_BOX_BIN` / `MIHOMO_BIN` 指定可执行文件路径。
- **Canonical Rules 语义回归校验**：`rule-set-convert.js` 额外支持 `-i, --input <path>` 与 `-o, --output <dir>`。如果 Canonical Rules JSON 中包含 `tests: { "match": [...], "unmatch": [...] }`，会在生成后自动对四端实际产物执行正反向语义回归校验。

## CI 流程

[`.github/workflows/generate-rules.yml`](.github/workflows/generate-rules.yml) 在以下时机自动运行（串行并发组 `generate-rules`）：

- push 到 `main`
- 每天 `12:00 UTC` 定时运行
- 手动 `workflow_dispatch`（可选 `force` 布尔参数，忽略未更新判断强制重建，仍检查源文件是否存在）

执行步骤：

1. 检出 `main` 并配置 Node.js 22，运行 `node --test`。
2. 从 `rule-set` 分支拉取上次生成的 `rule-set-full/report.json` 与 `rule-set-spe/report.json`，运行 `node check-source.js` 检测远程源文件是否存在及是否更新。
3. 若源文件不存在或未更新，则跳过后续安装、转换与推送步骤。
4. 若需要更新，则从 GitHub Releases 自动下载安装最新 `sing-box` 与 `mihomo`（Linux amd64）CLI。
5. 复用预检元数据执行 `node rule-set-full.js --binary always` 与 `node rule-set-spe.js --binary always`。
6. 切到 `rule-set` 分支（不存在时自动创建孤立分支），覆盖写入 `rule-set-full/` 与 `rule-set-spe/`（含文本、JSON/YAML、`.srs`/`.mrs` 二进制与 `report.json`），有变化时提交并推送。

## 项目结构

```
.
├── .github/workflows/generate-rules.yml   # GitHub Actions 自动检测、编译与发布工作流
├── config.json                            # 源文件、目标客户端、二进制模式与 spe 定制规则配置
├── check-source.js                        # 远程源文件存在性与变更预检 CLI
├── rule-set-full.js                       # 按顶级分组生成全量四端规则集 CLI
├── rule-set-spe.js                        # 按 spe.rules 生成定制四端规则集 CLI
├── rule-set-convert.js                    # 通用 Canonical Rules JSON 转换与校验 CLI
├── lib/
│   ├── ruleset.js                         # 配置解析、增量检测、写出流水线与旧文件清理
│   ├── canonical.js                       # Canonical Rules 规范化模型与校验器
│   ├── converters.js                      # sing-box / Mihomo / Surge / Quantumult X 转换器
│   ├── compiler.js                        # sing-box (.srs) 与 mihomo (.mrs) 编译封装
│   └── matcher.js                         # 四端规则集语义匹配与回归测试引擎
├── test/ruleset.test.js                   # 单元测试与端到端测试套件
└── rule-urls.md                           # 各客户端全部规则下载地址清单
```
