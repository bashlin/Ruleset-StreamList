'use strict';

/**
 * 跨端语义回归测试匹配器。
 *
 * 直接解析各客户端实际生成的规则文件文本，按各客户端文档定义的真实匹配语义执行命中/不命中校验，
 * 用于捕获域名后缀、根域名、通配符等高风险语义偏差。
 */

function normalizeHost(host) {
    return String(host || '')
        .trim()
        .toLowerCase()
        .replace(/\.+$/, '');
}

function unquoteYamlSingle(raw) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
        return trimmed.slice(1, -1).replace(/''/g, "'");
    }
    if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
        return trimmed.slice(1, -1);
    }
    return trimmed;
}

function parseYamlPayloadLines(yamlText) {
    const items = [];
    const lines = String(yamlText || '').split(/\r?\n/);
    let inPayload = false;

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) {
            continue;
        }
        if (/^payload\s*:\s*\[\s*\]\s*$/.test(trimmed)) {
            return [];
        }
        if (/^payload\s*:\s*$/.test(trimmed)) {
            inPayload = true;
            continue;
        }
        if (inPayload) {
            const match = /^-\s+(.+)$/.exec(trimmed);
            if (match) {
                items.push(unquoteYamlSingle(match[1]));
            }
        }
    }

    return items;
}

function matchSuffix(host, suffix) {
    return host === suffix || host.endsWith('.' + suffix);
}

function wildcardToRegex(pattern) {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp('^' + escaped + '$');
}

function matchMihomoDomainEntry(entry, host) {
    const pattern = String(entry || '').trim().toLowerCase();
    if (!pattern) {
        return false;
    }

    if (pattern.startsWith('+.')) {
        const base = pattern.slice(2);
        return matchSuffix(host, base);
    }

    // 仅前导点表示严格子域名匹配，不包含根域名本身
    if (pattern.startsWith('.')) {
        const base = pattern.slice(1);
        return host.endsWith('.' + base);
    }

    if (!pattern.includes('*') && !pattern.includes('+')) {
        return host === pattern;
    }

    const pLabels = pattern.split('.');
    const hLabels = host.split('.');
    if (pLabels.length !== hLabels.length) {
        return false;
    }
    for (let i = 0; i < pLabels.length; i++) {
        if (pLabels[i] === '*' || pLabels[i] === '+') {
            if (!hLabels[i]) {
                return false;
            }
        } else if (pLabels[i] !== hLabels[i]) {
            return false;
        }
    }
    return true;
}

function matchSingBoxJson(jsonText, rawHost) {
    const host = normalizeHost(rawHost);
    const doc = JSON.parse(jsonText);
    const rules = Array.isArray(doc.rules) ? doc.rules : [];

    for (const rule of rules) {
        if (Array.isArray(rule.domain) && rule.domain.includes(host)) {
            return true;
        }
        if (Array.isArray(rule.domain_suffix) && rule.domain_suffix.some((d) => matchSuffix(host, d))) {
            return true;
        }
        if (Array.isArray(rule.domain_keyword) && rule.domain_keyword.some((kw) => host.includes(kw))) {
            return true;
        }
        if (
            Array.isArray(rule.domain_regex) &&
            rule.domain_regex.some((re) => new RegExp(re).test(host))
        ) {
            return true;
        }
    }

    return false;
}

function matchMihomoClassical(yamlText, rawHost) {
    const host = normalizeHost(rawHost);
    const entries = parseYamlPayloadLines(yamlText);

    for (const entry of entries) {
        const parts = entry.split(',');
        if (parts.length < 2) {
            continue;
        }
        const type = parts[0].trim().toUpperCase();
        const value = parts[1].trim();
        const lower = value.toLowerCase();

        if (type === 'DOMAIN' && host === lower) {
            return true;
        }
        if (type === 'DOMAIN-SUFFIX' && matchSuffix(host, lower)) {
            return true;
        }
        if (type === 'DOMAIN-KEYWORD' && host.includes(lower)) {
            return true;
        }
        if (type === 'DOMAIN-WILDCARD' && wildcardToRegex(lower).test(host)) {
            return true;
        }
        if (type === 'DOMAIN-REGEX' && new RegExp(value).test(host)) {
            return true;
        }
    }

    return false;
}

function matchMihomoDomain(yamlText, rawHost) {
    const host = normalizeHost(rawHost);
    const entries = parseYamlPayloadLines(yamlText);
    return entries.some((entry) => matchMihomoDomainEntry(entry, host));
}

function matchSurgeRuleSet(listText, rawHost) {
    const host = normalizeHost(rawHost);
    const lines = String(listText || '').split(/\r?\n/);

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) {
            continue;
        }
        const parts = line.split(',');
        if (parts.length < 2) {
            continue;
        }
        const type = parts[0].trim().toUpperCase();
        const value = parts[1].trim().toLowerCase();

        if (type === 'DOMAIN' && host === value) {
            return true;
        }
        if (type === 'DOMAIN-SUFFIX' && matchSuffix(host, value)) {
            return true;
        }
        if (type === 'DOMAIN-KEYWORD' && host.includes(value)) {
            return true;
        }
        if (type === 'DOMAIN-WILDCARD' && wildcardToRegex(value).test(host)) {
            return true;
        }
    }

    return false;
}

