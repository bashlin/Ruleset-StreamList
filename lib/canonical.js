'use strict';

/**
 * 规范化规则模型（Canonical Rules）、字段校验器与数据源解析器。
 *
 * 将与客户端无关的规则意图抽象为统一的规范化表示，支持：
 * 1. stream.list.json 分组域名/通配符/IP 数据源转换
 * 2. 客户端无关的 Canonical Rules JSON 文档解析与校验
 */

const net = require('net');

const RULE_TYPES = Object.freeze([
    'domain',
    'domain_suffix',
    'domain_keyword',
    'domain_wildcard',
    'domain_regex',
    'ip_cidr',
    'ip_cidr6',
    'source_ip_cidr',
    'source_ip_cidr6',
    'geoip',
    'ip_asn',
    'port',
    'source_port',
    'process_name',
    'process_path',
    'process_path_regex',
    'package_name',
    'user_agent',
    'url_regex',
]);

const RULE_TYPE_SET = new Set(RULE_TYPES);

const NO_RESOLVE_ELIGIBLE_TYPES = new Set([
    'ip_cidr',
    'ip_cidr6',
    'geoip',
    'ip_asn',
]);

class CanonicalError extends Error {
    constructor(message) {
        super(message);
        this.name = 'CanonicalError';
    }
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateDomain(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const domain = value.trim().toLowerCase();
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

/**
 * 向后兼容的域名后缀规范化：
 * 支持 URL 提取主机名，剥离前导通配符/点（+.*.）与尾随点/星号，再按域名标签校验。
 */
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

    domain = domain.replace(/^[+*.]+/, '').replace(/[.*]+$/, '');
    return validateDomain(domain);
}

function normalizeDomainWildcard(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const pattern = value.trim().toLowerCase();
    if (!pattern || pattern.length > 253) {
        return null;
    }
    if (!/[*?]/.test(pattern)) {
        return null;
    }
    if (pattern.includes('..') || pattern.startsWith('.') || pattern.endsWith('.')) {
        return null;
    }

    const labels = pattern.split('.');
    for (const label of labels) {
        if (!label || label.length > 63) {
            return null;
        }
        if (!/^[a-z0-9*?-]+$/.test(label)) {
            return null;
        }
        if (label.startsWith('-') || label.endsWith('-')) {
            return null;
        }
    }

    return pattern;
}

function normalizeIpCidr(value, version, options) {
    if (typeof value !== 'string') {
        return null;
    }

    const opts = options || {};
    const allowBareIp = Boolean(opts.allowBareIp);
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }

    const maxPrefix = version === 6 ? 128 : 32;
    const isValidIp = version === 6 ? net.isIPv6 : net.isIPv4;

    const slashIndex = trimmed.indexOf('/');
    if (slashIndex === -1) {
        if (!allowBareIp || !isValidIp(trimmed)) {
            return null;
        }
        return (version === 6 ? trimmed.toLowerCase() : trimmed) + '/' + maxPrefix;
    }

    if (trimmed.indexOf('/', slashIndex + 1) !== -1) {
        return null;
    }

    const ip = trimmed.slice(0, slashIndex);
    const prefixStr = trimmed.slice(slashIndex + 1);
    if (!isValidIp(ip) || !/^\d+$/.test(prefixStr)) {
        return null;
    }

    const prefix = Number(prefixStr);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) {
        return null;
    }

    const normalizedIp = version === 6 ? ip.toLowerCase() : ip;
    return normalizedIp + '/' + prefix;
}

function normalizeGeoIp(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const code = value.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) || code === 'PRIVATE') {
        return code;
    }
    return null;
}

function normalizeAsn(value) {
    if (typeof value !== 'string' && typeof value !== 'number') {
        return null;
    }

    const str = String(value).trim().replace(/^AS/i, '');
    if (!/^\d+$/.test(str)) {
        return null;
    }

    const num = Number(str);
    if (!Number.isInteger(num) || num < 1 || num > 4294967295) {
        return null;
    }

    return String(num);
}

