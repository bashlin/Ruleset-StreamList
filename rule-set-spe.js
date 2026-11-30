'use strict';

/**
 * 按 config.json 的 spe.rules 生成定制规则集：
 * 每条规则指定 保存文件名 / 分组名 / 包含子项名 / 过滤子项名，
 * 从源文件对应分组中取出域名，输出到 spe.outputDir（默认 rule-set-spe/）。
 */

const {
    ConfigError,
    parseArgs,
    loadConfig,
    loadStreamList,
    flattenDomains,
    normalizeDomains,
    writeRuleSet,
    cleanStaleRuleSets,
    findGroupNode,
    selectServices,
} = require('./lib/ruleset');

const META = {
    name: 'node rule-set-spe.js',
    description: '按 config.json 的 spe.rules 从源文件分组中提取子项域名，生成定制规则集。',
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

async function main() {
    const options = parseArgs(process.argv, META);
    const config = loadConfig(options.configPath);

    console.log('[rule-set-spe] 配置文件: ' + config.path);
    console.log('[rule-set-spe] 输出目录: ' + config.spe.outputDir);

    if (config.spe.rules.length === 0) {
        console.warn('[rule-set-spe] spe.rules 为空，不生成任何文件');
        return;
    }

    const source = await loadStreamList(config, options);

    const keepNames = new Set();
    let total = 0;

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
        const { domains, dropped } = normalizeDomains(values);
        if (dropped > 0) {
            console.warn('规则 ' + rule.filename + ': 忽略 ' + dropped + ' 条非法域名');
        }
        if (domains.length === 0) {
            console.warn('规则 ' + rule.filename + ': 没有生成任何域名，请检查 include/exclude 配置');
        }

        const { file, count } = writeRuleSet(config.spe.outputDir, rule.filename, domains);
        keepNames.add(rule.filename);
        total += count;

        console.log(
            '  ' + rule.filename + ' <- 分组 "' + found.key + '"' + describeRule(rule) + ' => ' + file + '（' + count + ' 条）'
        );
    }

    const removed = cleanStaleRuleSets(config.spe.outputDir, keepNames);
    if (removed.length > 0) {
        console.log('清理旧文件: ' + removed.join(', '));
    }

    console.log('[rule-set-spe] 完成: ' + keepNames.size + ' 个文件, ' + total + ' 条规则');
}

main().catch((error) => {
    if (error instanceof ConfigError) {
        console.error('配置错误: ' + error.message);
    } else {
        console.error('生成失败: ' + (error && error.message ? error.message : error));
    }
    process.exit(1);
});