function matchSurgeDomainSet(txtText, rawHost) {
    const host = normalizeHost(rawHost);
    const lines = String(txtText || '').split(/\r?\n/);

    for (const rawLine of lines) {
        const line = rawLine.trim().toLowerCase();
        if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) {
            continue;
        }
        // Surge DOMAIN-SET 中前导点匹配根域名及其所有子域名
        if (line.startsWith('.')) {
            if (matchSuffix(host, line.slice(1))) {
                return true;
            }
        } else if (host === line) {
            return true;
        }
    }

    return false;
}

function matchQuantumultX(listText, rawHost) {
    const host = normalizeHost(rawHost);
    const lines = String(listText || '').split(/\r?\n/);

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';')) {
            continue;
        }
        const parts = line.split(',');
        if (parts.length < 2) {
            continue;
        }
        const type = parts[0].trim().toUpperCase();
        const value = parts[1].trim().toLowerCase();

        if (type === 'HOST' && host === value) {
            return true;
        }
        if (type === 'HOST-SUFFIX' && matchSuffix(host, value)) {
            return true;
        }
        if (type === 'HOST-KEYWORD' && host.includes(value)) {
            return true;
        }
        if (type === 'HOST-WILDCARD' && wildcardToRegex(value).test(host)) {
            return true;
        }
    }

    return false;
}

function getMatcherForFile(fileEntry) {
    if (fileEntry.target === 'sing-box') {
        return matchSingBoxJson;
    }
    if (fileEntry.target === 'mihomo' && fileEntry.format === 'classical') {
        return matchMihomoClassical;
    }
    if (fileEntry.target === 'mihomo' && fileEntry.format === 'domain') {
        return matchMihomoDomain;
    }
    if (fileEntry.target === 'surge' && fileEntry.format === 'rule-set') {
        return matchSurgeRuleSet;
    }
    if (fileEntry.target === 'surge' && fileEntry.format === 'domain-set') {
        return matchSurgeDomainSet;
    }
    if (fileEntry.target === 'quantumult-x') {
        return matchQuantumultX;
    }
    return null;
}

const DOMAIN_CAPABLE_SKIP_TYPES = new Set([
    'domain',
    'domain_suffix',
    'domain_keyword',
    'domain_wildcard',
    'domain_regex',
]);

/**
 * 按 { match: [...], unmatch: [...] } 样例验证生成的所有域匹配文件。
 */
function verifyRuleSetSamples(generatedFiles, tests) {
    if (!tests || (!Array.isArray(tests.match) && !Array.isArray(tests.unmatch))) {
        return { passed: true, failures: [], checkedFormats: [], skippedFormats: [] };
    }

    const matchSamples = Array.isArray(tests.match) ? tests.match : [];
    const unmatchSamples = Array.isArray(tests.unmatch) ? tests.unmatch : [];
    const failures = [];
    const checkedFormats = [];
    const skippedFormats = [];

    for (const fileEntry of generatedFiles) {
        const matcher = getMatcherForFile(fileEntry);
        if (!matcher) {
            continue;
        }

        const formatId = fileEntry.target + '/' + fileEntry.format;
        const skippedDomainTypes = (fileEntry.skipped || []).filter((item) => DOMAIN_CAPABLE_SKIP_TYPES.has(item.type));

        if (skippedDomainTypes.length > 0) {
            skippedFormats.push({
                format: formatId,
                reason: '该格式跳过了部分域名规则类型: ' + skippedDomainTypes.map((s) => s.type).join(', '),
            });
        } else {
            checkedFormats.push(formatId);
            for (const host of matchSamples) {
                if (!matcher(fileEntry.content, host)) {
                    failures.push({
                        format: formatId,
                        expected: 'match',
                        sample: host,
                    });
                }
            }
        }

        for (const host of unmatchSamples) {
            if (matcher(fileEntry.content, host)) {
                failures.push({
                    format: formatId,
                    expected: 'unmatch',
                    sample: host,
                });
            }
        }
    }

    return {
        passed: failures.length === 0,
        failures: failures,
        checkedFormats: checkedFormats,
        skippedFormats: skippedFormats,
    };
}

module.exports = {
    matchSingBoxJson: matchSingBoxJson,
    matchMihomoClassical: matchMihomoClassical,
    matchMihomoDomain: matchMihomoDomain,
    matchSurgeRuleSet: matchSurgeRuleSet,
    matchSurgeDomainSet: matchSurgeDomainSet,
    matchQuantumultX: matchQuantumultX,
    verifyRuleSetSamples: verifyRuleSetSamples,
};
