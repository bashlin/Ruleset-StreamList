'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const { canonical, converters, compiler, matcher, writeConvertedRuleSets, loadConfig } = require('../lib/ruleset');

const REPO_ROOT = path.resolve(__dirname, '..');

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix || 'ruleset-test-'));
}

function cleanupDir(dir) {
    fs.rmSync(dir, { recursive: true, force: true });
}

/* ------------------------------------------------------------------ */
/* 1. Canonical 校验与规范化                                            */
/* ------------------------------------------------------------------ */

test('canonical validators normalize valid inputs and reject invalid ones', () => {
    assert.equal(canonical.validateDomain('Example.COM'), 'example.com');
    assert.equal(canonical.validateDomain('-bad.com'), null);
    assert.equal(canonical.validateDomain('a..b.com'), null);

    assert.equal(canonical.normalizeDomain('https://API.Example.com/path'), 'api.example.com');
    assert.equal(canonical.normalizeDomain('*.Google.COM.'), 'google.com');
    assert.equal(canonical.normalizeDomain('+.YouTube.com'), 'youtube.com');

    assert.equal(canonical.normalizeDomainWildcard('Video-*.Example.COM'), 'video-*.example.com');
    assert.equal(canonical.normalizeDomainWildcard('example.com'), null);
    assert.equal(canonical.normalizeDomainWildcard('a..*.example.com'), null);

    assert.equal(canonical.normalizeIpCidr('192.168.1.0/24', 4), '192.168.1.0/24');
    assert.equal(canonical.normalizeIpCidr('192.168.1.1', 4, { allowBareIp: true }), '192.168.1.1/32');
    assert.equal(canonical.normalizeIpCidr('192.168.1.0/33', 4), null);
    assert.equal(canonical.normalizeIpCidr('2001:DB8::/32', 6), '2001:db8::/32');
    assert.equal(canonical.normalizeIpCidr('2001:db8::1', 6, { allowBareIp: true }), '2001:db8::1/128');
    assert.equal(canonical.normalizeIpCidr('2001:db8::/129', 6), null);

    assert.equal(canonical.normalizeGeoIp('cn'), 'CN');
    assert.equal(canonical.normalizeGeoIp('private'), 'PRIVATE');
    assert.equal(canonical.normalizeGeoIp('CHN'), null);

    assert.equal(canonical.normalizeAsn('AS13335'), '13335');
    assert.equal(canonical.normalizeAsn('15169'), '15169');
    assert.equal(canonical.normalizeAsn('0'), null);
    assert.equal(canonical.normalizeAsn('4294967296'), null);

    assert.equal(canonical.normalizePort(443), '443');
    assert.equal(canonical.normalizePort('8000-8080'), '8000-8080');
    assert.equal(canonical.normalizePort('8080:8090'), '8080-8090');
    assert.equal(canonical.normalizePort('9000-8000'), null);
    assert.equal(canonical.normalizePort('70000'), null);

    assert.equal(canonical.normalizeRegex('^api-[0-9]+\\.example\\.com$'), '^api-[0-9]+\\.example\\.com$');
    assert.equal(canonical.normalizeRegex('[invalid('), null);
});

test('buildCanonicalFromStreamValues classifies domains, wildcards, and IPs deterministically', () => {
    const rs = canonical.buildCanonicalFromStreamValues({
        name: 'Mixed Stream',
        baseName: 'mixed-stream',
        values: [
            'B.example.com',
            '*.a.example.com',
            'https://sub.c.example.com/watch',
            'video-*.cdn.example.com',
            '10.0.0.0/8',
            '2001:DB8::/32',
            'invalid..domain',
            'b.example.com',
        ],
    });

    assert.deepEqual(rs.byType.domain_suffix, ['a.example.com', 'b.example.com', 'sub.c.example.com']);
    assert.deepEqual(rs.byType.domain_wildcard, ['video-*.cdn.example.com']);
    assert.deepEqual(rs.byType.ip_cidr, ['10.0.0.0/8']);
    assert.deepEqual(rs.byType.ip_cidr6, ['2001:db8::/32']);
    assert.equal(rs.dropped.length, 1);
    assert.equal(rs.totalCount, 6);
});

/* ------------------------------------------------------------------ */
/* 2. 四客户端语义转换与高风险边界                                      */
/* ------------------------------------------------------------------ */

