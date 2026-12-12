'use strict';

/**
 * Ruleset-StreamList 公共逻辑与多客户端输出流水线。
 *
 * 负责：读取/校验 config.json、获取源文件 stream.list.json（优先本地缓存，可自动下载）、
 * 分组定位、子项 include/exclude 筛选、Canonical 规则转换、多端规则集写出、
 * 自动/CI 二进制编译（.srs / .mrs）、report.json 生成与过期产物递归清理。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const canonical = require('./canonical');
const converters = require('./converters');
const compiler = require('./compiler');
const matcher = require('./matcher');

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
    return canonical.isPlainObject(value);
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
        const baseName = filename.replace(/\.json$/i, '');
        const group = rule.group;
        if (typeof group !== 'string' || group.trim() === '') {
            throw new ConfigError(where + '.group 必须是非空字符串（源文件中的分组名）');
        }

        let policy;
        if (rule.policy !== undefined && rule.policy !== null) {
            if (typeof rule.policy !== 'string') {
                throw new ConfigError(where + '.policy 必须是字符串');
            }
            policy = rule.policy.trim();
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
            baseName: baseName,
            group: group.trim(),
            include: include,
            exclude: exclude,
            policy: policy,
            index: index,
        };
    });
}

function defaultTargetsConfig(enabledByDefault) {
    const enabled = enabledByDefault !== false;
    return {
        'sing-box': {
            enabled: enabled,
            version: 3,
        },
        mihomo: {
            enabled: enabled,
            behaviors: ['classical', 'domain', 'ipcidr'],
            emitEmptyIpcidr: false,
        },
        surge: {
            enabled: enabled,
            formats: ['rule-set', 'domain-set'],
        },
        'quantumult-x': {
            enabled: enabled,
            policy: 'proxy',
        },
    };
}

function normalizeStringChoices(raw, allowed, label) {
    if (raw === undefined) {
        return allowed.slice();
    }
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new ConfigError(label + ' 必须是非空数组，可选值: ' + allowed.join(', '));
    }

    const result = [];
    for (const item of raw) {
        if (typeof item !== 'string') {
            throw new ConfigError(label + ' 包含非法值');
        }
        const normalized = item.trim().toLowerCase();
        if (!allowed.includes(normalized)) {
            throw new ConfigError(label + ' 包含不支持的值: ' + item + '（可选: ' + allowed.join(', ') + '）');
        }
        if (!result.includes(normalized)) {
            result.push(normalized);
        }
    }
    return result;
}

function normalizeTargetsConfig(rawTargets) {
    if (rawTargets === undefined || rawTargets === null) {
        return defaultTargetsConfig(true);
    }

    if (Array.isArray(rawTargets)) {
        const result = defaultTargetsConfig(false);
        for (const item of rawTargets) {
            const canonicalTarget = converters.normalizeTargetName(item);
            if (!canonicalTarget) {
                throw new ConfigError(
                    'targets 包含不支持的客户端: ' + item + '（可选: ' + converters.SUPPORTED_TARGETS.join(', ') + '）'
                );
            }
            result[canonicalTarget].enabled = true;
        }
        return result;
    }

    if (!isPlainObject(rawTargets)) {
        throw new ConfigError('targets 必须是对象或客户端名称数组');
    }

    const result = defaultTargetsConfig(true);
    for (const [rawKey, rawValue] of Object.entries(rawTargets)) {
        const canonicalTarget = converters.normalizeTargetName(rawKey);
        if (!canonicalTarget) {
            throw new ConfigError(
                'targets 包含不支持的客户端键: ' + rawKey + '（可选: ' + converters.SUPPORTED_TARGETS.join(', ') + '）'
            );
        }

        if (typeof rawValue === 'boolean') {
            result[canonicalTarget].enabled = rawValue;
            continue;
        }

        if (!isPlainObject(rawValue)) {
            throw new ConfigError('targets.' + rawKey + ' 必须是布尔值或对象');
        }

        const targetObj = result[canonicalTarget];
        if (rawValue.enabled !== undefined) {
            if (typeof rawValue.enabled !== 'boolean') {
                throw new ConfigError('targets.' + rawKey + '.enabled 必须是布尔值');
            }
            targetObj.enabled = rawValue.enabled;
        }

        if (canonicalTarget === 'sing-box' && rawValue.version !== undefined) {
            const ver = Number(rawValue.version);
            if (ver !== 2 && ver !== 3) {
                throw new ConfigError('targets.sing-box.version 仅支持 2 或 3');
            }
            targetObj.version = ver;
        } else if (canonicalTarget === 'mihomo') {
            if (rawValue.behaviors !== undefined) {
                targetObj.behaviors = normalizeStringChoices(
                    rawValue.behaviors,
                    converters.MIHOMO_BEHAVIORS,
                    'targets.mihomo.behaviors'
                );
            }
            if (rawValue.emitEmptyIpcidr !== undefined) {
                if (typeof rawValue.emitEmptyIpcidr !== 'boolean') {
                    throw new ConfigError('targets.mihomo.emitEmptyIpcidr 必须是布尔值');
                }
                targetObj.emitEmptyIpcidr = rawValue.emitEmptyIpcidr;
            }
        } else if (canonicalTarget === 'surge') {
            if (rawValue.formats !== undefined) {
                targetObj.formats = normalizeStringChoices(
                    rawValue.formats,
                    converters.SURGE_FORMATS,
                    'targets.surge.formats'
                );
            }
        } else if (canonicalTarget === 'quantumult-x') {
            if (rawValue.policy !== undefined && rawValue.policy !== null) {
                if (typeof rawValue.policy !== 'string') {
                    throw new ConfigError('targets.quantumult-x.policy 必须是字符串');
                }
                targetObj.policy = rawValue.policy.trim();
            }
        }
    }

    return result;
}

function normalizeBinaryMode(value, label) {
    if (value === undefined || value === null) {
        return 'auto';
    }
    if (typeof value === 'boolean') {
        return value ? 'always' : 'never';
    }
    if (typeof value === 'string') {
        const mode = value.trim().toLowerCase();
        if (compiler.VALID_BINARY_MODES.has(mode)) {
            return mode;
        }
    }
    throw new ConfigError((label || 'binary') + ' 必须是 auto、always、never 或布尔值');
}

function normalizeLegacyRootJson(value) {
    if (value === undefined || value === null) {
        return true;
    }
    if (typeof value !== 'boolean') {
        throw new ConfigError('legacyRootJson 必须是布尔值');
    }
    return value;
}

function loadConfig(configFile, opts) {
    const options = opts || {};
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
        source: options.requireSource === false && raw.source === undefined ? null : normalizeSource(raw.source),
        full: {
            outputDir: fullDir,
        },
        spe: {
            outputDir: speDir,
            rules:
                options.requireSpe === false && raw.spe === undefined ? [] : normalizeSpeRules(raw.spe),
        },
        targets: normalizeTargetsConfig(raw.targets),
        binary: normalizeBinaryMode(raw.binary, 'binary'),
        legacyRootJson: normalizeLegacyRootJson(raw.legacyRootJson),
    };
}

function loadOptionalConfigForConvert(configPath, explicit) {
    const resolved = path.resolve(configPath || DEFAULT_CONFIG_FILE);
    if (!fs.existsSync(resolved)) {
        if (explicit) {
            throw new ConfigError('配置文件不存在: ' + resolved);
        }
        return {
            path: null,
            targets: defaultTargetsConfig(true),
            binary: 'auto',
            legacyRootJson: false,
        };
    }

    return loadConfig(configPath, { requireSource: false, requireSpe: false });
}

/* ------------------------------------------------------------------ */
/* 命令行参数                                                          */
/* ------------------------------------------------------------------ */