function normalizePort(value) {
    if (typeof value !== 'string' && typeof value !== 'number') {
        return null;
    }

    const str = String(value).trim();
    if (/^\d+$/.test(str)) {
        const port = Number(str);
        if (Number.isInteger(port) && port >= 1 && port <= 65535) {
            return String(port);
        }
        return null;
    }

    const match = /^(\d+)\s*[-:]\s*(\d+)$/.exec(str);
    if (!match) {
        return null;
    }

    const start = Number(match[1]);
    const end = Number(match[2]);
    if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 1 ||
        end > 65535 ||
        start > end
    ) {
        return null;
    }

    return start === end ? String(start) : start + '-' + end;
}

function normalizeRegex(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const pattern = value.trim();
    if (!pattern) {
        return null;
    }

    try {
        new RegExp(pattern);
    } catch (error) {
        return null;
    }

    return pattern;
}

function normalizeTextPayload(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const text = value.trim();
    return text ? text : null;
}

function normalizePayloadByType(type, value) {
    switch (type) {
        case 'domain':
            return validateDomain(value);
        case 'domain_suffix':
            return normalizeDomain(value);
        case 'domain_keyword':
            return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;
        case 'domain_wildcard':
            return normalizeDomainWildcard(value);
        case 'domain_regex':
        case 'process_path_regex':
        case 'url_regex':
            return normalizeRegex(value);
        case 'ip_cidr':
        case 'source_ip_cidr':
            return normalizeIpCidr(value, 4, { allowBareIp: true });
        case 'ip_cidr6':
        case 'source_ip_cidr6':
            return normalizeIpCidr(value, 6, { allowBareIp: true });
        case 'geoip':
            return normalizeGeoIp(value);
        case 'ip_asn':
            return normalizeAsn(value);
        case 'port':
        case 'source_port':
            return normalizePort(value);
        case 'process_name':
        case 'process_path':
        case 'package_name':
        case 'user_agent':
            return normalizeTextPayload(value);
        default:
            return null;
    }
}

/**
 * 将 stream.list.json 中的原始条目归类为规范化条目。
 * 保持原有域名后缀归类语义，同时识别 IP CIDR 与中段域名通配符。
 */
function classifyStreamListEntry(raw) {
    if (typeof raw !== 'string') {
        return { dropped: true, raw: String(raw), reason: '非字符串条目' };
    }

    const trimmed = raw.trim();
    if (!trimmed) {
        return { dropped: true, raw: raw, reason: '空字符串' };
    }

    const ipv4 = normalizeIpCidr(trimmed, 4, { allowBareIp: true });
    if (ipv4) {
        return { dropped: false, entry: { type: 'ip_cidr', payload: ipv4, noResolve: false } };
    }

    const ipv6 = normalizeIpCidr(trimmed, 6, { allowBareIp: true });
    if (ipv6) {
        return { dropped: false, entry: { type: 'ip_cidr6', payload: ipv6, noResolve: false } };
    }

    if (trimmed.includes('://')) {
        const host = normalizeDomain(trimmed);
        if (host) {
            return { dropped: false, entry: { type: 'domain_suffix', payload: host, noResolve: false } };
        }
        return { dropped: true, raw: raw, reason: 'URL 主机名无效' };
    }

    const strippedLead = trimmed.toLowerCase().replace(/^[+*.]+/, '').replace(/[.*]+$/, '');
    const domain = validateDomain(strippedLead);
    if (domain) {
        return { dropped: false, entry: { type: 'domain_suffix', payload: domain, noResolve: false } };
    }

    const wildcard = normalizeDomainWildcard(trimmed);
    if (wildcard) {
        return { dropped: false, entry: { type: 'domain_wildcard', payload: wildcard, noResolve: false } };
    }

    return { dropped: true, raw: raw, reason: '域名或规则格式非法' };
}

function comparePayloads(type, a, b) {
    if (type === 'ip_asn') {
        return Number(a) - Number(b);
    }
    if (type === 'port' || type === 'source_port') {
        const aStart = Number(a.split('-')[0]);
        const bStart = Number(b.split('-')[0]);
        if (aStart !== bStart) {
            return aStart - bStart;
        }
    }
    if (a < b) {
        return -1;
    }
    if (a > b) {
        return 1;
    }
    return 0;
}

