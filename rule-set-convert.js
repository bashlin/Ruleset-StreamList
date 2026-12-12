'use strict';

/**
 * 通用 Canonical Rules（规范化规则源）转换入口。
 *
 * 读取客户端无关的 Canonical Rules JSON，将其转换为 sing-box / Mihomo / Surge / Quantumult X
 * 多客户端分流规则集，输出兼容性报告 report.json，并在规则集包含 tests 样例时自动执行语义回归验证。
 */

const path = require('path');

const {
    ConfigError,
    readJsonFile,
    parseArgs,
    loadOptionalConfigForConvert,
    writeConvertedRuleSets,
    canonical,
    matcher,
} = require('./lib/ruleset');

const DEFAULT_CONVERT_OUTPUT_DIR = 'rule-set-converted';

const META = {
    name: 'node rule-set-convert.js',
    description: '将客户端无关的 Canonical Rules JSON 转换为四端规则集，并执行可选的语义回归校验。',
    allowInputOutput: true,
};

async function main() {
    const options = parseArgs(process.argv, META);
    if (!options.input) {
        throw new ConfigError('缺少输入文件，请使用 -i <path> 指定 Canonical Rules JSON 文件');
    }

    const config = loadOptionalConfigForConvert(options.configPath, options.configExplicit);
    const outputDir = options.output || DEFAULT_CONVERT_OUTPUT_DIR;
    const rawDoc = readJsonFile(options.input, 'Canonical Rules 文件');
    const ruleSets = canonical.parseCanonicalDocument(rawDoc, path.resolve(options.input));

    console.log('[rule-set-convert] 输入文件: ' + path.resolve(options.input));
    console.log('[rule-set-convert] 输出目录: ' + outputDir);

    const summary = writeConvertedRuleSets(outputDir, ruleSets, config, options);

    if (summary.missingCompilers && summary.missingCompilers.length > 0) {
        console.log(
            '提示: 未检测到 ' +
                summary.missingCompilers.join('、') +
                ' CLI，已跳过对应二进制（.srs/.mrs）编译；其他文本与 JSON/YAML 规则集已正常生成。'
        );
    }

    const allTestFailures = [];
    for (const item of summary.ruleSetResults) {
        const rs = item.ruleSet;
        const skippedParts = [];
        for (const [target, res] of Object.entries(item.convertedByTarget)) {
            if (res.skipped.length > 0) {
                skippedParts.push(
                    target + '(' + res.skipped.map((s) => s.type + ':' + s.count).join(',') + ')'
                );
            }
        }
        const skippedMsg = skippedParts.length > 0 ? '；跳过不兼容项: ' + skippedParts.join('; ') : '';
        console.log('  ' + rs.name + ' (' + rs.baseName + ') => ' + rs.totalCount + ' 条规范化规则' + skippedMsg);

        if (rs.tests) {
            const verify = matcher.verifyRuleSetSamples(item.generatedFiles, rs.tests);
            if (!verify.passed) {
                for (const failure of verify.failures) {
                    allTestFailures.push(
                        rs.baseName + ' [' + failure.format + '] 期望 ' + failure.expected + ': ' + failure.sample
                    );
                }
            }
        }
    }

    if (allTestFailures.length > 0) {
        throw new Error('语义回归测试失败:\n  - ' + allTestFailures.join('\n  - '));
    }

    if (summary.removedFiles.length > 0) {
        console.log('清理旧文件: ' + summary.removedFiles.join(', '));
    }

    console.log(
        '[rule-set-convert] 完成: ' +
            ruleSets.length +
            ' 个规则集, ' +
            summary.filesWritten +
            ' 个规则文件, ' +
            summary.binariesCompiled +
            ' 个二进制文件, 报告: ' +
            summary.reportPath
    );
}

main().catch((error) => {
    if (error instanceof ConfigError || error instanceof canonical.CanonicalError) {
        console.error('配置错误: ' + error.message);
    } else {
        console.error('转换失败: ' + (error && error.message ? error.message : error));
    }
    process.exit(1);
});
