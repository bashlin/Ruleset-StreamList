'use strict';

/**
 * 按源文件（stream.list.json）的顶级分组生成完整规则集：
 * 每个分组一个文件，输出到 config.json 的 full.outputDir（默认 rule-set-full/），
 * 文件名由分组名转换（例如 "Hong Kong Media" -> hong-kong-media.json）。
 */

const {
    ConfigError,
    isPlainObject,
    parseArgs,
    loadConfig,
    loadStreamList,
    slugifyGroup,
    flattenDomains,
    normalizeDomains,
    writeRuleSet,
    cleanStaleRuleSets,
} = require('./lib/ruleset');

const META = {
    name: 'node rule-set-full.js',
    description: '按源文件的分组名生成完整规则集（含分组内全部子项域名）。',
};

async function main() {
    const options = parseArgs(process.argv, META);
    const config = loadConfig(options.configPath);

    console.log('[rule-set-full] 配置文件: ' + config.path);
    console.log('[rule-set-full] 输出目录: ' + config.full.outputDir);

    const source = await loadStreamList(config, options);

    const groupNames = Object.keys(source).filter((key) => isPlainObject(source[key]));
    const skipped = Object.keys(source).length - groupNames.length;
    if (skipped > 0) {
        console.warn('跳过 ' + skipped + ' 个非对象顶级项（无法识别为分组）');
    }
    if (groupNames.length === 0) {
        throw new ConfigError('源文件里没有可用的分组（顶级值必须是对象）');
    }

    const entries = [];
    const usedFiles = new Map();
    for (const group of groupNames) {
        const baseName = slugifyGroup(group);
        if (!baseName) {
            throw new ConfigError('分组名无法转换为文件名: "' + group + '"');
        }

        const fileName = baseName + '.json';
        if (usedFiles.has(fileName)) {
            throw new ConfigError('分组 "' + usedFiles.get(fileName) + '" 与 "' + group + '" 会生成同名文件 ' + fileName);
        }
        usedFiles.set(fileName, group);

        const { domains, dropped } = normalizeDomains(flattenDomains(source[group]));
        if (dropped > 0) {
            console.warn('分组 "' + group + '" 忽略 ' + dropped + ' 条非法域名');
        }
        if (domains.length === 0) {
            console.warn('分组 "' + group + '" 没有可用域名，将生成空规则集');
        }

        entries.push({ group: group, fileName: fileName, domains: domains });
    }

    const keepNames = new Set();
    let total = 0;
    for (const entry of entries) {
        const { file, count } = writeRuleSet(config.full.outputDir, entry.fileName, entry.domains);
        keepNames.add(entry.fileName);
        total += count;
        console.log('  ' + entry.group + ' -> ' + file + '（' + count + ' 条）');
    }

    const removed = cleanStaleRuleSets(config.full.outputDir, keepNames);
    if (removed.length > 0) {
        console.log('清理旧文件: ' + removed.join(', '));
    }

    console.log('[rule-set-full] 完成: ' + entries.length + ' 个分组, ' + total + ' 条规则');
}

main().catch((error) => {
    if (error instanceof ConfigError) {
        console.error('配置错误: ' + error.message);
    } else {
        console.error('生成失败: ' + (error && error.message ? error.message : error));
    }
    process.exit(1);
});
