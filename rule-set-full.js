'use strict';

/**
 * 按源文件（stream.list.json）的顶级分组生成多客户端规则集：
 * 每个分组在各客户端子目录下生成对应格式，输出到 config.json 的 full.outputDir（默认 rule-set-full/）。
 */

const {
    ConfigError,
    isPlainObject,
    parseArgs,
    loadConfig,
    loadStreamListForOutput,
    slugifyGroup,
    flattenDomains,
    writeConvertedRuleSets,
    canonical,
} = require('./lib/ruleset');

const META = {
    name: 'node rule-set-full.js',
    description: '按源文件的分组名生成四端（sing-box / Mihomo / Surge / Quantumult X）完整规则集。',
};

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

    console.log('[rule-set-full] 配置文件: ' + config.path);
    console.log('[rule-set-full] 输出目录: ' + config.full.outputDir);

    const loaded = await loadStreamListForOutput(config, options, config.full.outputDir);
    if (!loaded.shouldGenerate) {
        if (loaded.status === 'missing') {
            console.warn('[rule-set-full] 源文件不存在（' + loaded.reason + '）: ' + loaded.url + '，跳过更新转换。');
        } else {
            console.log('[rule-set-full] 源文件距离上次生成未发生更新（' + loaded.reason + '）: ' + loaded.url + '，跳过更新转换。');
        }
        return;
    }

    const source = loaded.data;

    const groupNames = Object.keys(source).filter((key) => isPlainObject(source[key]));
    const skippedTop = Object.keys(source).length - groupNames.length;
    if (skippedTop > 0) {
        console.warn('跳过 ' + skippedTop + ' 个非对象顶级项（无法识别为分组）');
    }
    if (groupNames.length === 0) {
        throw new ConfigError('源文件里没有可用的分组（顶级值必须是对象）');
    }

    const ruleSets = [];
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

        const ruleSet = canonical.buildCanonicalFromStreamValues({
            name: group,
            baseName: baseName,
            values: flattenDomains(source[group]),
            metadata: {
                source: config.source.file,
                group: group,
            },
        });

        if (ruleSet.dropped.length > 0) {
            console.warn('分组 "' + group + '" 忽略 ' + ruleSet.dropped.length + ' 条非法规则');
        }
        if (ruleSet.totalCount === 0) {
            console.warn('分组 "' + group + '" 没有可用规则，将生成空规则集');
        }

        ruleSets.push(ruleSet);
    }

    const summary = writeConvertedRuleSets(config.full.outputDir, ruleSets, config, {
        ...options,
        sourceMeta: loaded.sourceMeta,
    });

    for (const item of summary.ruleSetResults) {
        const rs = item.ruleSet;
        const targetInfo = Object.entries(item.convertedByTarget)
            .map(([target, res]) => target + ':' + res.convertedCount)
            .join(', ');
        console.log('  ' + rs.name + ' (' + rs.baseName + ') -> ' + rs.totalCount + ' 条规范化规则 [' + targetInfo + ']');
    }

    logMissingCompilerNotice(summary);

    if (summary.removedFiles.length > 0) {
        console.log('清理旧文件: ' + summary.removedFiles.join(', '));
    }

    console.log(
        '[rule-set-full] 完成: ' +
            ruleSets.length +
            ' 个分组, ' +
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