function parseTargetList(value) {
    if (typeof value !== 'string' || !value.trim()) {
        throw new ConfigError('--targets 需要至少一个客户端名称，如 sing-box,mihomo,surge,quantumult-x');
    }

    const items = value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
    if (items.length === 0) {
        throw new ConfigError('--targets 不能为空');
    }

    const targets = [];
    for (const item of items) {
        const canonicalTarget = converters.normalizeTargetName(item);
        if (!canonicalTarget) {
            throw new ConfigError(
                '未知目标客户端: ' + item + '（可选: ' + converters.SUPPORTED_TARGETS.join(', ') + '）'
            );
        }
        if (!targets.includes(canonicalTarget)) {
            targets.push(canonicalTarget);
        }
    }

    return targets;
}

function parseArgs(argv, meta) {
    const options = {
        configPath: DEFAULT_CONFIG_FILE,
        configExplicit: false,
        source: null,
        refresh: false,
        force: false,
        sourceMeta: null,
        targets: null,
        binary: null,
        legacyRootJson: undefined,
        input: null,
        output: null,
    };

    const allowInputOutput = Boolean(meta && meta.allowInputOutput);
    const args = argv.slice(2);
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--config' || arg === '-c') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要一个路径参数');
            }
            options.configPath = value;
            options.configExplicit = true;
        } else if (arg === '--source' || arg === '-s') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要一个地址或文件路径');
            }
            options.source = value;
        } else if (!allowInputOutput && (arg === '--force' || arg === '-f')) {
            options.force = true;
        } else if (!allowInputOutput && arg === '--source-meta') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError('--source-meta 需要一个 JSON 文件路径');
            }
            options.sourceMeta = value;
        } else if (arg === '--targets' || arg === '-t') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要逗号分隔的客户端列表');
            }
            options.targets = parseTargetList(value);
        } else if (arg === '--binary') {
            const value = args[++index];
            if (!value) {
                throw new ConfigError('--binary 需要指定 auto、always 或 never');
            }
            options.binary = normalizeBinaryMode(value, '--binary');
        } else if (arg === '--no-legacy-root') {
            options.legacyRootJson = false;
        } else if (allowInputOutput && (arg === '--input' || arg === '-i')) {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要输入文件路径');
            }
            options.input = value;
        } else if (allowInputOutput && (arg === '--output' || arg === '-o')) {
            const value = args[++index];
            if (!value) {
                throw new ConfigError(arg + ' 需要输出目录路径');
            }
            options.output = value;
        } else if (arg === '--refresh') {
            options.refresh = true;
            options.force = true;
        } else if (arg === '--help' || arg === '-h') {
            printHelp(meta);
            process.exit(0);
        } else if (!arg.startsWith('-') && !options.configExplicit && options.configPath === DEFAULT_CONFIG_FILE) {
            options.configPath = arg;
            options.configExplicit = true;
        } else {
            throw new ConfigError('未知参数: ' + arg);
        }
    }

    return options;
}

