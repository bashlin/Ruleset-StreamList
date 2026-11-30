'use strict';

/**
 * Ruleset-StreamList 公共逻辑。
 *
 * 负责：读取/校验 config.json、获取源文件 stream.list.json（优先本地缓存，可自动下载）、
 * 分组定位、子项 include/exclude 筛选、域名规范化去重排序、规则集文件写出与清理。
 */

const fs = require('fs');
const path = require('path');

const RULE_SET_VERSION = 2;
const DEFAULT_CONFIG_FILE = 'config.json';
const DEFAULT_FULL_DIR = 'rule-set-full';
const DEFAULT_SPE_DIR = 'rule-set-spe';
const DEFAULT_SOURCE_FILE = 'stream.list.json';
const FETCH_RETRIES = 3;
const FETCH_TIMEOUT_MS = 30000;
const RETRY_DELAY_MS = 800;

class ConfigError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ConfigError';
    }
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJsonFile(file, label) {
    const absolute = path.resolve(file);
    if (!fs.existsSync(absolute)) {
        throw new ConfigError(label + ' 不存在: ' + absolute);
    }

    const text = fs.readFileSync(absolute, 'utf8').replace(/^\uFEFF/, '');
    try {
        return JSON.parse(text);
    } catch (error) {
        throw new ConfigError(label + ' 不是合法 JSON: ' + absolute + ' (' + error.message + ')');
    }
}

/* ------------------------------------------------------------------ */
/* config.json 解析与校验                                              */
/* ------------------------------------------------------------------ */

function deriveSourceFileName(url) {
    try {
        const base = path.posix.basename(new URL(url).pathname);
        return base || DEFAULT_SOURCE_FILE;
    } catch (error) {
        return DEFAULT_SOURCE_FILE;
    }
}

function normalizeSource(value) {
    if (value === undefined || value === null) {
        throw new ConfigError('缺少 source（源文件地址），示例: "source": "https://example.com/stream.list.json"');
    }

    let url;
    let file;
    if (typeof value === 'string') {
        url = value;
    } else if (isPlainObject(value)) {
        url = value.url;
        file = value.file;
    } else {
        throw new ConfigError('source 必须是 URL 字符串，或包含 url/file 的对象');
    }

    if (typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
        throw new ConfigError('source.url 必须是 http(s) 地址');
    }
    url = url.trim();

    if (file === undefined || file === null) {
        file = deriveSourceFileName(url);
    }
    if (typeof file !== 'string' || file.trim() === '') {
        throw new ConfigError('source.file 必须是非空文件名');
    }
    file = file.trim();
    if (/[\\/]/.test(file)) {
        throw new ConfigError('source.file 只能是文件名，不能包含路径: ' + file);
    }
    if (file === DEFAULT_CONFIG_FILE) {
        throw new ConfigError('source.file 不能与配置文件同名: ' + file);
    }

    return { url: url, file: file };
}

function normalizeOutputDir(value, fallback, label) {
    let dir = fallback;
    if (typeof value === 'string') {
        dir = value;
    } else if (isPlainObject(value)) {
        if (value.outputDir !== undefined) {
            dir = value.outputDir;
        }
    } else if (value !== undefined && value !== null) {
        throw new ConfigError(label + ' 必须是字符串或包含 outputDir 的对象');
    }

    if (typeof dir !== 'string' || dir.trim() === '') {
        throw new ConfigError(label + ' 不能为空');
    }

    dir = dir.trim().replace(/\\/g, '/').replace(/\/+$/, '');
    if (!dir || /^[a-zA-Z]:/.test(dir) || path.isAbsolute(dir)) {
        throw new ConfigError(label + ' 必须是相对路径: ' + dir);
    }
    if (dir.split('/').includes('..')) {
        throw new ConfigError(label + ' 不能包含 "..": ' + dir);
    }

    return dir;
}

function normalizeNameList(value, label) {
    if (value === undefined || value === null) {
        return [];
    }

    const list = Array.isArray(value) ? value : [value];
    const result = [];
    const seen = new Set();

    for (const item of list) {
        if (typeof item !== 'string' || item.trim() === '') {
            throw new ConfigError(label + ' 中包含非法项（必须是非空字符串）');
        }
        const name = item.trim();
        const key = name.toLowerCase();
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        result.push(name);
    }

    return result;
}

