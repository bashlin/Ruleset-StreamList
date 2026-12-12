# 规则下载地址

本文档列出 `rule-set` 分支中面向 **sing-box**、**Mihomo（Clash）**、**Surge** 与 **Quantumult X** 四款代理客户端的全部规则集下载地址，返回主说明请见 [README.md](README.md)。

## 使用说明

- **默认下载前缀（GitHub Raw）**：`https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set`
- **CDN 镜像（jsDelivr，可选）**：将 URL 前缀替换为 `https://cdn.jsdelivr.net/gh/bashlin/Ruleset-StreamList@rule-set`
- **Fork 仓库用户**：将 URL 中的 `bashlin/Ruleset-StreamList` 替换为你的 `<user>/<repo>`。
- **两套规则目录说明**：
  - **`rule-set-spe`（定制规则集，推荐日常使用）**：依据 [config.json](config.json) 的 `spe.rules` 从指定分组筛选子项（如排除 `BiliBili`、`HBO / Max`，或按地区精确提取）。
  - **`rule-set-full`（全量分组规则集）**：按上游 `stream.list.json` 的每个顶级分组全量生成。文件名随上游分组名自动同步（例如 `global-plaform` 保留上游原拼写）；实时产物与 SHA-256 校验和以对应目录的 `report.json` 为准。
- **二进制文件说明**：`.srs`（sing-box）与 `.mrs`（Mihomo）由 CI 自动编译发布到 `rule-set` 分支；首次启用多客户端 CI 后即自动生成。

## 目录