function printHelp(meta) {
    const name = (meta && meta.name) || 'node script.js';
    const description = (meta && meta.description) || '';
    const allowInputOutput = Boolean(meta && meta.allowInputOutput);
    const lines = [
        '用法: ' + name + ' [选项]',
        description ? '' : null,
        description || null,
        '',
        '选项:',
    ];

    if (allowInputOutput) {
        lines.push('  -i, --input <path>       输入的 Canonical Rules JSON 文件路径');
        lines.push('  -o, --output <dir>       输出目录（默认 rule-set-converted）');
    }

    lines.push(
        '  -c, --config <path>      配置文件路径（默认 config.json）',
        allowInputOutput ? null : '  -s, --source <url|path>  覆盖源文件（http(s) 地址或本地 JSON 路径）',
        allowInputOutput ? null : '  -f, --force              忽略“源文件未更新”检测，强制重新生成',
        allowInputOutput ? null : '      --refresh            --force 的兼容别名',
        allowInputOutput ? null : '      --source-meta <path> 复用预检阶段保存的源文件元数据 JSON',
        '  -t, --targets <list>     覆盖输出客户端（sing-box,mihomo,surge,quantumult-x）',
        '      --binary <mode>      二进制编译模式：auto（默认）| always | never',
        '      --no-legacy-root     不生成根目录兼容 .json 文件',
        '  -h, --help               显示本帮助'
    );

    if (!allowInputOutput) {
        lines.push(
            '',
            '默认先检测远程源文件是否存在及自上次生成后是否有更新（404/410 或未更新则跳过转换）。'
        );
    }

    console.log(lines.filter((line) => line !== null).join('\n'));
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

function verifyReportFilesExist(outputDir, report) {
    if (!Array.isArray(report.ruleSets)) {
        return false;
    }

    const absDir = path.resolve(outputDir);
    const hasFile = (relPath) => {
        if (typeof relPath !== 'string' || !relPath) {
            return false;
        }
        return fs.existsSync(path.join(absDir, ...relPath.split('/')));
    };

    for (const rs of report.ruleSets) {
        if (!isPlainObject(rs)) {
            return false;
        }
        if (rs.legacyRootPath && !hasFile(rs.legacyRootPath)) {
            return false;
        }
        const targets = isPlainObject(rs.targets) ? Object.values(rs.targets) : [];
        for (const target of targets) {
            const files = isPlainObject(target) && Array.isArray(target.files) ? target.files : [];
            for (const file of files) {
                if (!isPlainObject(file) || !hasFile(file.path)) {
                    return false;
                }
                if (isPlainObject(file.binary) && file.binary.status === 'compiled' && !hasFile(file.binary.path)) {
                    return false;
                }
            }
        }
    }

    return true;
}

function readSourceStateFromReportFile(reportPath, opts) {
    const absPath = path.resolve(reportPath);
    if (!fs.existsSync(absPath)) {
        return null;
    }

    let report;
    try {
        report = JSON.parse(fs.readFileSync(absPath, 'utf8').replace(/^\uFEFF/, ''));
    } catch (error) {
        return null;
    }

    if (
        !isPlainObject(report) ||
        !isPlainObject(report.source) ||
        typeof report.source.url !== 'string' ||
        !report.source.url.trim() ||
        typeof report.source.sha256 !== 'string' ||
        !report.source.sha256.trim()
    ) {
        return null;
    }

    if (opts && opts.verifyOutputDir && !verifyReportFilesExist(opts.verifyOutputDir, report)) {
        return null;
    }

    return {
        url: report.source.url.trim(),
        etag: typeof report.source.etag === 'string' && report.source.etag ? report.source.etag : null,
        lastModified:
            typeof report.source.lastModified === 'string' && report.source.lastModified
                ? report.source.lastModified
                : null,
        sha256: report.source.sha256.trim(),
    };
}

function readPreviousSourceState(outputDir, opts) {
    const absDir = path.resolve(outputDir);
    const verifyFiles = !(opts && opts.verifyFiles === false);
    return readSourceStateFromReportFile(path.join(absDir, 'report.json'), {
        verifyOutputDir: verifyFiles ? absDir : null,
    });
}

async function fetchRemoteSourceCheck(url, opts) {
    const checkOpts = opts || {};
    const headers = {
        'user-agent': 'Ruleset-StreamList/1.0',
    };
    if (!checkOpts.force) {
        if (checkOpts.etag) {
            headers['if-none-match'] = checkOpts.etag;
        }
        if (checkOpts.lastModified) {
            headers['if-modified-since'] = checkOpts.lastModified;
        }
    }

    let lastError = null;
    for (let attempt = 1; attempt <= FETCH_RETRIES; attempt++) {
        try {
            const response = await fetch(url, {
                headers: headers,
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            });
            if (response.status === 404 || response.status === 410) {
                return {
                    status: 'missing',
                    httpStatus: response.status,
                    url: url,
                };
            }
            if (response.status === 304) {
                return {
                    status: 'not-modified',
                    httpStatus: 304,
                    url: url,
                };
            }
            if (!response.ok) {
                throw new Error('HTTP ' + response.status + ' ' + response.statusText);
            }
            const text = await response.text();
            const sha256 = sha256Buffer(Buffer.from(text, 'utf8'));
            const etag = response.headers.get('etag') || null;
            const lastModified = response.headers.get('last-modified') || null;
            return {
                status: 'ok',
                httpStatus: response.status,
                url: url,
                text: text,
                sourceMeta: {
                    url: url,
                    etag: etag,
                    lastModified: lastModified,
                    sha256: sha256,
                },
            };
        } catch (error) {
            lastError = error;
            if (attempt < FETCH_RETRIES) {
                const delay = RETRY_DELAY_MS * attempt;
                console.warn('请求失败（第 ' + attempt + '/' + FETCH_RETRIES + ' 次）: ' + error.message + '，' + delay + 'ms 后重试');
                await sleep(delay);
            }
        }
    }

    throw new Error('无法访问 ' + url + ': ' + (lastError ? lastError.message : '未知错误'));
}

async function checkRemoteSources(url, previousStates, opts) {
    const states = Array.isArray(previousStates) ? previousStates : [previousStates];
    const force = Boolean(opts && opts.force);
    const allHaveSamePrev =
        states.length > 0 &&
        states.every((s) => s && s.url === url && s.sha256 && s.sha256 === states[0].sha256);

    let etag = null;
    let lastModified = null;
    if (!force && allHaveSamePrev) {
        if (states[0].etag && states.every((s) => s.etag === states[0].etag)) {
            etag = states[0].etag;
        }
        if (states[0].lastModified && states.every((s) => s.lastModified === states[0].lastModified)) {
            lastModified = states[0].lastModified;
        }
    }

    const res = await fetchRemoteSourceCheck(url, { etag: etag, lastModified: lastModified, force: force });
    if (res.status === 'missing') {
        return {
            status: 'missing',
            shouldGenerate: false,
            httpStatus: res.httpStatus,
            url: url,
            reason: 'HTTP ' + res.httpStatus,
        };
    }
    if (res.status === 'not-modified') {
        return {
            status: 'unchanged',
            shouldGenerate: false,
            httpStatus: 304,
            url: url,
            reason: 'HTTP 304 Not Modified',
            sourceMeta: states[0],
        };
    }

    if (!force && allHaveSamePrev && states[0].sha256 === res.sourceMeta.sha256) {
        return {
            status: 'unchanged',
            shouldGenerate: false,
            httpStatus: res.httpStatus,
            url: url,
            reason: '内容 SHA-256 与上次生成一致',
            sourceMeta: res.sourceMeta,
        };
    }

    const data = parseStreamList(res.text, url);
    const status = force ? 'forced' : states.some((s) => !s) ? 'initial' : 'updated';
    return {
        status: status,
        shouldGenerate: true,
        httpStatus: res.httpStatus,
        url: url,
        text: res.text,
        data: data,
        sourceMeta: res.sourceMeta,
    };
}

async function loadStreamListForOutput(config, options, outputDir) {
    const opts = options || {};
    const cacheFile = path.resolve(config.source.file);

    if (opts.sourceMeta) {
        const meta = readJsonFile(opts.sourceMeta, '源文件元数据');
        if (
            !isPlainObject(meta) ||
            typeof meta.url !== 'string' ||
            !meta.url.trim() ||
            typeof meta.sha256 !== 'string' ||
            !meta.sha256.trim() ||
            typeof meta.file !== 'string' ||
            !meta.file.trim()
        ) {
            throw new ConfigError('源文件元数据格式无效: ' + path.resolve(opts.sourceMeta));
        }

        const cachedPath = path.resolve(meta.file);
        if (!fs.existsSync(cachedPath)) {
            throw new ConfigError('源文件元数据指向的本地缓存不存在: ' + cachedPath);
        }
        const text = fs.readFileSync(cachedPath, 'utf8');
        const actualSha256 = sha256Buffer(Buffer.from(text, 'utf8'));
        if (actualSha256 !== meta.sha256) {
            throw new ConfigError('本地缓存文件 SHA-256 与源文件元数据不一致: ' + cachedPath);
        }

        const data = parseStreamList(text, meta.url);
        console.log('源文件: ' + meta.url + '（复用预检缓存 ' + cachedPath + '）');
        return {
            status: 'updated',
            shouldGenerate: true,
            url: meta.url,
            data: data,
            sourceMeta: {
                url: meta.url,
                etag: typeof meta.etag === 'string' && meta.etag ? meta.etag : null,
                lastModified: typeof meta.lastModified === 'string' && meta.lastModified ? meta.lastModified : null,
                sha256: meta.sha256,
            },
        };
    }

    if (opts.source && !/^https?:\/\//i.test(opts.source)) {
        const file = path.resolve(opts.source);
        if (!fs.existsSync(file)) {
            throw new ConfigError('--source 指定的文件不存在: ' + file);
        }
        console.log('源文件: ' + file + '（--source 指定）');
        return {
            status: 'local',
            shouldGenerate: true,
            url: file,
            data: parseStreamList(fs.readFileSync(file, 'utf8'), file),
            sourceMeta: null,
        };
    }

    const url = opts.source ? opts.source.trim() : config.source.url;
    const prevState = outputDir ? readPreviousSourceState(outputDir) : null;
    const force = Boolean(opts.force || opts.refresh);

    console.log('检测源文件: ' + url + (opts.source ? '（--source 指定）' : ''));
    const result = await checkRemoteSources(url, [prevState], { force: force });
    if (!result.shouldGenerate) {
        return result;
    }

    cacheSourceFile(cacheFile, result.text);
    return result;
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
/* 分组 / 域名处理（向后兼容接口）                                     */
/* ------------------------------------------------------------------ */

function slugifyGroup(name) {
    return canonical.slugifyBaseName(name);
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
    return canonical.normalizeDomain(value);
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

/* ------------------------------------------------------------------ */
/* 多客户端写出、编译、报告与递归清理                                  */
/* ------------------------------------------------------------------ */

function sha256Buffer(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function resolveEffectiveTargets(baseTargets, overrideList) {
    const cloned = {};
    for (const target of converters.SUPPORTED_TARGETS) {
        const src = (baseTargets && baseTargets[target]) || {};
        cloned[target] = {
            ...src,
            enabled: overrideList ? overrideList.includes(target) : src.enabled !== false,
        };
    }
    return cloned;
}

function cleanStaleFilesRecursive(rootDir, currentDir, relPrefix, keepRelPaths, removed) {
    if (!fs.existsSync(currentDir)) {
        return;
    }

    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
        const absPath = path.join(currentDir, entry.name);
        const relPath = relPrefix ? relPrefix + '/' + entry.name : entry.name;

        if (entry.isDirectory()) {
            cleanStaleFilesRecursive(rootDir, absPath, relPath, keepRelPaths, removed);
            if (fs.readdirSync(absPath).length === 0) {
                fs.rmdirSync(absPath);
            }
        } else if (entry.isFile()) {
            if (!keepRelPaths.has(relPath)) {
                fs.unlinkSync(absPath);
                removed.push(relPath);
            }
        }
    }
}

function writeConvertedRuleSets(outputDir, canonicalRuleSets, config, runtimeOptions) {
    const opts = runtimeOptions || {};
    const absOutputDir = path.resolve(outputDir);
    fs.mkdirSync(absOutputDir, { recursive: true });

    const effectiveTargets = resolveEffectiveTargets(config && config.targets, opts.targets);
    const binaryMode = opts.binary || (config && config.binary) || 'auto';
    const legacyRootJson =
        opts.legacyRootJson !== undefined
            ? Boolean(opts.legacyRootJson)
            : config && config.legacyRootJson !== undefined
              ? Boolean(config.legacyRootJson)
              : true;

    const compilers = compiler.detectCompilers(opts.compilerOverrides);
    const keepRelPaths = new Set();

    let filesWritten = 0;
    let binariesCompiled = 0;
    let binariesSkipped = 0;
    let skippedRulesCount = 0;
    const missingCompilers = new Set();
    const ruleSetReports = [];
    const ruleSetResults = [];

    const sortedRuleSets = canonicalRuleSets.slice().sort((a, b) => a.baseName.localeCompare(b.baseName));

    for (const ruleSet of sortedRuleSets) {
        const convertedByTarget = converters.convertRuleSet(ruleSet, effectiveTargets);
        const targetReports = {};
        const generatedFilesForVerification = [];

        for (const target of Object.keys(convertedByTarget)) {
            const targetRes = convertedByTarget[target];
            const fileReports = [];

            for (const fileEntry of targetRes.files) {
                const relPath = fileEntry.subDir + '/' + ruleSet.baseName + fileEntry.ext;
                const absFilePath = path.join(absOutputDir, ...relPath.split('/'));
                fs.mkdirSync(path.dirname(absFilePath), { recursive: true });
                fs.writeFileSync(absFilePath, fileEntry.content, 'utf8');
                keepRelPaths.add(relPath);
                filesWritten++;

                generatedFilesForVerification.push(fileEntry);

                const fileReport = {
                    path: relPath,
                    format: fileEntry.format,
                    ruleCount: fileEntry.ruleCount,
                    sha256: sha256Buffer(Buffer.from(fileEntry.content, 'utf8')),
                };
                if (fileEntry.skipped.length > 0) {
                    fileReport.skipped = fileEntry.skipped;
                }
                if (fileEntry.warnings.length > 0) {
                    fileReport.warnings = fileEntry.warnings;
                }

                if (fileEntry.compileTarget) {
                    const binRelPath = fileEntry.subDir + '/' + ruleSet.baseName + fileEntry.compileTarget.ext;
                    const absBinPath = path.join(absOutputDir, ...binRelPath.split('/'));
                    const compileRes = compiler.compileBinary(
                        {
                            tool: fileEntry.compileTarget.tool,
                            behavior: fileEntry.compileTarget.behavior,
                            inputFormat: fileEntry.compileTarget.inputFormat,
                            inputFile: absFilePath,
                            outputFile: absBinPath,
                        },
                        compilers,
                        binaryMode
                    );

                    if (compileRes.status === 'compiled') {
                        keepRelPaths.add(binRelPath);
                        binariesCompiled++;
                        const binBuf = fs.readFileSync(absBinPath);
                        fileReport.binary = {
                            path: binRelPath,
                            status: 'compiled',
                            sha256: sha256Buffer(binBuf),
                        };
                    } else if (compileRes.status === 'skipped-no-binary') {
                        binariesSkipped++;
                        missingCompilers.add(compileRes.tool);
                        fileReport.binary = {
                            path: binRelPath,
                            status: 'skipped-no-binary',
                        };
                    } else {
                        fileReport.binary = {
                            path: binRelPath,
                            status: compileRes.status,
                        };
                    }
                }

                fileReports.push(fileReport);
            }

            for (const skippedItem of targetRes.skipped) {
                skippedRulesCount += skippedItem.count;
            }

            targetReports[target] = {
                convertedCount: targetRes.convertedCount,
                skipped: targetRes.skipped,
                warnings: targetRes.warnings,
                files: fileReports,
            };
        }

        let legacyRelPath = null;
        if (legacyRootJson) {
            legacyRelPath = ruleSet.baseName + '.json';
            const absLegacyPath = path.join(absOutputDir, legacyRelPath);
            const legacyContent = JSON.stringify(converters.buildLegacySingBoxJson(ruleSet), null, 2) + '\n';
            fs.writeFileSync(absLegacyPath, legacyContent, 'utf8');
            keepRelPaths.add(legacyRelPath);
            filesWritten++;
        }

        ruleSetReports.push({
            name: ruleSet.name,
            baseName: ruleSet.baseName,
            policy: ruleSet.policy !== undefined ? ruleSet.policy : null,
            totalInputRules: ruleSet.totalCount,
            droppedCount: ruleSet.dropped.length,
            metadata: ruleSet.metadata,
            legacyRootPath: legacyRelPath,
            targets: targetReports,
        });

        ruleSetResults.push({
            ruleSet: ruleSet,
            convertedByTarget: convertedByTarget,
            generatedFiles: generatedFilesForVerification,
        });
    }

    const enabledTargetNames = Object.keys(effectiveTargets).filter((t) => effectiveTargets[t].enabled);
    const reportObj = {
        schemaVersion: 1,
    };
    if (isPlainObject(opts.sourceMeta) && opts.sourceMeta.url && opts.sourceMeta.sha256) {
        reportObj.source = {
            url: opts.sourceMeta.url,
            etag: opts.sourceMeta.etag || null,
            lastModified: opts.sourceMeta.lastModified || null,
            sha256: opts.sourceMeta.sha256,
        };
    }
    reportObj.targets = enabledTargetNames;
    reportObj.binaryMode = binaryMode;
    reportObj.legacyRootJson = legacyRootJson;
    reportObj.compilers = {
        'sing-box': {
            available: compilers['sing-box'].available,
            version: compilers['sing-box'].version,
        },
        mihomo: {
            available: compilers.mihomo.available,
            version: compilers.mihomo.version,
        },
    };
    reportObj.summary = {
        ruleSetCount: ruleSetReports.length,
        filesWritten: filesWritten,
        binariesCompiled: binariesCompiled,
        binariesSkipped: binariesSkipped,
        skippedRulesCount: skippedRulesCount,
    };
    reportObj.ruleSets = ruleSetReports;

    const reportRelPath = 'report.json';
    const reportPath = path.join(absOutputDir, reportRelPath);
    fs.writeFileSync(reportPath, JSON.stringify(reportObj, null, 2) + '\n', 'utf8');
    keepRelPaths.add(reportRelPath);

    const removedFiles = [];
    cleanStaleFilesRecursive(absOutputDir, absOutputDir, '', keepRelPaths, removedFiles);
    removedFiles.sort();

    return {
        outputDir: absOutputDir,
        filesWritten: filesWritten,
        binariesCompiled: binariesCompiled,
        binariesSkipped: binariesSkipped,
        missingCompilers: Array.from(missingCompilers).sort(),
        skippedRulesCount: skippedRulesCount,
        removedFiles: removedFiles,
        reportPath: reportPath,
        report: reportObj,
        ruleSetResults: ruleSetResults,
    };
}

module.exports = {
    ConfigError: ConfigError,
    DEFAULT_CONFIG_FILE: DEFAULT_CONFIG_FILE,
    DEFAULT_FULL_DIR: DEFAULT_FULL_DIR,
    DEFAULT_SPE_DIR: DEFAULT_SPE_DIR,
    DEFAULT_SOURCE_FILE: DEFAULT_SOURCE_FILE,
    RULE_SET_VERSION: RULE_SET_VERSION,
    isPlainObject: isPlainObject,
    readJsonFile: readJsonFile,
    parseArgs: parseArgs,
    parseTargetList: parseTargetList,
    loadConfig: loadConfig,
    loadOptionalConfigForConvert: loadOptionalConfigForConvert,
    loadStreamList: loadStreamList,
    loadStreamListForOutput: loadStreamListForOutput,
    readSourceStateFromReportFile: readSourceStateFromReportFile,
    readPreviousSourceState: readPreviousSourceState,
    fetchRemoteSourceCheck: fetchRemoteSourceCheck,
    checkRemoteSources: checkRemoteSources,
    cacheSourceFile: cacheSourceFile,
    slugifyGroup: slugifyGroup,
    flattenDomains: flattenDomains,
    normalizeDomain: normalizeDomain,
    normalizeDomains: normalizeDomains,
    buildRuleSet: buildRuleSet,
    writeRuleSet: writeRuleSet,
    cleanStaleRuleSets: cleanStaleRuleSets,
    findGroupNode: findGroupNode,
    selectServices: selectServices,
    writeConvertedRuleSets: writeConvertedRuleSets,
    canonical: canonical,
    converters: converters,
    compiler: compiler,
    matcher: matcher,
};