function sanitizeMetadata(metadata) {
    if (!isPlainObject(metadata)) {
        return {};
    }
    const clean = {};
    for (const key of Object.keys(metadata).sort()) {
        const value = metadata[key];
        if (value !== undefined) {
            clean[key] = value;
        }
    }
    return clean;
}

function normalizeTests(tests) {
    if (!isPlainObject(tests)) {
        return null;
    }
    const match = Array.isArray(tests.match)
        ? tests.match.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
        : [];
    const unmatch = Array.isArray(tests.unmatch)
        ? tests.unmatch.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
        : [];
    if (match.length === 0 && unmatch.length === 0) {
        return null;
    }
    return { match: match, unmatch: unmatch };
}

/**
 * 构建去重、排序且完全确定性的规范化规则集对象。
 */
function createCanonicalRuleSet(spec) {
    if (!isPlainObject(spec)) {
        throw new CanonicalError('规则集定义必须是对象');
    }
    if (typeof spec.name !== 'string' || !spec.name.trim()) {
        throw new CanonicalError('规则集缺少有效的 name');
    }
    if (typeof spec.baseName !== 'string' || !spec.baseName.trim()) {
        throw new CanonicalError('规则集缺少有效的 baseName');
    }

    const name = spec.name.trim();
    const baseName = spec.baseName.trim();
    const policy = typeof spec.policy === 'string' ? spec.policy.trim() : undefined;
    const rawEntries = Array.isArray(spec.entries) ? spec.entries : [];

    const buckets = new Map();
    const dropped = [];

    for (const rawEntry of rawEntries) {
        if (!isPlainObject(rawEntry) || typeof rawEntry.type !== 'string') {
            dropped.push({ type: null, raw: rawEntry, reason: '规则条目缺少 type' });
            continue;
        }

        const type = rawEntry.type.trim().toLowerCase();
        if (!RULE_TYPE_SET.has(type)) {
            dropped.push({ type: type, raw: rawEntry.payload, reason: '不支持的规范化规则类型: ' + type });
            continue;
        }

        const normalized = normalizePayloadByType(type, rawEntry.payload);
        if (!normalized) {
            dropped.push({ type: type, raw: rawEntry.payload, reason: '规则值格式非法' });
            continue;
        }

        const noResolve = Boolean(rawEntry.noResolve) && NO_RESOLVE_ELIGIBLE_TYPES.has(type);
        const bucketKey = type + '|' + (noResolve ? '1' : '0');
        if (!buckets.has(bucketKey)) {
            buckets.set(bucketKey, { type: type, noResolve: noResolve, values: new Set() });
        }
        buckets.get(bucketKey).values.add(normalized);
    }

    const sortedBuckets = Array.from(buckets.values()).sort((a, b) => {
        const typeOrder = RULE_TYPES.indexOf(a.type) - RULE_TYPES.indexOf(b.type);
        if (typeOrder !== 0) {
            return typeOrder;
        }
        return Number(a.noResolve) - Number(b.noResolve);
    });

    const grouped = [];
    const byType = {};
    let totalCount = 0;

    for (const bucket of sortedBuckets) {
        const payloads = Array.from(bucket.values).sort((a, b) => comparePayloads(bucket.type, a, b));
        grouped.push({
            type: bucket.type,
            noResolve: bucket.noResolve,
            payloads: payloads,
        });
        if (!byType[bucket.type]) {
            byType[bucket.type] = [];
        }
        for (const item of payloads) {
            if (!byType[bucket.type].includes(item)) {
                byType[bucket.type].push(item);
            }
        }
        totalCount += payloads.length;
    }

    return {
        name: name,
        baseName: baseName,
        policy: policy,
        metadata: sanitizeMetadata(spec.metadata),
        tests: normalizeTests(spec.tests),
        buckets: grouped,
        byType: byType,
        totalCount: totalCount,
        dropped: dropped,
    };
}