test('four-client converters handle all rule types and explicitly report skipped incompatibilities', () => {
    const ruleSet = canonical.createCanonicalRuleSet({
        name: 'Comprehensive',
        baseName: 'comprehensive',
        policy: 'stream-proxy',
        entries: [
            { type: 'domain', payload: 'exact.example.com' },
            { type: 'domain_suffix', payload: 'example.com' },
            { type: 'domain_keyword', payload: 'kwtest' },
            { type: 'domain_wildcard', payload: '*.wildcard.example' },
            { type: 'domain_wildcard', payload: 'video-*.partial.example' },
            { type: 'domain_regex', payload: '^edge-[0-9]+\\.example\\.net$' },
            { type: 'ip_cidr', payload: '1.1.1.0/24', noResolve: true },
            { type: 'ip_cidr6', payload: '2001:db8::/32', noResolve: true },
            { type: 'source_ip_cidr', payload: '192.168.1.10/32' },
            { type: 'geoip', payload: 'hk', noResolve: true },
            { type: 'ip_asn', payload: 'AS13335', noResolve: true },
            { type: 'port', payload: '443' },
            { type: 'port', payload: '8000-8080' },
            { type: 'source_port', payload: '10000-10010' },
            { type: 'process_name', payload: 'curl' },
            { type: 'process_path', payload: '/usr/bin/curl' },
            { type: 'package_name', payload: 'com.example.app' },
            { type: 'user_agent', payload: 'CustomAgent/*' },
            { type: 'url_regex', payload: '^https://example\\.com/video/.*' },
        ],
    });

    // 1. sing-box
    const sb = converters.convertSingBox(ruleSet, { version: 3 });
    const sbJson = JSON.parse(sb.files[0].content);
    assert.equal(sbJson.version, 3);
    assert.deepEqual(sbJson.rules[0].domain, ['exact.example.com']);
    assert.deepEqual(sbJson.rules[0].domain_suffix, ['example.com']);
    assert.deepEqual(sbJson.rules[0].domain_keyword, ['kwtest']);
    assert.deepEqual(sbJson.rules[0].domain_regex, ['^edge-[0-9]+\\.example\\.net$']);
    assert.deepEqual(sbJson.rules[0].ip_cidr, ['1.1.1.0/24', '2001:db8::/32']);
    assert.deepEqual(sbJson.rules[0].source_ip_cidr, ['192.168.1.10/32']);
    assert.deepEqual(sbJson.rules[0].port, [443]);
    assert.deepEqual(sbJson.rules[0].port_range, ['8000:8080']);
    assert.deepEqual(sbJson.rules[0].source_port_range, ['10000:10010']);
    assert.deepEqual(sbJson.rules[0].process_name, ['curl']);
    assert.deepEqual(sbJson.rules[0].process_path, ['/usr/bin/curl']);
    assert.deepEqual(sbJson.rules[0].package_name, ['com.example.app']);
    const sbSkippedTypes = sb.skipped.map((s) => s.type).sort();
    assert.deepEqual(sbSkippedTypes, ['domain_wildcard', 'geoip', 'ip_asn', 'url_regex', 'user_agent']);
    assert.match(sb.skipped.find((s) => s.type === 'url_regex').reason, /不等价/);

    // 2. Mihomo (classical, domain, ipcidr)
    const mh = converters.convertMihomo(ruleSet, { behaviors: ['classical', 'domain', 'ipcidr'] });
    const mhClassical = mh.files.find((f) => f.format === 'classical');
    const mhDomain = mh.files.find((f) => f.format === 'domain');
    const mhIpcidr = mh.files.find((f) => f.format === 'ipcidr');

    assert.ok(mhClassical.content.includes("'DOMAIN,exact.example.com'"));
    assert.ok(mhClassical.content.includes("'DOMAIN-SUFFIX,example.com'"));
    assert.ok(mhClassical.content.includes("'DOMAIN-KEYWORD,kwtest'"));
    assert.ok(mhClassical.content.includes("'DOMAIN-WILDCARD,*.wildcard.example'"));
    assert.ok(mhClassical.content.includes("'DOMAIN-REGEX,^edge-[0-9]+\\.example\\.net$'"));
    assert.ok(mhClassical.content.includes("'IP-CIDR,1.1.1.0/24,no-resolve'"));
    assert.ok(mhClassical.content.includes("'IP-CIDR6,2001:db8::/32,no-resolve'"));
    assert.ok(mhClassical.content.includes("'SRC-IP-CIDR,192.168.1.10/32'"));
    assert.ok(mhClassical.content.includes("'GEOIP,HK,no-resolve'"));
    assert.ok(mhClassical.content.includes("'IP-ASN,13335,no-resolve'"));
    assert.ok(mhClassical.content.includes("'DST-PORT,8000-8080'"));
    assert.ok(mhClassical.content.includes("'SRC-PORT,10000-10010'"));
    assert.ok(mhClassical.content.includes("'PROCESS-NAME,curl'"));
    assert.ok(mhClassical.content.includes("'PROCESS-PATH,/usr/bin/curl'"));

    // Mihomo Domain: MUST use +.example.com for domain_suffix, exact for domain, skip partial-label wildcard
    assert.ok(mhDomain.content.includes("'exact.example.com'"));
    assert.ok(mhDomain.content.includes("'+.example.com'"));
    assert.ok(!mhDomain.content.includes("'.example.com'\n"));
    assert.ok(mhDomain.content.includes("'*.wildcard.example'"));
    assert.ok(!mhDomain.content.includes('video-*.partial.example'));
    assert.ok(mhDomain.skipped.some((s) => s.type === 'domain_wildcard' && s.count === 1));

    // Mihomo IPCIDR
    assert.ok(mhIpcidr.content.includes("'1.1.1.0/24'"));
    assert.ok(mhIpcidr.content.includes("'2001:db8::/32'"));

    // Mihomo target-level skipped: unsupported by all behaviors
    assert.deepEqual(
        mh.skipped.map((s) => s.type).sort(),
        ['package_name', 'url_regex', 'user_agent']
    );

    // 3. Surge (rule-set & domain-set)
    const sg = converters.convertSurge(ruleSet, { formats: ['rule-set', 'domain-set'] });
    const sgRuleSet = sg.files.find((f) => f.format === 'rule-set');
    const sgDomainSet = sg.files.find((f) => f.format === 'domain-set');

    assert.ok(sgRuleSet.content.includes('DOMAIN,exact.example.com\n'));
    assert.ok(sgRuleSet.content.includes('DOMAIN-SUFFIX,example.com\n'));
    assert.ok(sgRuleSet.content.includes('IP-CIDR,1.1.1.0/24,no-resolve\n'));
    assert.ok(sgRuleSet.content.includes('IP-CIDR6,2001:db8::/32,no-resolve\n'));
    assert.ok(sgRuleSet.content.includes('SRC-IP,192.168.1.10/32\n'));
    assert.ok(sgRuleSet.content.includes('DEST-PORT,8000-8080\n'));
    assert.ok(sgRuleSet.content.includes('GEOIP,HK,no-resolve\n'));
    assert.ok(sgRuleSet.content.includes('IP-ASN,13335,no-resolve\n'));
    assert.ok(sgRuleSet.content.includes('USER-AGENT,CustomAgent/*\n'));
    assert.ok(sgRuleSet.content.includes('URL-REGEX,^https://example\\.com/video/.*\n'));
    // Surge RULE-SET must NOT include policy column
    assert.ok(!sgRuleSet.content.includes('stream-proxy'));

    // Surge DOMAIN-SET: no # comments, leading dot for domain_suffix, plain for exact domain
    assert.equal(sgDomainSet.content, 'exact.example.com\n.example.com\n');
    assert.deepEqual(
        sg.skipped.map((s) => s.type).sort(),
        ['domain_regex', 'package_name', 'process_path']
    );

    // 4. Quantumult X
    const qx = converters.convertQuantumultX(ruleSet, { policy: 'proxy' });
    const qxList = qx.files[0].content;
    assert.ok(qxList.includes('HOST,exact.example.com,stream-proxy\n'));
    assert.ok(qxList.includes('HOST-SUFFIX,example.com,stream-proxy\n'));
    assert.ok(qxList.includes('HOST-KEYWORD,kwtest,stream-proxy\n'));
    assert.ok(qxList.includes('HOST-WILDCARD,*.wildcard.example,stream-proxy\n'));
    assert.ok(qxList.includes('USER-AGENT,CustomAgent/*,stream-proxy\n'));
    assert.ok(qxList.includes('IP-CIDR,1.1.1.0/24,stream-proxy\n'));
    assert.ok(qxList.includes('IP6-CIDR,2001:db8::/32,stream-proxy\n'));
    assert.ok(qxList.includes('GEOIP,HK,stream-proxy\n'));
    assert.ok(qxList.includes('IP-ASN,13335,stream-proxy\n'));
    assert.ok(!qxList.includes('IP-CIDR6'));
});

