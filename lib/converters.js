'use strict';

/**
 * 四款代理客户端分流规则转换器与格式渲染器。
 *
 * 支持目标客户端：
 * - sing-box: JSON Source (version 2/3), 可编译为 .srs
 * - mihomo: Classical / Domain / IPCIDR YAML, Domain/IPCIDR 可编译为 .mrs
 * - surge: RULE-SET (.list) / DOMAIN-SET (.txt)
 * - quantumult-x: Filter 文本 (.list)
 *
 * 原则：不支持的规则类型绝不静默伪装成等价规则，必须跳过并在 skipped 中显式报告原因。
 */

const SUPPORTED_TARGETS = Object.freeze(['sing-box', 'mihomo', 'surge', 'quantumult-x']);

const TARGET_ALIASES = Object.freeze({
    'sing-box': 'sing-box',
    singbox: 'sing-box',
    mihomo: 'mihomo',
    clash: 'mihomo',
    'clash-meta': 'mihomo',
    surge: 'surge',
    'quantumult-x': 'quantumult-x',
    quantumultx: 'quantumult-x',
    qx: 'quantumult-x',
});

const MIHOMO_BEHAVIORS = Object.freeze(['classical', 'domain', 'ipcidr']);
const SURGE_FORMATS = Object.freeze(['rule-set', 'domain-set']);