/**
 * 将 stream.list.json 扁平值列表转为规范化规则集。
 */
function buildCanonicalFromStreamValues(opts) {
    const entries = [];
    const dropped = [];

    for (const raw of opts.values || []) {
        const result = classifyStreamListEntry(raw);
        if (result.dropped) {
            dropped.push(result);
        } else {
            entries.push(result.entry);
        }
    }

    const ruleSet = createCanonicalRuleSet({
        name: opts.name,
        baseName: opts.baseName,
        policy: opts.policy,
        metadata: opts.metadata,
        tests: opts.tests,
        entries: entries,
    });

    if (dropped.length > 0) {
        ruleSet.dropped = dropped.concat(ruleSet.dropped);
    }
    return ruleSet;
}

function slugifyBaseName(name) {
    return String(name)
        .replace(/\?/g, 'misc')
        .toLowerCase()
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-.]+|[-.]+$/g, '');
}

function normalizeRuleTypeAlias(type) {
    if (typeof type !== 'string') {
        return '';
    }
    const normalized = type.trim().toLowerCase().replace(/-/g, '_');
    if (normalized === 'asn') {
        return 'ip_asn';
    }
    if (normalized === 'ipv6_cidr') {
        return 'ip_cidr6';
    }
    if (normalized === 'dst_port' || normalized === 'dest_port') {
        return 'port';
    }
    if (normalized === 'src_port') {
        return 'source_port';
    }
    if (normalized === 'src_ip' || normalized === 'src_ip_cidr') {
        return 'source_ip_cidr';
    }
    return normalized;
}

function extractPayloads(ruleObj, where) {
    const raw = ruleObj.payload !== undefined ? ruleObj.payload : ruleObj.values;
    if (raw === undefined || raw === null) {
        throw new CanonicalError(where + ' 缺少 payload');
    }
    const list = Array.isArray(raw) ? raw : [raw];
    if (list.length === 0) {
        throw new CanonicalError(where + '.payload 不能为空数组');
    }
    return list;
}

/**
 * 解析客户端无关的 Canonical Rules JSON 文档。
 * 支持两种形态：
 * 1. 多规则集形态: { rules: [{ name, type, payload, policy, no_resolve, metadata, tests }] }
 * 2. 单规则集形态: { name, policy, metadata, tests, rules: [{ type, payload, no_resolve }] }
 */