/* ------------------------------------------------------------------ */
/* 3. 跨端语义回归测试                                                  */
/* ------------------------------------------------------------------ */

test('semantic matcher verifies apex, subdomain, and negative suffix collisions across all 4 clients', () => {
    const ruleSet = canonical.createCanonicalRuleSet({
        name: 'Semantic',
        baseName: 'semantic',
        entries: [
            { type: 'domain', payload: 'exact.only.org' },
            { type: 'domain_suffix', payload: 'example.com' },
        ],
        tests: {
            match: ['example.com', 'www.example.com', 'a.b.example.com', 'exact.only.org'],
            unmatch: ['notexample.com', 'example.com.cn', 'sub.exact.only.org', 'only.org'],
        },
    });

    const converted = converters.convertRuleSet(ruleSet, {
        'sing-box': { enabled: true, version: 3 },
        mihomo: { enabled: true, behaviors: ['classical', 'domain'], emitEmptyIpcidr: false },
        surge: { enabled: true, formats: ['rule-set', 'domain-set'] },
        'quantumult-x': { enabled: true, policy: 'proxy' },
    });

    const allFiles = Object.values(converted).flatMap((res) => res.files);
    const verification = matcher.verifyRuleSetSamples(allFiles, ruleSet.tests);
    assert.equal(verification.passed, true, JSON.stringify(verification.failures));
    assert.equal(verification.checkedFormats.length, 6);

    // Explicitly demonstrate that Mihomo Domain ".example.com" (without +) fails apex match
    assert.equal(matcher.matchMihomoDomain("payload:\n  - '.example.com'\n", 'example.com'), false);
    assert.equal(matcher.matchMihomoDomain("payload:\n  - '+.example.com'\n", 'example.com'), true);
});