function quoteYamlSingle(str) {
    return "'" + String(str).replace(/'/g, "''") + "'";
}

function normalizeTargetName(name) {
    if (typeof name !== 'string') {
        return null;
    }
    const key = name.trim().toLowerCase();
    return TARGET_ALIASES[key] || null;
}

function recordSkip(skipMap, type, count, reason) {
    if (count <= 0) {
        return;
    }
    const existing = skipMap.get(type);
    if (existing) {
        existing.count += count;
    } else {
        skipMap.set(type, { type: type, count: count, reason: reason });
    }
}

function sortSkipList(skipMap) {
    return Array.from(skipMap.values()).sort((a, b) => a.type.localeCompare(b.type));
}

function addUniqueSortedStrings(targetSet, values) {
    for (const value of values) {
        targetSet.add(value);
    }
}

function computeTargetSkipped(ruleSet, files) {
    if (files.length === 0) {
        return [];
    }
    const bucketCounts = new Map();
    for (const bucket of ruleSet.buckets) {
        bucketCounts.set(bucket.type, (bucketCounts.get(bucket.type) || 0) + bucket.payloads.length);
    }

    const common = [];
    for (const [type, totalCount] of bucketCounts.entries()) {
        const allSkipped = files.every((file) => file.skipped.some((item) => item.type === type));
        if (allSkipped) {
            const firstMatch = files[0].skipped.find((item) => item.type === type);
            common.push({
                type: type,
                count: totalCount,
                reason: firstMatch.reason,
            });
        }
    }
    return common.sort((a, b) => a.type.localeCompare(b.type));
}

/* ------------------------------------------------------------------ */
/* 1. sing-box                                                         */
/* ------------------------------------------------------------------ */

const SING_BOX_UNSUPPORTED_REASONS = Object.freeze({
    domain_wildcard: 'sing-box 无原生通配符域名类型（请改用 domain_suffix 或 domain_regex）',
    url_regex: 'sing-box 的 domain_regex 仅匹配域名而非完整 URL，两者语义不等价，已拒绝转换',
    user_agent: 'sing-box Rule Set 无通用 User-Agent 匹配字段',
    geoip: 'sing-box 新版已迁移至独立 GeoIP rule-set，不在单条规则中混入 GEOIP 字段',
    ip_asn: 'sing-box 无直接等价的 IP-ASN 匹配字段（需通过专用 ASN rule-set 转换实现）',
});

function convertSingBox(ruleSet, options) {
    const opts = options || {};
    const version = opts.version !== undefined ? Number(opts.version) : 3;
    if (version !== 2 && version !== 3) {
        throw new Error('sing-box 规则集 version 仅支持 2 或 3，收到: ' + opts.version);
    }

    const skipMap = new Map();
    const sets = {
        domain: new Set(),
        domain_suffix: new Set(),
        domain_keyword: new Set(),
        domain_regex: new Set(),
        ip_cidr: new Set(),
        source_ip_cidr: new Set(),
        port: new Set(),
        port_range: new Set(),
        source_port: new Set(),
        source_port_range: new Set(),
        process_name: new Set(),
        process_path: new Set(),
        process_path_regex: new Set(),
        package_name: new Set(),
    };

    for (const bucket of ruleSet.buckets) {
        const { type, payloads } = bucket;
        if (SING_BOX_UNSUPPORTED_REASONS[type]) {
            recordSkip(skipMap, type, payloads.length, SING_BOX_UNSUPPORTED_REASONS[type]);
            continue;
        }

        switch (type) {
            case 'domain':
            case 'domain_suffix':
            case 'domain_keyword':
            case 'domain_regex':
            case 'process_name':
            case 'process_path':
            case 'process_path_regex':
            case 'package_name':
                addUniqueSortedStrings(sets[type], payloads);
                break;
            case 'ip_cidr':
            case 'ip_cidr6':
                addUniqueSortedStrings(sets.ip_cidr, payloads);
                break;
            case 'source_ip_cidr':
            case 'source_ip_cidr6':
                addUniqueSortedStrings(sets.source_ip_cidr, payloads);
                break;
            case 'port':
                for (const p of payloads) {
                    if (p.includes('-')) {
                        sets.port_range.add(p.replace('-', ':'));
                    } else {
                        sets.port.add(Number(p));
                    }
                }
                break;
            case 'source_port':
                for (const p of payloads) {
                    if (p.includes('-')) {
                        sets.source_port_range.add(p.replace('-', ':'));
                    } else {
                        sets.source_port.add(Number(p));
                    }
                }
                break;
            default:
                recordSkip(skipMap, type, payloads.length, 'sing-box 暂不支持规则类型 ' + type);
                break;
        }
    }

    const headlessRule = {};
    let convertedCount = 0;

    const fieldOrder = [
        'domain',
        'domain_suffix',
        'domain_keyword',
        'domain_regex',
        'ip_cidr',
        'source_ip_cidr',
        'port',
        'port_range',
        'source_port',
        'source_port_range',
        'process_name',
        'process_path',
        'process_path_regex',
        'package_name',
    ];

    for (const field of fieldOrder) {
        const set = sets[field];
        if (set.size === 0) {
            continue;
        }
        const values = Array.from(set);
        if (field === 'port' || field === 'source_port') {
            values.sort((a, b) => a - b);
        } else {
            values.sort();
        }
        headlessRule[field] = values;
        convertedCount += values.length;
    }

    const payloadObj = {
        version: version,
        rules: convertedCount > 0 ? [headlessRule] : [],
    };

    const skipped = sortSkipList(skipMap);
    const fileEntry = {
        target: 'sing-box',
        format: 'source',
        subDir: 'sing-box',
        ext: '.json',
        content: JSON.stringify(payloadObj, null, 2) + '\n',
        ruleCount: convertedCount,
        skipped: skipped,
        warnings: [],
        compileTarget: convertedCount > 0 ? { tool: 'sing-box', ext: '.srs' } : null,
    };

    return {
        target: 'sing-box',
        files: [fileEntry],
        convertedCount: convertedCount,
        skipped: skipped,
        warnings: [],
    };
}

/* ------------------------------------------------------------------ */
/* 2. Mihomo (Clash)                                                   */
/* ------------------------------------------------------------------ */

const MIHOMO_CLASSICAL_UNSUPPORTED_REASONS = Object.freeze({
    user_agent: 'Mihomo Classical 规则集无通用 User-Agent 匹配类型',
    url_regex: 'Mihomo DOMAIN-REGEX 仅匹配域名而非完整 URL，两者语义不等价，已拒绝转换',
    package_name: 'Mihomo 规则集无 Android package_name 对应类型（仅支持 PROCESS-NAME / PROCESS-PATH）',
});

function renderMihomoYaml(lines) {
    if (lines.length === 0) {
        return 'payload: []\n';
    }
    return 'payload:\n' + lines.map((line) => '  - ' + quoteYamlSingle(line)).join('\n') + '\n';
}

function isMihomoDomainWildcardSupported(pattern) {
    const labels = pattern.split('.');
    for (const label of labels) {
        if (/[*?]/.test(label) && label !== '*' && label !== '+') {
            return false;
        }
    }
    return true;
}

function convertMihomoClassical(ruleSet) {
    const skipMap = new Map();
    const lines = [];
    const seen = new Set();

    function pushLine(line) {
        if (!seen.has(line)) {
            seen.add(line);
            lines.push(line);
        }
    }

    for (const bucket of ruleSet.buckets) {
        const { type, noResolve, payloads } = bucket;
        if (MIHOMO_CLASSICAL_UNSUPPORTED_REASONS[type]) {
            recordSkip(skipMap, type, payloads.length, MIHOMO_CLASSICAL_UNSUPPORTED_REASONS[type]);
            continue;
        }

        const suffix = noResolve ? ',no-resolve' : '';
        switch (type) {
            case 'domain':
                payloads.forEach((v) => pushLine('DOMAIN,' + v));
                break;
            case 'domain_suffix':
                payloads.forEach((v) => pushLine('DOMAIN-SUFFIX,' + v));
                break;
            case 'domain_keyword':
                payloads.forEach((v) => pushLine('DOMAIN-KEYWORD,' + v));
                break;
            case 'domain_wildcard':
                payloads.forEach((v) => pushLine('DOMAIN-WILDCARD,' + v));
                break;
            case 'domain_regex':
                payloads.forEach((v) => pushLine('DOMAIN-REGEX,' + v));
                break;
            case 'ip_cidr':
                payloads.forEach((v) => pushLine('IP-CIDR,' + v + suffix));
                break;
            case 'ip_cidr6':
                payloads.forEach((v) => pushLine('IP-CIDR6,' + v + suffix));
                break;
            case 'source_ip_cidr':
            case 'source_ip_cidr6':
                payloads.forEach((v) => pushLine('SRC-IP-CIDR,' + v));
                break;
            case 'geoip':
                payloads.forEach((v) => pushLine('GEOIP,' + v + suffix));
                break;
            case 'ip_asn':
                payloads.forEach((v) => pushLine('IP-ASN,' + v + suffix));
                break;
            case 'port':
                payloads.forEach((v) => pushLine('DST-PORT,' + v));
                break;
            case 'source_port':
                payloads.forEach((v) => pushLine('SRC-PORT,' + v));
                break;
            case 'process_name':
                payloads.forEach((v) => pushLine('PROCESS-NAME,' + v));
                break;
            case 'process_path':
                payloads.forEach((v) => pushLine('PROCESS-PATH,' + v));
                break;
            case 'process_path_regex':
                payloads.forEach((v) => pushLine('PROCESS-PATH-REGEX,' + v));
                break;
            default:
                recordSkip(skipMap, type, payloads.length, 'Mihomo Classical 暂不支持规则类型 ' + type);
                break;
        }
    }

    return {
        target: 'mihomo',
        format: 'classical',
        subDir: 'mihomo/classical',
        ext: '.yaml',
        content: renderMihomoYaml(lines),
        ruleCount: lines.length,
        skipped: sortSkipList(skipMap),
        warnings: [],
        compileTarget: null,
    };
}

function convertMihomoDomain(ruleSet) {
    const skipMap = new Map();
    const lines = [];
    const seen = new Set();

    function pushEntry(entry) {
        if (!seen.has(entry)) {
            seen.add(entry);
            lines.push(entry);
        }
    }

    for (const bucket of ruleSet.buckets) {
        const { type, payloads } = bucket;
        if (type === 'domain') {
            payloads.forEach((v) => pushEntry(v));
        } else if (type === 'domain_suffix') {
            // Mihomo Domain behavior 中 "+." 才同时匹配根域名及子域名；"." 仅匹配子域名
            payloads.forEach((v) => pushEntry('+.' + v));
        } else if (type === 'domain_wildcard') {
            let skippedWildcard = 0;
            for (const pattern of payloads) {
                if (isMihomoDomainWildcardSupported(pattern)) {
                    pushEntry(pattern);
                } else {
                    skippedWildcard++;
                }
            }
            if (skippedWildcard > 0) {
                recordSkip(
                    skipMap,
                    'domain_wildcard',
                    skippedWildcard,
                    'Mihomo Domain behavior 仅支持完整标签通配符（* 或 +），不支持局部标签或 ? 通配符'
                );
            }
        } else {
            recordSkip(skipMap, type, payloads.length, 'Mihomo Domain behavior 仅支持域名匹配规则');
        }
    }

    return {
        target: 'mihomo',
        format: 'domain',
        subDir: 'mihomo/domain',
        ext: '.yaml',
        content: renderMihomoYaml(lines),
        ruleCount: lines.length,
        skipped: sortSkipList(skipMap),
        warnings: [],
        compileTarget:
            lines.length > 0 ? { tool: 'mihomo', behavior: 'domain', inputFormat: 'yaml', ext: '.mrs' } : null,
    };
}

function convertMihomoIpcidr(ruleSet, emitEmptyIpcidr) {
    const skipMap = new Map();
    const lines = [];
    const seen = new Set();

    for (const bucket of ruleSet.buckets) {
        const { type, payloads } = bucket;
        if (type === 'ip_cidr' || type === 'ip_cidr6') {
            for (const v of payloads) {
                if (!seen.has(v)) {
                    seen.add(v);
                    lines.push(v);
                }
            }
        } else {
            recordSkip(skipMap, type, payloads.length, 'Mihomo IPCIDR behavior 仅支持 IPv4/IPv6 CIDR 规则');
        }
    }

    if (lines.length === 0 && !emitEmptyIpcidr) {
        return null;
    }

    return {
        target: 'mihomo',
        format: 'ipcidr',
        subDir: 'mihomo/ipcidr',
        ext: '.yaml',
        content: renderMihomoYaml(lines),
        ruleCount: lines.length,
        skipped: sortSkipList(skipMap),
        warnings: [],
        compileTarget:
            lines.length > 0 ? { tool: 'mihomo', behavior: 'ipcidr', inputFormat: 'yaml', ext: '.mrs' } : null,
    };
}

function convertMihomo(ruleSet, options) {
    const opts = options || {};
    const behaviors = Array.isArray(opts.behaviors) && opts.behaviors.length > 0 ? opts.behaviors : MIHOMO_BEHAVIORS;
    const emitEmptyIpcidr = Boolean(opts.emitEmptyIpcidr);

    const files = [];
    for (const behavior of behaviors) {
        if (behavior === 'classical') {
            files.push(convertMihomoClassical(ruleSet));
        } else if (behavior === 'domain') {
            files.push(convertMihomoDomain(ruleSet));
        } else if (behavior === 'ipcidr') {
            const file = convertMihomoIpcidr(ruleSet, emitEmptyIpcidr);
            if (file) {
                files.push(file);
            }
        } else {
            throw new Error('未知的 Mihomo behavior: ' + behavior);
        }
    }

    const convertedCount = files.reduce((max, file) => Math.max(max, file.ruleCount), 0);
    return {
        target: 'mihomo',
        files: files,
        convertedCount: convertedCount,
        skipped: computeTargetSkipped(ruleSet, files),
        warnings: [],
    };
}

/* ------------------------------------------------------------------ */
/* 3. Surge                                                            */
/* ------------------------------------------------------------------ */

const SURGE_RULE_SET_UNSUPPORTED_REASONS = Object.freeze({
    domain_regex: 'Surge 无通用 domain_regex 规则类型（URL-REGEX 仅匹配 HTTP 请求 URL，两者不等价，已拒绝转换）',
    process_path: 'Surge 使用 PROCESS-NAME 匹配进程，无通用 process_path 规则类型',
    process_path_regex: 'Surge 无 process_path_regex 规则类型',
    package_name: 'Surge 无 Android package_name 规则类型',
});

function convertSurgeRuleSet(ruleSet) {
    const skipMap = new Map();
    const lines = [];
    const seen = new Set();

    function pushLine(line) {
        if (!seen.has(line)) {
            seen.add(line);
            lines.push(line);
        }
    }

    for (const bucket of ruleSet.buckets) {
        const { type, noResolve, payloads } = bucket;
        if (SURGE_RULE_SET_UNSUPPORTED_REASONS[type]) {
            recordSkip(skipMap, type, payloads.length, SURGE_RULE_SET_UNSUPPORTED_REASONS[type]);
            continue;
        }

        const suffix = noResolve ? ',no-resolve' : '';
        switch (type) {
            case 'domain':
                payloads.forEach((v) => pushLine('DOMAIN,' + v));
                break;
            case 'domain_suffix':
                payloads.forEach((v) => pushLine('DOMAIN-SUFFIX,' + v));
                break;
            case 'domain_keyword':
                payloads.forEach((v) => pushLine('DOMAIN-KEYWORD,' + v));
                break;
            case 'domain_wildcard':
                payloads.forEach((v) => pushLine('DOMAIN-WILDCARD,' + v));
                break;
            case 'ip_cidr':
                payloads.forEach((v) => pushLine('IP-CIDR,' + v + suffix));
                break;
            case 'ip_cidr6':
                payloads.forEach((v) => pushLine('IP-CIDR6,' + v + suffix));
                break;
            case 'source_ip_cidr':
            case 'source_ip_cidr6':
                payloads.forEach((v) => pushLine('SRC-IP,' + v));
                break;
            case 'geoip':
                payloads.forEach((v) => pushLine('GEOIP,' + v + suffix));
                break;
            case 'ip_asn':
                payloads.forEach((v) => pushLine('IP-ASN,' + v + suffix));
                break;
            case 'port':
                payloads.forEach((v) => pushLine('DEST-PORT,' + v));
                break;
            case 'source_port':
                payloads.forEach((v) => pushLine('SRC-PORT,' + v));
                break;
            case 'process_name':
                payloads.forEach((v) => pushLine('PROCESS-NAME,' + v));
                break;
            case 'user_agent':
                payloads.forEach((v) => pushLine('USER-AGENT,' + v));
                break;
            case 'url_regex':
                payloads.forEach((v) => pushLine('URL-REGEX,' + v));
                break;
            default:
                recordSkip(skipMap, type, payloads.length, 'Surge RULE-SET 暂不支持规则类型 ' + type);
                break;
        }
    }

    return {
        target: 'surge',
        format: 'rule-set',
        subDir: 'surge/rule-set',
        ext: '.list',
        content: lines.length > 0 ? lines.join('\n') + '\n' : '',
        ruleCount: lines.length,
        skipped: sortSkipList(skipMap),
        warnings: [],
        compileTarget: null,
    };
}

function convertSurgeDomainSet(ruleSet) {
    const skipMap = new Map();
    const warnings = [];
    const lines = [];
    const seen = new Set();

    function pushEntry(entry) {
        if (!seen.has(entry)) {
            seen.add(entry);
            lines.push(entry);
        }
    }

    for (const bucket of ruleSet.buckets) {
        const { type, payloads } = bucket;
        if (type === 'domain') {
            payloads.forEach((v) => pushEntry(v));
        } else if (type === 'domain_suffix') {
            for (const v of payloads) {
                if (!v.includes('.')) {
                    warnings.push('Surge DOMAIN-SET 不支持单标签顶级域后缀: .' + v);
                }
                pushEntry('.' + v);
            }
        } else {
            recordSkip(skipMap, type, payloads.length, 'Surge DOMAIN-SET 仅支持精确域名与域名后缀');
        }
    }

    return {
        target: 'surge',
        format: 'domain-set',
        subDir: 'surge/domain-set',
        ext: '.txt',
        content: lines.length > 0 ? lines.join('\n') + '\n' : '',
        ruleCount: lines.length,
        skipped: sortSkipList(skipMap),
        warnings: warnings,
        compileTarget: null,
    };
}

function convertSurge(ruleSet, options) {
    const opts = options || {};
    const formats = Array.isArray(opts.formats) && opts.formats.length > 0 ? opts.formats : SURGE_FORMATS;

    const files = [];
    for (const format of formats) {
        if (format === 'rule-set') {
            files.push(convertSurgeRuleSet(ruleSet));
        } else if (format === 'domain-set') {
            files.push(convertSurgeDomainSet(ruleSet));
        } else {
            throw new Error('未知的 Surge 格式: ' + format);
        }
    }

    const warnings = files.flatMap((file) => file.warnings);
    const convertedCount = files.reduce((max, file) => Math.max(max, file.ruleCount), 0);

    return {
        target: 'surge',
        files: files,
        convertedCount: convertedCount,
        skipped: computeTargetSkipped(ruleSet, files),
        warnings: warnings,
    };
}

/* ------------------------------------------------------------------ */
/* 4. Quantumult X                                                     */
/* ------------------------------------------------------------------ */

const QX_UNSUPPORTED_REASONS = Object.freeze({
    domain_regex: 'Quantumult X 无通用正则表达式域名过滤类型（HOST-WILDCARD 仅为通配符，不能等价转换）',
    url_regex: 'Quantumult X 过滤规则不支持 URL-REGEX（该能力属于 rewrite/script）',
    source_ip_cidr: 'Quantumult X 过滤规则无源 IP 匹配类型',
    source_ip_cidr6: 'Quantumult X 过滤规则无源 IPv6 匹配类型',
    port: 'Quantumult X 过滤规则无通用目标端口匹配类型',
    source_port: 'Quantumult X 过滤规则无通用源端口匹配类型',
    process_name: 'Quantumult X 过滤规则无进程名称匹配类型',
    process_path: 'Quantumult X 过滤规则无进程路径匹配类型',
    process_path_regex: 'Quantumult X 过滤规则无进程路径正则匹配类型',
    package_name: 'Quantumult X 过滤规则无应用包名匹配类型',
});

function convertQuantumultX(ruleSet, options) {
    const opts = options || {};
    const rawPolicy = ruleSet.policy !== undefined ? ruleSet.policy : opts.policy !== undefined ? opts.policy : 'proxy';
    const policy = typeof rawPolicy === 'string' ? rawPolicy.trim() : 'proxy';
    const policySuffix = policy ? ',' + policy : '';

    const skipMap = new Map();
    const lines = [];
    const seen = new Set();

    function pushLine(line) {
        if (!seen.has(line)) {
            seen.add(line);
            lines.push(line);
        }
    }

    for (const bucket of ruleSet.buckets) {
        const { type, payloads } = bucket;
        if (QX_UNSUPPORTED_REASONS[type]) {
            recordSkip(skipMap, type, payloads.length, QX_UNSUPPORTED_REASONS[type]);
            continue;
        }

        switch (type) {
            case 'domain':
                payloads.forEach((v) => pushLine('HOST,' + v + policySuffix));
                break;
            case 'domain_suffix':
                payloads.forEach((v) => pushLine('HOST-SUFFIX,' + v + policySuffix));
                break;
            case 'domain_keyword':
                payloads.forEach((v) => pushLine('HOST-KEYWORD,' + v + policySuffix));
                break;
            case 'domain_wildcard':
                payloads.forEach((v) => pushLine('HOST-WILDCARD,' + v + policySuffix));
                break;
            case 'user_agent':
                payloads.forEach((v) => pushLine('USER-AGENT,' + v + policySuffix));
                break;
            case 'ip_cidr':
                payloads.forEach((v) => pushLine('IP-CIDR,' + v + policySuffix));
                break;
            case 'ip_cidr6':
                payloads.forEach((v) => pushLine('IP6-CIDR,' + v + policySuffix));
                break;
            case 'geoip':
                payloads.forEach((v) => pushLine('GEOIP,' + v + policySuffix));
                break;
            case 'ip_asn':
                payloads.forEach((v) => pushLine('IP-ASN,' + v + policySuffix));
                break;
            default:
                recordSkip(skipMap, type, payloads.length, 'Quantumult X 暂不支持规则类型 ' + type);
                break;
        }
    }

    const skipped = sortSkipList(skipMap);
    const fileEntry = {
        target: 'quantumult-x',
        format: 'filter',
        subDir: 'quantumult-x',
        ext: '.list',
        content: lines.length > 0 ? lines.join('\n') + '\n' : '',
        ruleCount: lines.length,
        skipped: skipped,
        warnings: [],
        compileTarget: null,
    };

    return {
        target: 'quantumult-x',
        files: [fileEntry],
        convertedCount: lines.length,
        skipped: skipped,
        warnings: [],
    };
}

/* ------------------------------------------------------------------ */
/* 统一入口                                                            */
/* ------------------------------------------------------------------ */

function convertRuleSet(ruleSet, targetsConfig) {
    const cfg = targetsConfig || {};
    const results = {};

    const orderedTargets = ['sing-box', 'mihomo', 'surge', 'quantumult-x'];
    for (const target of orderedTargets) {
        const targetCfg = cfg[target];
        if (!targetCfg || targetCfg.enabled === false) {
            continue;
        }
        if (target === 'sing-box') {
            results[target] = convertSingBox(ruleSet, targetCfg);
        } else if (target === 'mihomo') {
            results[target] = convertMihomo(ruleSet, targetCfg);
        } else if (target === 'surge') {
            results[target] = convertSurge(ruleSet, targetCfg);
        } else if (target === 'quantumult-x') {
            results[target] = convertQuantumultX(ruleSet, targetCfg);
        }
    }

    return results;
}

/**
 * 向后兼容根目录产物：{"version": 2, "rules": [{"domain_suffix": [...]}]}
 */
function buildLegacySingBoxJson(ruleSet) {
    const domains = ruleSet.byType && Array.isArray(ruleSet.byType.domain_suffix) ? ruleSet.byType.domain_suffix : [];
    return {
        version: 2,
        rules: [
            {
                domain_suffix: domains,
            },
        ],
    };
}

module.exports = {
    SUPPORTED_TARGETS: SUPPORTED_TARGETS,
    TARGET_ALIASES: TARGET_ALIASES,
    MIHOMO_BEHAVIORS: MIHOMO_BEHAVIORS,
    SURGE_FORMATS: SURGE_FORMATS,
    quoteYamlSingle: quoteYamlSingle,
    normalizeTargetName: normalizeTargetName,
    convertSingBox: convertSingBox,
    convertMihomo: convertMihomo,
    convertSurge: convertSurge,
    convertQuantumultX: convertQuantumultX,
    convertRuleSet: convertRuleSet,
    buildLegacySingBoxJson: buildLegacySingBoxJson,
};