function normalizeOutputFileName(value, label) {
    if (typeof value !== 'string' || value.trim() === '') {
        throw new ConfigError(label + ' 必须是非空字符串');
    }

    let name = value.trim();
    if (/[\\/]/.test(name)) {
        throw new ConfigError(label + ' 不能包含路径分隔符: ' + name);
    }
    if (name === '.' || name === '..') {
        throw new ConfigError(label + ' 不是合法文件名: ' + name);
    }

    name = name.replace(/[<>:"|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '');
    if (!name) {
        throw new ConfigError(label + ' 不是合法文件名: ' + value);
    }
    if (!/\.json$/i.test(name)) {
        name += '.json';
    }
    if (/^\.json$/i.test(name)) {
        throw new ConfigError(label + ' 不是合法文件名: ' + value);
    }

    return name;
}

function normalizeSpeRules(spe) {
    if (!isPlainObject(spe)) {
        throw new ConfigError('缺少 spe 配置段（用于生成 rule-set-spe）');
    }
    if (!Array.isArray(spe.rules)) {
        throw new ConfigError('spe.rules 必须是数组');
    }

    const usedNames = new Map();
    return spe.rules.map((rule, index) => {
        const where = 'spe.rules[' + index + ']';
        if (!isPlainObject(rule)) {
            throw new ConfigError(where + ' 必须是对象');
        }

        const filename = normalizeOutputFileName(rule.filename ?? rule.file ?? rule.name, where + '.filename');
        const group = rule.group;
        if (typeof group !== 'string' || group.trim() === '') {
            throw new ConfigError(where + '.group 必须是非空字符串（源文件中的分组名）');
        }

        const include = normalizeNameList(rule.include ?? rule.includes, where + '.include');
        const exclude = normalizeNameList(rule.exclude ?? rule.excludes ?? rule.filter ?? rule.filters, where + '.exclude');

        const key = filename.toLowerCase();
        if (usedNames.has(key)) {
            throw new ConfigError(where + '.filename 与 ' + usedNames.get(key) + ' 重复: ' + filename);
        }
        usedNames.set(key, where);

        return {
            filename: filename,
            group: group.trim(),
            include: include,
            exclude: exclude,
            index: index,
        };
    });
}

function loadConfig(configFile) {
    const file = configFile || DEFAULT_CONFIG_FILE;
    const raw = readJsonFile(file, '配置文件');
    if (!isPlainObject(raw)) {
        throw new ConfigError('配置文件内容必须是 JSON 对象: ' + path.resolve(file));
    }

    const fullDir = normalizeOutputDir(raw.full, DEFAULT_FULL_DIR, 'full.outputDir');
    const speDir = normalizeOutputDir(raw.spe, DEFAULT_SPE_DIR, 'spe.outputDir');
    if (fullDir === speDir) {
        throw new ConfigError('full.outputDir 与 spe.outputDir 不能相同: ' + fullDir);
    }

    return {
        path: path.resolve(file),
        source: normalizeSource(raw.source),
        full: {
            outputDir: fullDir,
        },
        spe: {
            outputDir: speDir,
            rules: normalizeSpeRules(raw.spe),
        },
    };
}

/* ------------------------------------------------------------------ */
/* 命令行参数                                                          */
/* ------------------------------------------------------------------ */

function parseArgs(argv, meta) {
    const options = {
        configPath: DEFAULT_CONFIG_FILE,
        source: null,
        refresh: false,
    };

    const args = argv.slice(2);
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--config' || arg === '-c') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要一个路径参数');
            }
            options.configPath = value;
        } else if (arg === '--source' || arg === '-s') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要一个地址或文件路径');
            }
            options.source = value;
        } else if (arg === '--refresh') {
            options.refresh = true;
        } else if (arg === '--help' || arg === '-h') {
            printHelp(meta);
            process.exit(0);
        } else if (!arg.startsWith('-') && options.configPath === DEFAULT_CONFIG_FILE) {
            options.configPath = arg;
        } else {
            throw new ConfigError('未知参数: ' + arg);
        }
    }

    return options;
}

function printHelp(meta) {
    const name = (meta && meta.name) || 'node script.js';
    const description = (meta && meta.description) || '';
    console.log(
        [
            '用法: ' + name + ' [选项]',
            description ? '' : null,
            description || null,
            '',
            '选项:',
            '  -c, --config <path>      配置文件路径（默认 config.json）',
            '  -s, --source <url|path>  覆盖源文件（http(s) 地址或本地 JSON 路径）',
            '      --refresh            忽略本地缓存，重新下载源文件',
            '  -h, --help               显示本帮助',
            '',
            '生成结果目录取自 config.json，源文件默认缓存到本地（已在 .gitignore 中忽略）。',
        ]
            .filter((line) => line !== null)
            .join('\n')
    );
}

/* ------------------------------------------------------------------ */
/* 源文件获取                                                          */
/* ------------------------------------------------------------------ */