/* ------------------------------------------------------------------ */
/* 4. 输出流水线、确定性报告、清理与二进制桩测试                        */
/* ------------------------------------------------------------------ */

test('writeConvertedRuleSets is deterministic, cleans stale files, and handles mock binary compilers', () => {
    const tmpDir = makeTempDir('ruleset-pipeline-');
    try {
        const binDir = path.join(tmpDir, 'bin');
        const outDir = path.join(tmpDir, 'out');
        fs.mkdirSync(binDir, { recursive: true });
        fs.mkdirSync(path.join(outDir, 'stale-dir'), { recursive: true });
        fs.writeFileSync(path.join(outDir, 'stale-dir', 'old.txt'), 'stale\n', 'utf8');
        fs.writeFileSync(path.join(outDir, 'old-root.json'), '{}\n', 'utf8');

        const mockSingBox = path.join(binDir, 'sing-box');
        const mockMihomo = path.join(binDir, 'mihomo');
        fs.writeFileSync(
            mockSingBox,
            [
                '#!/bin/sh',
                'if [ "$1" = "version" ]; then echo "sing-box version 1.11.0"; exit 0; fi',
                'if [ "$1" = "rule-set" ] && [ "$2" = "compile" ] && [ "$3" = "--output" ]; then',
                '  printf "SRS:%s" "$5" > "$4"',
                '  exit 0',
                'fi',
                'exit 1',
            ].join('\n') + '\n',
            { mode: 0o755 }
        );
        fs.writeFileSync(
            mockMihomo,
            [
                '#!/bin/sh',
                'if [ "$1" = "-v" ]; then echo "Mihomo Meta v1.19.0"; exit 0; fi',
                'if [ "$1" = "convert-ruleset" ]; then',
                '  printf "MRS:%s:%s:%s" "$2" "$3" "$4" > "$5"',
                '  exit 0',
                'fi',
                'exit 1',
            ].join('\n') + '\n',
            { mode: 0o755 }
        );

        const cfg = loadConfig(path.join(REPO_ROOT, 'config.json'));
        const ruleSet = canonical.buildCanonicalFromStreamValues({
            name: 'Demo Media',
            baseName: 'demo-media',
            values: ['example.com', '10.0.0.0/8'],
        });

        const run1 = writeConvertedRuleSets(outDir, [ruleSet], cfg, {
            binary: 'always',
            compilerOverrides: { singBoxBin: mockSingBox, mihomoBin: mockMihomo },
        });

        assert.equal(fs.existsSync(path.join(outDir, 'stale-dir')), false);
        assert.equal(fs.existsSync(path.join(outDir, 'old-root.json')), false);
        assert.ok(run1.removedFiles.includes('old-root.json'));
        assert.ok(run1.removedFiles.includes('stale-dir/old.txt'));

        // Verify mock binaries were invoked with exact arguments
        const srsContent = fs.readFileSync(path.join(outDir, 'sing-box', 'demo-media.srs'), 'utf8');
        assert.equal(srsContent, 'SRS:' + path.join(outDir, 'sing-box', 'demo-media.json'));

        const mrsDomain = fs.readFileSync(path.join(outDir, 'mihomo', 'domain', 'demo-media.mrs'), 'utf8');
        assert.equal(mrsDomain, 'MRS:domain:yaml:' + path.join(outDir, 'mihomo', 'domain', 'demo-media.yaml'));

        const mrsIp = fs.readFileSync(path.join(outDir, 'mihomo', 'ipcidr', 'demo-media.mrs'), 'utf8');
        assert.equal(mrsIp, 'MRS:ipcidr:yaml:' + path.join(outDir, 'mihomo', 'ipcidr', 'demo-media.yaml'));

        // Legacy root JSON exists
        assert.ok(fs.existsSync(path.join(outDir, 'demo-media.json')));

        // Determinism check: second run must yield byte-identical report.json
        const report1 = fs.readFileSync(run1.reportPath, 'utf8');
        writeConvertedRuleSets(outDir, [ruleSet], cfg, {
            binary: 'always',
            compilerOverrides: { singBoxBin: mockSingBox, mihomoBin: mockMihomo },
        });
        const report2 = fs.readFileSync(run1.reportPath, 'utf8');
        assert.equal(report1, report2);
        assert.equal(JSON.parse(report1).summary.binariesCompiled, 3);
    } finally {
        cleanupDir(tmpDir);
    }
});