function parseCanonicalDocument(raw, origin) {
    if (!isPlainObject(raw)) {
        throw new CanonicalError('规范化规则文件顶层必须是 JSON 对象: ' + origin);
    }
    if (!Array.isArray(raw.rules) || raw.rules.length === 0) {
        throw new CanonicalError('规范化规则文件缺少非空 rules 数组: ' + origin);
    }

    const isSingleRuleSetDoc = typeof raw.name === 'string' && raw.name.trim() !== '';

    if (isSingleRuleSetDoc) {
        const docName = raw.name.trim();
        const baseName = slugifyBaseName(raw.baseName || docName);
        if (!baseName) {
            throw new CanonicalError('无法从规则集名称生成文件名: ' + docName);
        }

        const entries = [];
        raw.rules.forEach((rule, index) => {
            const where = 'rules[' + index + ']';
            if (!isPlainObject(rule)) {
                throw new CanonicalError(where + ' 必须是对象');
            }
            const type = normalizeRuleTypeAlias(rule.type);
            if (!RULE_TYPE_SET.has(type)) {
                throw new CanonicalError(where + '.type 不受支持: ' + rule.type);
            }
            const noResolve = Boolean(rule.no_resolve ?? rule.noResolve);
            for (const payload of extractPayloads(rule, where)) {
                entries.push({ type: type, payload: payload, noResolve: noResolve });
            }
        });

        const ruleSet = createCanonicalRuleSet({
            name: docName,
            baseName: baseName,
            policy: typeof raw.policy === 'string' ? raw.policy : undefined,
            metadata: raw.metadata,
            tests: raw.tests,
            entries: entries,
        });

        if (ruleSet.dropped.length > 0) {
            const first = ruleSet.dropped[0];
            throw new CanonicalError('规则集 "' + docName + '" 包含非法规则条目 (' + first.raw + '): ' + first.reason);
        }

        return [ruleSet];
    }

    const grouped = new Map();
    raw.rules.forEach((rule, index) => {
        const where = 'rules[' + index + ']';
        if (!isPlainObject(rule)) {
            throw new CanonicalError(where + ' 必须是对象');
        }
        if (typeof rule.name !== 'string' || !rule.name.trim()) {
            throw new CanonicalError(where + '.name 必须是非空字符串');
        }
        const name = rule.name.trim();
        const baseName = slugifyBaseName(rule.baseName || name);
        if (!baseName) {
            throw new CanonicalError(where + '.name 无法生成合法文件名: ' + name);
        }

        const type = normalizeRuleTypeAlias(rule.type);
        if (!RULE_TYPE_SET.has(type)) {
            throw new CanonicalError(where + '.type 不受支持: ' + rule.type);
        }

        if (!grouped.has(baseName)) {
            grouped.set(baseName, {
                name: name,
                baseName: baseName,
                policy: typeof rule.policy === 'string' ? rule.policy : undefined,
                metadata: isPlainObject(rule.metadata) ? rule.metadata : raw.metadata,
                tests: isPlainObject(rule.tests) ? rule.tests : null,
                entries: [],
            });
        } else {
            const target = grouped.get(baseName);
            if (target.name !== name) {
                throw new CanonicalError(
                    where + '.name "' + name + '" 与 "' + target.name + '" 生成了相同的输出文件名 "' + baseName + '"'
                );
            }
            if (typeof rule.policy === 'string' && target.policy === undefined) {
                target.policy = rule.policy;
            }
            if (isPlainObject(rule.tests)) {
                if (!target.tests) {
                    target.tests = { match: [], unmatch: [] };
                }
                if (Array.isArray(rule.tests.match)) {
                    target.tests.match.push(...rule.tests.match);
                }
                if (Array.isArray(rule.tests.unmatch)) {
                    target.tests.unmatch.push(...rule.tests.unmatch);
                }
            }
        }

        const noResolve = Boolean(rule.no_resolve ?? rule.noResolve);
        const bucket = grouped.get(baseName);
        for (const payload of extractPayloads(rule, where)) {
            bucket.entries.push({ type: type, payload: payload, noResolve: noResolve });
        }
    });

    const ruleSets = [];
    for (const spec of grouped.values()) {
        const ruleSet = createCanonicalRuleSet(spec);
        if (ruleSet.dropped.length > 0) {
            const first = ruleSet.dropped[0];
            throw new CanonicalError('规则集 "' + spec.name + '" 包含非法规则条目 (' + first.raw + '): ' + first.reason);
        }
        ruleSets.push(ruleSet);
    }

    return ruleSets;
}

module.exports = {
    RULE_TYPES: RULE_TYPES,
    RULE_TYPE_SET: RULE_TYPE_SET,
    NO_RESOLVE_ELIGIBLE_TYPES: NO_RESOLVE_ELIGIBLE_TYPES,
    CanonicalError: CanonicalError,
    isPlainObject: isPlainObject,
    validateDomain: validateDomain,
    normalizeDomain: normalizeDomain,
    normalizeDomainWildcard: normalizeDomainWildcard,
    normalizeIpCidr: normalizeIpCidr,
    normalizeGeoIp: normalizeGeoIp,
    normalizeAsn: normalizeAsn,
    normalizePort: normalizePort,
    normalizeRegex: normalizeRegex,
    normalizeTextPayload: normalizeTextPayload,
    classifyStreamListEntry: classifyStreamListEntry,
    createCanonicalRuleSet: createCanonicalRuleSet,
    buildCanonicalFromStreamValues: buildCanonicalFromStreamValues,
    parseCanonicalDocument: parseCanonicalDocument,
    slugifyBaseName: slugifyBaseName,
};