- [sing-box](#sing-box)
- [Mihomo](#mihomo)
- [Surge](#surge)
- [Quantumult X](#quantumult-x)
- [向后兼容格式与转换报告](#向后兼容格式与转换报告)

---

## sing-box

提供两种格式：

- **SRS 二进制（推荐）**：`format: "binary"`，体积小、加载快。
- **JSON 源码**：`format: "source"`，默认 `version: 3` Headless Rule JSON，便于人工审阅。

### 定制规则集（`rule-set-spe`）

#### SRS 二进制（推荐）

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/hongkong.srs |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/taiwan.srs |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/japan.srs |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/singapore.srs |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/malaysia.srs |

#### JSON 源码

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/hongkong.json |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/taiwan.json |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/japan.json |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/singapore.json |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/sing-box/malaysia.json |

### 全量分组规则集（`rule-set-full`）

#### SRS 二进制（推荐）

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/ai-platform.srs |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/canada-media.srs |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/china-media.srs |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/europe-media.srs |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/global-plaform.srs |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/hong-kong-media.srs |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/indian-media.srs |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/japan-media.srs |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/korean-media.srs |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/misc-media.srs |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/north-america-media.srs |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/oceania-media.srs |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/others.srs |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/south-america-media.srs |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/southeastasia-media.srs |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/taiwan-media.srs |

#### JSON 源码

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/ai-platform.json |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/canada-media.json |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/china-media.json |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/europe-media.json |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/global-plaform.json |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/hong-kong-media.json |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/indian-media.json |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/japan-media.json |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/korean-media.json |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/misc-media.json |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/north-america-media.json |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/oceania-media.json |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/others.json |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/south-america-media.json |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/southeastasia-media.json |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/sing-box/taiwan-media.json |

---

## Mihomo

适用于 **Mihomo（Clash Meta）** 及兼容 Clash `rule-providers` 的客户端：

- **Domain MRS（推荐）**：`behavior: domain` + `format: mrs`，二进制格式，内存占用低、匹配速度快。
- **Domain YAML**：`behavior: domain` + `format: yaml`（使用 `+.domain` 同时匹配根域名与子域名）。
- **Classical YAML**：`behavior: classical` + `format: yaml`（如 `DOMAIN-SUFFIX,example.com`）。
- **IPCIDR 说明**：`mihomo/ipcidr/<name>.mrs` / `.yaml` 仅在源规则包含 IP CIDR（或开启 `emitEmptyIpcidr: true`）时生成；当前 `stream.list.json` 全为域名规则，因此不单独产出 IPCIDR 文件。

### 定制规则集（`rule-set-spe`）

#### Domain MRS（推荐）

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/hongkong.mrs |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/taiwan.mrs |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/japan.mrs |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/singapore.mrs |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/malaysia.mrs |

#### Domain YAML

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/hongkong.yaml |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/taiwan.yaml |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/japan.yaml |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/singapore.yaml |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/domain/malaysia.yaml |

#### Classical YAML

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/classical/hongkong.yaml |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/classical/taiwan.yaml |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/classical/japan.yaml |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/classical/singapore.yaml |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/mihomo/classical/malaysia.yaml |

### 全量分组规则集（`rule-set-full`）

#### Domain MRS（推荐）

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/ai-platform.mrs |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/canada-media.mrs |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/china-media.mrs |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/europe-media.mrs |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/global-plaform.mrs |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/hong-kong-media.mrs |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/indian-media.mrs |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/japan-media.mrs |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/korean-media.mrs |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/misc-media.mrs |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/north-america-media.mrs |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/oceania-media.mrs |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/others.mrs |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/south-america-media.mrs |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/southeastasia-media.mrs |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/taiwan-media.mrs |

#### Domain YAML

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/ai-platform.yaml |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/canada-media.yaml |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/china-media.yaml |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/europe-media.yaml |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/global-plaform.yaml |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/hong-kong-media.yaml |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/indian-media.yaml |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/japan-media.yaml |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/korean-media.yaml |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/misc-media.yaml |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/north-america-media.yaml |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/oceania-media.yaml |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/others.yaml |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/south-america-media.yaml |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/southeastasia-media.yaml |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/domain/taiwan-media.yaml |

#### Classical YAML

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/ai-platform.yaml |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/canada-media.yaml |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/china-media.yaml |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/europe-media.yaml |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/global-plaform.yaml |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/hong-kong-media.yaml |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/indian-media.yaml |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/japan-media.yaml |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/korean-media.yaml |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/misc-media.yaml |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/north-america-media.yaml |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/oceania-media.yaml |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/others.yaml |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/south-america-media.yaml |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/southeastasia-media.yaml |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/mihomo/classical/taiwan-media.yaml |

---

## Surge

提供两种格式：

- **RULE-SET（`.list`）**：通用纯文本规则集（不含策略名，在主配置通过 `RULE-SET,<URL>,<Policy>` 绑定策略）。
- **DOMAIN-SET（`.txt`）**：扁平域名集合（`.domain` 前导点匹配根域名及子域名），匹配性能更高；在主配置通过 `DOMAIN-SET,<URL>,<Policy>` 引入。

### 定制规则集（`rule-set-spe`）

#### RULE-SET（`.list`）

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/rule-set/hongkong.list |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/rule-set/taiwan.list |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/rule-set/japan.list |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/rule-set/singapore.list |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/rule-set/malaysia.list |

#### DOMAIN-SET（`.txt`）

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/domain-set/hongkong.txt |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/domain-set/taiwan.txt |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/domain-set/japan.txt |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/domain-set/singapore.txt |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/surge/domain-set/malaysia.txt |

### 全量分组规则集（`rule-set-full`）

#### RULE-SET（`.list`）

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/ai-platform.list |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/canada-media.list |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/china-media.list |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/europe-media.list |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/global-plaform.list |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/hong-kong-media.list |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/indian-media.list |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/japan-media.list |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/korean-media.list |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/misc-media.list |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/north-america-media.list |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/oceania-media.list |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/others.list |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/south-america-media.list |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/southeastasia-media.list |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/rule-set/taiwan-media.list |

#### DOMAIN-SET（`.txt`）

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/ai-platform.txt |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/canada-media.txt |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/china-media.txt |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/europe-media.txt |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/global-plaform.txt |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/hong-kong-media.txt |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/indian-media.txt |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/japan-media.txt |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/korean-media.txt |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/misc-media.txt |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/north-america-media.txt |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/oceania-media.txt |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/others.txt |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/south-america-media.txt |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/southeastasia-media.txt |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/surge/domain-set/taiwan-media.txt |

---

## Quantumult X

采用 `[filter_remote]` 纯文本过滤规则格式（默认策略列为 `proxy`，订阅时建议指定 `force-policy=<目标策略>` 覆盖）。

### 定制规则集（`rule-set-spe`）

| 规则名 | 说明 | 下载地址 |
| --- | --- | --- |
| `hongkong` | Hong Kong Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/quantumult-x/hongkong.list |
| `taiwan` | Taiwan Media（排除 BiliBili、HBO / Max） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/quantumult-x/taiwan.list |
| `japan` | Japan Media（全部子项） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/quantumult-x/japan.list |
| `singapore` | SouthEastAsia media（仅 SG:meWATCH、SG:StarHub） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/quantumult-x/singapore.list |
| `malaysia` | SouthEastAsia media（仅 MY:sooka） | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/quantumult-x/malaysia.list |

### 全量分组规则集（`rule-set-full`）

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/ai-platform.list |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/canada-media.list |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/china-media.list |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/europe-media.list |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/global-plaform.list |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/hong-kong-media.list |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/indian-media.list |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/japan-media.list |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/korean-media.list |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/misc-media.list |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/north-america-media.list |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/oceania-media.list |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/others.list |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/south-america-media.list |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/southeastasia-media.list |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/quantumult-x/taiwan-media.list |

---

## 向后兼容格式与转换报告

### 转换报告与校验和（`report.json`）

包含源文件指纹（`url` / `etag` / `lastModified` / `sha256`）、最新生成的全部文件路径与 SHA-256，以及不兼容规则跳过记录：

| 目录 | 下载地址 |
| --- | --- |
| `rule-set-spe` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/report.json |
| `rule-set-full` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/report.json |

### 向后兼容根目录 JSON（`legacyRootJson: true`）

保留旧版 sing-box `version: 2`（仅 `domain_suffix`）格式，便于已订阅旧路径的配置平滑过渡；新配置建议改用上方的 `sing-box/*.srs` 或 `sing-box/*.json`。

#### 定制规则集（`rule-set-spe`）

| 规则名 | 下载地址 |
| --- | --- |
| `hongkong` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/hongkong.json |
| `taiwan` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/taiwan.json |
| `japan` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/japan.json |
| `singapore` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/singapore.json |
| `malaysia` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-spe/malaysia.json |

#### 全量分组规则集（`rule-set-full`）

| 分组名 | 下载地址 |
| --- | --- |
| `ai-platform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/ai-platform.json |
| `canada-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/canada-media.json |
| `china-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/china-media.json |
| `europe-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/europe-media.json |
| `global-plaform` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/global-plaform.json |
| `hong-kong-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/hong-kong-media.json |
| `indian-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/indian-media.json |
| `japan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/japan-media.json |
| `korean-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/korean-media.json |
| `misc-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/misc-media.json |
| `north-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/north-america-media.json |
| `oceania-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/oceania-media.json |
| `others` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/others.json |
| `south-america-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/south-america-media.json |
| `southeastasia-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/southeastasia-media.json |
| `taiwan-media` | https://raw.githubusercontent.com/bashlin/Ruleset-StreamList/rule-set/rule-set-full/taiwan-media.json |