/* ------------------------------------------------------------------ */
/* 5. CLI 端到端集成测试                                               */
/* ------------------------------------------------------------------ */

test('rule-set-full.js, rule-set-spe.js, and rule-set-convert.js work end-to-end with fixtures', () => {
    const tmpDir = makeTempDir('ruleset-cli-');
    try {
        const streamFile = path.join(tmpDir, 'stream.list.json');
        fs.writeFileSync(
            streamFile,
            JSON.stringify({
                'Hong Kong Media': {
                    TVB: ['tvb.com', '*.mytvsuper.com'],
                    BiliBili: ['bilibili.com'],
                },
                'Japan Media': {
                    Abema: ['abema.tv'],
                },
            }),
            'utf8'
        );

        const cfgFile = path.join(tmpDir, 'config.json');
        const fullDir = path.join(tmpDir, 'out-full');
        const speDir = path.join(tmpDir, 'out-spe');
        // config.json requires relative outputDir
        fs.writeFileSync(
            cfgFile,
            JSON.stringify({
                source: { url: 'https://example.com/stream.list.json', file: 'stream.list.json' },
                full: { outputDir: 'out-full' },
                spe: {
                    outputDir: 'out-spe',
                    rules: [
                        {
                            filename: 'hk',
                            group: 'Hong Kong Media',
                            include: [],
                            exclude: ['BiliBili'],
                            policy: 'HK-Proxy',
                        },
                    ],
                },
            }),
            'utf8'
        );

        // Run rule-set-full.js with --binary auto (graceful skip) and --targets filter
        execFileSync(
            process.execPath,
            [
                path.join(REPO_ROOT, 'rule-set-full.js'),
                '-c',
                cfgFile,
                '-s',
                streamFile,
                '--targets',
                'surge,qx',
                '--no-legacy-root',
                '--binary',
                'auto',
            ],
            { cwd: tmpDir, encoding: 'utf8' }
        );

        assert.ok(fs.existsSync(path.join(fullDir, 'surge', 'rule-set', 'hong-kong-media.list')));
        assert.ok(fs.existsSync(path.join(fullDir, 'quantumult-x', 'japan-media.list')));
        assert.equal(fs.existsSync(path.join(fullDir, 'sing-box')), false);
        assert.equal(fs.existsSync(path.join(fullDir, 'hong-kong-media.json')), false);

        // Run rule-set-spe.js with default all targets & legacy root
        execFileSync(
            process.execPath,
            [path.join(REPO_ROOT, 'rule-set-spe.js'), '-c', cfgFile, '-s', streamFile, '--binary', 'never'],
            { cwd: tmpDir, encoding: 'utf8' }
        );

        const speQx = fs.readFileSync(path.join(speDir, 'quantumult-x', 'hk.list'), 'utf8');
        assert.ok(speQx.includes('HOST-SUFFIX,tvb.com,HK-Proxy\n'));
        assert.ok(!speQx.includes('bilibili.com'));
        assert.ok(fs.existsSync(path.join(speDir, 'hk.json')));
        assert.ok(fs.existsSync(path.join(speDir, 'report.json')));

        // Verify --binary always fails when compilers are unavailable
        assert.throws(() => {
            execFileSync(
                process.execPath,
                [path.join(REPO_ROOT, 'rule-set-spe.js'), '-c', cfgFile, '-s', streamFile, '--binary', 'always'],
                {
                    cwd: tmpDir,
                    env: { ...process.env, SING_BOX_BIN: 'nonexistent-sing-box-bin', MIHOMO_BIN: 'nonexistent-mihomo-bin' },
                    stdio: 'pipe',
                }
            );
        });

        // Run rule-set-convert.js on Canonical Rules JSON with regression tests
        const canonicalFile = path.join(tmpDir, 'canonical.json');
        const convertOutDir = path.join(tmpDir, 'out-convert');
        fs.writeFileSync(
            canonicalFile,
            JSON.stringify({
                rules: [
                    {
                        name: 'Custom App',
                        type: 'domain_suffix',
                        payload: ['example.org'],
                        policy: 'proxy',
                        tests: {
                            match: ['example.org', 'api.example.org'],
                            unmatch: ['badexample.org'],
                        },
                    },
                    {
                        name: 'Custom App',
                        type: 'ip_asn',
                        payload: ['AS13335'],
                    },
                ],
            }),
            'utf8'
        );

        execFileSync(
            process.execPath,
            [
                path.join(REPO_ROOT, 'rule-set-convert.js'),
                '-i',
                canonicalFile,
                '-o',
                convertOutDir,
                '--binary',
                'never',
            ],
            { cwd: tmpDir, encoding: 'utf8' }
        );

        const convReport = JSON.parse(fs.readFileSync(path.join(convertOutDir, 'report.json'), 'utf8'));
        assert.equal(convReport.ruleSets[0].baseName, 'custom-app');
        assert.equal(convReport.ruleSets[0].targets['sing-box'].skipped[0].type, 'ip_asn');
        assert.ok(
            fs
                .readFileSync(path.join(convertOutDir, 'quantumult-x', 'custom-app.list'), 'utf8')
                .includes('IP-ASN,13335,proxy\n')
        );

        // Failing regression sample in Canonical Rules JSON must fail conversion
        const badCanonicalFile = path.join(tmpDir, 'bad-canonical.json');
        fs.writeFileSync(
            badCanonicalFile,
            JSON.stringify({
                name: 'Broken Test',
                rules: [{ type: 'domain', payload: ['only.exact.org'] }],
                tests: {
                    match: ['sub.only.exact.org'],
                    unmatch: [],
                },
            }),
            'utf8'
        );

        assert.throws(() => {
            execFileSync(
                process.execPath,
                [
                    path.join(REPO_ROOT, 'rule-set-convert.js'),
                    '-i',
                    badCanonicalFile,
                    '-o',
                    convertOutDir,
                    '--binary',
                    'never',
                ],
                { cwd: tmpDir, stdio: 'pipe' }
            );
        });
    } finally {
        cleanupDir(tmpDir);
    }
});

