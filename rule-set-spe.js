'use strict';

/**
 * 按 config.json 的 spe.rules 生成定制多客户端规则集：
 * 每条规则指定 保存文件名 / 分组名 / 包含子项名 / 过滤子项名（可选 policy），
 * 从源文件对应分组中取出规则，输出到 spe.outputDir（默认 rule-set-spe/）。
 */

const {
    ConfigError,
    parseArgs,
    loadConfig,
    loadStreamListForOutput,
    flattenDomains,
    findGroupNode,
    selectServices,
    writeConvertedRuleSets,
    canonical,
} = require('./lib/ruleset');

const META = {
    name: 'node rule-set-spe.js',
    description: '按 config.json 的 spe.rules 从源文件分组中提取子项规则，生成四端定制规则集。',
};

function describeRule(rule) {
    const parts = [];
    if (rule.include.length > 0) {
        parts.push('包含 ' + rule.include.join('、'));
    }
    if (rule.exclude.length > 0) {
        parts.push('过滤 ' + rule.exclude.join('、'));
    }
    return parts.length > 0 ? '（' + parts.join('；') + '）' : '（全部子项）';
}

function logMissingCompilerNotice(summary) {
    if (summary.missingCompilers && summary.missingCompilers.length > 0) {
        console.log(
            '提示: 未检测到 ' +
                summary.missingCompilers.join('、') +
                ' CLI，已跳过对应二进制（.srs/.mrs）编译；其他文本与 JSON/YAML 规则集已正常生成。'
        );
    }
}

async function main() {
    const options = parseArgs(process.argv, META);
    const config = loadConfig(options.configPath);

    console.log('[rule-set-spe] 配置文件: ' + config.path);
    console.log('[rule-set-spe] 输出目录: ' + config.spe.outputDir);

    if (config.spe.rules.length === 0) {
        console.warn('[rule-set-spe] spe.rules 为空，不生成任何文件');
        return;
    }

    const loaded = await loadStreamListForOutput(config, options, config.spe.outputDir);
    if (!loaded.shouldGenerate) {
        if (loaded.status === 'missing') {
            console.warn('[rule-set-spe] 源文件不存在（' + loaded.reason + '）: ' + loaded.url + '，跳过更新转换。');
        } else {
            console.log('[rule-set-spe] 源文件距离上次生成未发生更新（' + loaded.reason + '）: ' + loaded.url + '，跳过更新转换。');
        }
        return;
    }

    const source = loaded.data;

    const ruleSets = [];
    const ruleMetaByBaseName = new Map();

    for (const rule of config.spe.rules) {
        const found = findGroupNode(source, rule.group);
        if (!found) {
            throw new ConfigError('规则 ' + rule.filename + ': 源文件里找不到分组 "' + rule.group + '"');
        }
        if (!found.exact) {
            console.warn('规则 ' + rule.filename + ': 分组名大小写不一致，已使用 "' + found.key + '"');
        }

        const services = selectServices(found.node, rule);
        if (services.length === 0) {
            console.warn('规则 ' + rule.filename + ': 在分组 "' + found.key + '" 中没有选中任何子项');
        }

        const values = services.flatMap((name) => flattenDomains(found.node[name]));
        const ruleSet = canonical.buildCanonicalFromStreamValues({
            name: rule.baseName,
            baseName: rule.baseName,
            policy: rule.policy,
            values: values,
            metadata: {
                source: config.source.file,
                group: found.key,
                services: services,
            },
        });

        if (ruleSet.dropped.length > 0) {
            console.warn('规则 ' + rule.filename + ': 忽略 ' + ruleSet.dropped.length + ' 条非法规则');
        }
        if (ruleSet.totalCount === 0) {
            console.warn('规则 ' + rule.filename + ': 没有生成任何规则，请检查 include/exclude 配置');
        }

        ruleSets.push(ruleSet);
        ruleMetaByBaseName.set(rule.baseName, { rule: rule, groupKey: found.key });
    }

    const summary = writeConvertedRuleSets(config.spe.outputDir, ruleSets, config, {
        ...options,
        sourceMeta: loaded.sourceMeta,
    });

    for (const item of summary.ruleSetResults) {
        const rs = item.ruleSet;
        const meta = ruleMetaByBaseName.get(rs.baseName);
        const targetInfo = Object.entries(item.convertedByTarget)
            .map(([target, res]) => target + ':' + res.convertedCount)
            .join(', ');
        console.log(
            '  ' +
                meta.rule.filename +
                ' <- 分组 "' +
                meta.groupKey +
                '"' +
                describeRule(meta.rule) +
                ' => ' +
                rs.totalCount +
                ' 条规范化规则 [' +
                targetInfo +
                ']'
        );
    }

    logMissingCompilerNotice(summary);

    if (summary.removedFiles.length > 0) {
        console.log('清理旧文件: ' + summary.removedFiles.join(', '));
    }

    console.log(
        '[rule-set-spe] 完成: ' +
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
        console.error('生成失败: ' + (error && error.message ? error.message : error));
    }
    process.exit(1);
});