async function fetchText(url) {
    let lastError = null;
    for (let attempt = 1; attempt <= FETCH_RETRIES; attempt++) {
        try {
            const response = await fetch(url, {
                headers: {
                    'user-agent': 'Ruleset-StreamList/1.0',
                },
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            });
            if (!response.ok) {
                throw new Error('HTTP ' + response.status + ' ' + response.statusText);
            }
            return await response.text();
        } catch (error) {
            lastError = error;
            if (attempt < FETCH_RETRIES) {
                const delay = RETRY_DELAY_MS * attempt;
                console.warn('下载失败（第 ' + attempt + '/' + FETCH_RETRIES + ' 次）: ' + error.message + '，' + delay + 'ms 后重试');
                await sleep(delay);
            }
        }
    }
    throw new Error('无法下载 ' + url + ': ' + (lastError ? lastError.message : '未知错误'));
}

function parseStreamList(text, origin) {
    let data;
    try {
        data = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    } catch (error) {
        throw new ConfigError('源文件不是合法 JSON: ' + origin + ' (' + error.message + ')');
    }

    if (!isPlainObject(data)) {
        throw new ConfigError('源文件结构异常（顶层应为对象）: ' + origin);
    }
    if (Object.keys(data).length === 0) {
        throw new ConfigError('源文件为空: ' + origin);
    }

    return data;
}

function cacheSourceFile(file, text) {
    try {
        fs.writeFileSync(file, text, 'utf8');
    } catch (error) {
        console.warn('无法写入源文件缓存 ' + file + '（' + (error.code || error.message) + '），本次继续生成');
    }
}

async function loadStreamList(config, options) {
    const sourceOptions = options || {};
    const cacheFile = path.resolve(config.source.file);

    if (sourceOptions.source) {
        if (/^https?:\/\//i.test(sourceOptions.source)) {
            console.log('源文件: ' + sourceOptions.source + '（--source 指定）');
            const text = await fetchText(sourceOptions.source);
            const parsed = parseStreamList(text, sourceOptions.source);
            cacheSourceFile(cacheFile, text);
            return parsed;
        }

        const file = path.resolve(sourceOptions.source);
        if (!fs.existsSync(file)) {
            throw new ConfigError('--source 指定的文件不存在: ' + file);
        }
        console.log('源文件: ' + file + '（--source 指定）');
        return parseStreamList(fs.readFileSync(file, 'utf8'), file);
    }

    if (!sourceOptions.refresh && fs.existsSync(cacheFile)) {
        console.log('源文件: ' + cacheFile + '（本地缓存；加 --refresh 可重新下载）');
        return parseStreamList(fs.readFileSync(cacheFile, 'utf8'), cacheFile);
    }

    console.log('源文件: ' + config.source.url + '（下载中）');
    const text = await fetchText(config.source.url);
    const parsed = parseStreamList(text, config.source.url);
    cacheSourceFile(cacheFile, text);
    return parsed;
}

/* ------------------------------------------------------------------ */
/* 分组 / 域名处理                                                     */
/* ------------------------------------------------------------------ */

/** 把分组名转换成 rule-set-full 内的文件名（不含扩展名），保持与旧版本一致。 */
function slugifyGroup(name) {
    return String(name)
        .replace(/\?/g, 'misc')
        .toLowerCase()
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-.]+|[-.]+$/g, '');
}

/** 递归收集任意层级里的域名数组。 */
function flattenDomains(value) {
    if (typeof value === 'string') {
        return [value];
    }
    if (Array.isArray(value)) {
        return value.flatMap(flattenDomains);
    }
    if (isPlainObject(value)) {
        return Object.values(value).flatMap(flattenDomains);
    }
    return [];
}