/* ------------------------------------------------------------------ */
/* 6. 远程源文件存在性与更新检测测试                                    */
/* ------------------------------------------------------------------ */

function parseGithubOutputFile(filePath) {
    const out = {};
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
        const idx = line.indexOf('=');
        if (idx > 0) {
            out[line.slice(0, idx)] = line.slice(idx + 1);
        }
    }
    return out;
}

test('remote source existence and update detection skips missing/unchanged and regenerates on updates', async () => {
    const tmpDir = makeTempDir('ruleset-remote-');
    const state = {
        mode: 'missing', // 'missing' | 'ok' | 'ok-ignore-cond'
        body: '',
        etag: '"v1"',
        lastModified: 'Wed, 11 Dec 2026 00:00:00 GMT',
        requests: [],
    };

    const server = http.createServer((req, res) => {
        state.requests.push({
            method: req.method,
            url: req.url,
            ifNoneMatch: req.headers['if-none-match'] || null,
            ifModifiedSince: req.headers['if-modified-since'] || null,
        });

        if (state.mode === 'missing') {
            res.writeHead(404, { 'content-type': 'text/plain' });
            res.end('Not Found');
            return;
        }

        if (
            state.mode === 'ok' &&
            req.headers['if-none-match'] &&
            req.headers['if-none-match'] === state.etag
        ) {
            res.writeHead(304, {
                etag: state.etag,
                'last-modified': state.lastModified,
            });
            res.end();
            return;
        }

        res.writeHead(200, {
            'content-type': 'application/json',
            etag: state.etag,
            'last-modified': state.lastModified,
        });
        res.end(state.body);
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
        const { port } = server.address();
        const remoteUrl = 'http://127.0.0.1:' + port + '/stream.list.json';
        const cfgFile = path.join(tmpDir, 'config.json');
        const fullDir = path.join(tmpDir, 'out-full');
        const speDir = path.join(tmpDir, 'out-spe');

        fs.writeFileSync(
            cfgFile,
            JSON.stringify({
                source: { url: remoteUrl, file: 'stream.list.json' },
                targets: {
                    'sing-box': { enabled: false },
                    mihomo: { enabled: false },
                    surge: { enabled: true, formats: ['rule-set'] },
                    'quantumult-x': { enabled: true, policy: 'proxy' },
                },
                binary: 'never',
                legacyRootJson: false,
                full: { outputDir: 'out-full' },
                spe: {
                    outputDir: 'out-spe',
                    rules: [
                        {
                            filename: 'hk',
                            group: 'Hong Kong Media',
                            include: [],
                            exclude: ['BiliBili'],
                            policy: 'HK',
                        },
                    ],
                },
            }),
            'utf8'
        );

        const ghOutputMissing = path.join(tmpDir, 'gh-missing.txt');
        await execFileAsync(
            process.execPath,
            [path.join(REPO_ROOT, 'check-source.js'), '-c', cfgFile, '--force', '--github-output', ghOutputMissing],
            { cwd: tmpDir }
        );
        const missingOut = parseGithubOutputFile(ghOutputMissing);
        assert.equal(missingOut.should_generate, 'false');
        assert.equal(missingOut.status, 'missing');

        await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile], {
            cwd: tmpDir,
        });
        await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'rule-set-spe.js'), '-c', cfgFile], {
            cwd: tmpDir,
        });
        assert.equal(fs.existsSync(fullDir), false);
        assert.equal(fs.existsSync(speDir), false);

        // 2. Initial 200 OK generates files and records source metadata in report.json
        state.mode = 'ok';
        state.body = JSON.stringify({
            'Hong Kong Media': {
                TVB: ['tvb.com'],
                BiliBili: ['bilibili.com'],
            },
        });
        await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile], {
            cwd: tmpDir,
        });

        const fullReport1 = JSON.parse(fs.readFileSync(path.join(fullDir, 'report.json'), 'utf8'));
        assert.equal(fullReport1.source.url, remoteUrl);
        assert.equal(fullReport1.source.etag, '"v1"');
        assert.equal(fullReport1.source.lastModified, 'Wed, 11 Dec 2026 00:00:00 GMT');
        assert.ok(fullReport1.source.sha256);

        const fullQxPath = path.join(fullDir, 'quantumult-x', 'hong-kong-media.list');
        assert.ok(fs.readFileSync(fullQxPath, 'utf8').includes('HOST-SUFFIX,tvb.com,proxy\n'));
        fs.writeFileSync(fullQxPath, 'SENTINEL\n', 'utf8');

        // 3. Unchanged via HTTP 304 sends conditional headers and does not touch existing outputs
        state.requests.length = 0;
        await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile], {
            cwd: tmpDir,
        });
        assert.equal(state.requests.length, 1);
        assert.equal(state.requests[0].ifNoneMatch, '"v1"');
        assert.equal(state.requests[0].ifModifiedSince, 'Wed, 11 Dec 2026 00:00:00 GMT');
        assert.equal(fs.readFileSync(fullQxPath, 'utf8'), 'SENTINEL\n');

        // 4. Unchanged via HTTP 200 with same SHA-256 also skips regeneration
        state.mode = 'ok-ignore-cond';
        await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile], {
            cwd: tmpDir,
        });
        assert.equal(fs.readFileSync(fullQxPath, 'utf8'), 'SENTINEL\n');

        // 5. Missing output file (while report.json remains) triggers regeneration
        fs.unlinkSync(fullQxPath);
        await execFileAsync(process.execPath, [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile], {
            cwd: tmpDir,
        });
        assert.ok(fs.readFileSync(fullQxPath, 'utf8').includes('HOST-SUFFIX,tvb.com,proxy\n'));

        // 6. --force omits conditional headers and regenerates even when unchanged
        state.mode = 'ok';
        fs.writeFileSync(fullQxPath, 'SENTINEL\n', 'utf8');
        state.requests.length = 0;
        await execFileAsync(
            process.execPath,
            [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile, '--force'],
            { cwd: tmpDir }
        );
        assert.equal(state.requests.length, 1);
        assert.equal(state.requests[0].ifNoneMatch, null);
        assert.equal(state.requests[0].ifModifiedSince, null);
        assert.ok(fs.readFileSync(fullQxPath, 'utf8').includes('HOST-SUFFIX,tvb.com,proxy\n'));

        // 7. CI check-source.js + --source-meta flow for both full & spe
        const prevFull = path.join(tmpDir, 'prev-full-report.json');
        const prevSpe = path.join(tmpDir, 'prev-spe-report.json');
        const metaOut = path.join(tmpDir, 'source-meta.json');
        const ghCi1 = path.join(tmpDir, 'gh-ci-1.txt');
        fs.copyFileSync(path.join(fullDir, 'report.json'), prevFull);

        // spe hasn't been generated yet (prevSpe missing) -> should_generate=true
        await execFileAsync(
            process.execPath,
            [
                path.join(REPO_ROOT, 'check-source.js'),
                '-c',
                cfgFile,
                '--prev-full',
                prevFull,
                '--prev-spe',
                prevSpe,
                '--meta-out',
                metaOut,
                '--github-output',
                ghCi1,
            ],
            { cwd: tmpDir }
        );
        const ciOut1 = parseGithubOutputFile(ghCi1);
        assert.equal(ciOut1.should_generate, 'true');
        assert.equal(ciOut1.status, 'initial');

        // Reusing --source-meta makes zero HTTP requests
        state.requests.length = 0;
        await execFileAsync(
            process.execPath,
            [path.join(REPO_ROOT, 'rule-set-full.js'), '-c', cfgFile, '--source-meta', metaOut],
            { cwd: tmpDir }
        );
        await execFileAsync(
            process.execPath,
            [path.join(REPO_ROOT, 'rule-set-spe.js'), '-c', cfgFile, '--source-meta', metaOut],
            { cwd: tmpDir }
        );
        assert.equal(state.requests.length, 0);

        fs.copyFileSync(path.join(fullDir, 'report.json'), prevFull);
        fs.copyFileSync(path.join(speDir, 'report.json'), prevSpe);

        // Both full and spe match -> check-source.js skips
        const ghCi2 = path.join(tmpDir, 'gh-ci-2.txt');
        await execFileAsync(
            process.execPath,
            [
                path.join(REPO_ROOT, 'check-source.js'),
                '-c',
                cfgFile,
                '--prev-full',
                prevFull,
                '--prev-spe',
                prevSpe,
                '--github-output',
                ghCi2,
            ],
            { cwd: tmpDir }
        );
        const ciOut2 = parseGithubOutputFile(ghCi2);
        assert.equal(ciOut2.should_generate, 'false');
        assert.equal(ciOut2.status, 'unchanged');

        // Source content updates -> check-source.js detects update and both regenerate
        state.etag = '"v2"';
        state.lastModified = 'Fri, 12 Dec 2026 00:00:00 GMT';
        state.body = JSON.stringify({
            'Hong Kong Media': {
                TVB: ['tvb.com', 'mytvsuper.com'],
                BiliBili: ['bilibili.com'],
            },
        });
        const ghCi3 = path.join(tmpDir, 'gh-ci-3.txt');
        await execFileAsync(
            process.execPath,
            [
                path.join(REPO_ROOT, 'check-source.js'),
                '-c',
                cfgFile,
                '--prev-full',
                prevFull,
                '--prev-spe',
                prevSpe,
                '--meta-out',
                metaOut,
                '--github-output',
                ghCi3,
            ],
            { cwd: tmpDir }
        );
        const ciOut3 = parseGithubOutputFile(ghCi3);
        assert.equal(ciOut3.should_generate, 'true');
        assert.equal(ciOut3.status, 'updated');

        await execFileAsync(
            process.execPath,
            [path.join(REPO_ROOT, 'rule-set-spe.js'), '-c', cfgFile, '--source-meta', metaOut],
            { cwd: tmpDir }
        );
        const speQx = fs.readFileSync(path.join(speDir, 'quantumult-x', 'hk.list'), 'utf8');
        assert.ok(speQx.includes('HOST-SUFFIX,mytvsuper.com,HK\n'));
        const speReport2 = JSON.parse(fs.readFileSync(path.join(speDir, 'report.json'), 'utf8'));
        assert.equal(speReport2.source.etag, '"v2"');
        assert.equal(speReport2.source.sha256, ciOut3.sha256);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        cleanupDir(tmpDir);
    }
});