function normalizeDomain(value) {
    if (typeof value !== 'string') {
        return null;
    }

    let domain = value.trim().toLowerCase();
    if (!domain) {
        return null;
    }
    if (domain.includes('://')) {
        try {
            domain = new URL(domain).hostname;
        } catch (error) {
            return null;
        }
    }

    // 去掉通配符与前导/尾随的点，Clash 的 domain_suffix 不接受这些写法
    domain = domain.replace(/^[*.]+/, '').replace(/[.*]+$/, '');
    if (!domain || domain.length > 253) {
        return null;
    }

    for (const label of domain.split('.')) {
        if (!label || label.length > 63) {
            return null;
        }
        if (!/^[a-z0-9\u00a1-\uffff](?:[a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?$/.test(label)) {
            return null;
        }
    }

    return domain;
}

/** 规范化并去重排序，返回 { domains, dropped }。 */
function normalizeDomains(values) {
    const unique = new Set();
    let dropped = 0;

    for (const value of values) {
        const domain = normalizeDomain(value);
        if (domain) {
            unique.add(domain);
        } else {
            dropped++;
        }
    }

    return { domains: Array.from(unique).sort(), dropped: dropped };
}

function buildRuleSet(domains) {
    return {
        version: RULE_SET_VERSION,
        rules: [
            {
                domain_suffix: domains,
            },
        ],
    };
}

function writeRuleSet(outputDir, fileName, domains) {
    const absoluteDir = path.resolve(outputDir);
    fs.mkdirSync(absoluteDir, { recursive: true });

    const name = /\.json$/i.test(fileName) ? fileName : fileName + '.json';
    const file = path.join(absoluteDir, name);
    fs.writeFileSync(file, JSON.stringify(buildRuleSet(domains), null, 2) + '\n', 'utf8');

    return { file: file, count: domains.length };
}

/** 删除输出目录中本次未生成的旧 .json，避免分组改名后残留。 */
function cleanStaleRuleSets(outputDir, keepFileNames) {
    const absoluteDir = path.resolve(outputDir);
    if (!fs.existsSync(absoluteDir)) {
        return [];
    }

    const removed = [];
    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.json$/i.test(entry.name)) {
            continue;
        }
        if (keepFileNames.has(entry.name)) {
            continue;
        }
        fs.unlinkSync(path.join(absoluteDir, entry.name));
        removed.push(entry.name);
    }

    return removed;
}

/** 深度优先查找分组节点（值仍为对象），先精确匹配，忽略大小写作为兜底。 */
function findGroupNode(source, group) {
    const target = group.toLowerCase();
    const queue = [source];
    const visited = new Set();
    let fallback = null;

    while (queue.length > 0) {
        const node = queue.shift();
        if (!isPlainObject(node) || visited.has(node)) {
            continue;
        }
        visited.add(node);

        for (const [key, value] of Object.entries(node)) {
            if (!isPlainObject(value)) {
                continue;
            }
            if (key === group) {
                return { key: key, node: value, exact: true };
            }
            if (!fallback && key.toLowerCase() === target) {
                fallback = { key: key, node: value, exact: false };
            }
            queue.push(value);
        }
    }

    return fallback;
}

function resolveServiceName(name, available, scope) {
    if (available.includes(name)) {
        return name;
    }
    const lower = name.toLowerCase();
    const matched = available.find((key) => key.toLowerCase() === lower);
    if (matched) {
        console.warn(scope + ': 子项 "' + name + '" 大小写不一致，已匹配 "' + matched + '"');
        return matched;
    }
    return null;
}

/**
 * 按 include / exclude 选出参与导出的子项名。
 * 语义：先取 include（为空则取全部子项），再从中剔除 exclude。
 */
function selectServices(node, rule) {
    const scope = '规则 ' + rule.filename;
    const available = Object.keys(node);
    const include = [];
    const excluded = new Set();

    for (const name of rule.include) {
        const matched = resolveServiceName(name, available, scope);
        if (!matched) {
            throw new ConfigError(scope + ': 分组 "' + rule.group + '" 中不存在包含子项 "' + name + '"');
        }
        if (!include.includes(matched)) {
            include.push(matched);
        }
    }

    for (const name of rule.exclude) {
        const matched = resolveServiceName(name, available, scope);
        if (!matched) {
            console.warn(scope + ': 分组 "' + rule.group + '" 中不存在过滤子项 "' + name + '"，已忽略');
            continue;
        }
        excluded.add(matched);
    }

    const base = include.length > 0 ? include : available;
    return base.filter((name) => !excluded.has(name));
}

module.exports = {
    ConfigError: ConfigError,
    DEFAULT_CONFIG_FILE: DEFAULT_CONFIG_FILE,
    DEFAULT_FULL_DIR: DEFAULT_FULL_DIR,
    DEFAULT_SPE_DIR: DEFAULT_SPE_DIR,
    DEFAULT_SOURCE_FILE: DEFAULT_SOURCE_FILE,
    RULE_SET_VERSION: RULE_SET_VERSION,
    isPlainObject: isPlainObject,
    parseArgs: parseArgs,
    loadConfig: loadConfig,
    loadStreamList: loadStreamList,
    slugifyGroup: slugifyGroup,
    flattenDomains: flattenDomains,
    normalizeDomain: normalizeDomain,
    normalizeDomains: normalizeDomains,
    buildRuleSet: buildRuleSet,
    writeRuleSet: writeRuleSet,
    cleanStaleRuleSets: cleanStaleRuleSets,
    findGroupNode: findGroupNode,
    selectServices: selectServices,
};
