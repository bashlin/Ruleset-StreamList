'use strict';

/**
 * 远程源文件存在性与更新检测 CLI。
 *
 * 在运行规则转换或 CI 构建前，先检测 config.json 中配置的远程源文件
 * （默认 stream.list.json）是否存在，以及距离上次生成是否发生更新。
 */

const fs = require('fs');
const path = require('path');

const {
    ConfigError,
    DEFAULT_CONFIG_FILE,
    loadConfig,
    readSourceStateFromReportFile,
    readPreviousSourceState,
    checkRemoteSources,
    cacheSourceFile,
} = require('./lib/ruleset');

function printHelp() {
    console.log(
        [
            '用法: node check-source.js [选项]',
            '',
            '检测远程源文件是否存在以及距离上次生成是否发生更新。',
            '',
            '选项:',
            '  -c, --config <path>         配置文件路径（默认 config.json）',
            '  -s, --source <url>          覆盖远程源文件地址（仅支持 http(s)://）',
            '      --prev-full <path>      指定上次 full 的 report.json 路径（用于 CI 跨分支对比）',
            '      --prev-spe <path>       指定上次 spe 的 report.json 路径（用于 CI 跨分支对比）',
            '      --meta-out <path>       需要更新时写出源文件元数据 JSON（供 --source-meta 复用）',
            '      --github-output <path>  写入 GitHub Actions 输出变量（should_generate/status/url/sha256）',
            '  -f, --force                 忽略“未更新”判断（仍检查源文件是否存在）',
            '  -h, --help                  显示本帮助',
        ].join('\n')
    );
}

function parseCheckArgs(argv) {
    const options = {
        configPath: DEFAULT_CONFIG_FILE,
        configExplicit: false,
        source: null,
        prevFull: null,
        prevSpe: null,
        metaOut: null,
        githubOutput: null,
        force: false,
    };

    const args = argv.slice(2);
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--config' || arg === '-c') {
            const value = args[++i];
            if (!value) {
                throw new ConfigError(arg + ' 需要一个路径参数');
            }
            options.configPath = value;
            options.configExplicit = true;
        } else if (arg === '--source' || arg === '-s') {
            const value = args[++i];
            if (!value) {
                throw new ConfigError(arg + ' 需要一个 http(s) 地址');
            }
            options.source = value;
        } else if (arg === '--prev-full') {
            const value = args[++i];
            if (!value) {
                throw new ConfigError('--prev-full 需要文件路径');
            }
            options.prevFull = value;
        } else if (arg === '--prev-spe') {
            const value = args[++i];
            if (!value) {
                throw new ConfigError('--prev-spe 需要文件路径');
            }
            options.prevSpe = value;
        } else if (arg === '--meta-out') {
            const value = args[++i];
            if (!value) {
                throw new ConfigError('--meta-out 需要文件路径');
            }
            options.metaOut = value;
        } else if (arg === '--github-output') {
            const value = args[++i];
            if (!value) {
                throw new ConfigError('--github-output 需要文件路径');
            }
            options.githubOutput = value;
        } else if (arg === '--force' || arg === '-f') {
            options.force = true;
        } else if (arg === '--help' || arg === '-h') {
            printHelp();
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

function writeGithubOutput(outputPath, result) {
    const absPath = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const lines = [
        'should_generate=' + (result.shouldGenerate ? 'true' : 'false'),
        'status=' + result.status,
        'url=' + result.url,
        'sha256=' + (result.sourceMeta && result.sourceMeta.sha256 ? result.sourceMeta.sha256 : ''),
    ];
    fs.appendFileSync(absPath, lines.join('\n') + '\n', 'utf8');
}

async function main() {
    const options = parseCheckArgs(process.argv);
    const config = loadConfig(options.configPath);

    let url = config.source.url;
    if (options.source) {
        if (!/^https?:\/\//i.test(options.source.trim())) {
            throw new ConfigError('--source 必须是 http(s) 地址: ' + options.source);
        }
        url = options.source.trim();
    }

    const prevFull = options.prevFull
        ? readSourceStateFromReportFile(options.prevFull, { verifyOutputDir: null })
        : readPreviousSourceState(config.full.outputDir);
    const prevSpe = options.prevSpe
        ? readSourceStateFromReportFile(options.prevSpe, { verifyOutputDir: null })
        : readPreviousSourceState(config.spe.outputDir);

    console.log('[check-source] 检测源文件: ' + url);
    const result = await checkRemoteSources(url, [prevFull, prevSpe], { force: options.force });

    if (result.shouldGenerate) {
        const cacheFile = path.resolve(config.source.file);
        cacheSourceFile(cacheFile, result.text);

        if (options.metaOut) {
            const absMetaOut = path.resolve(options.metaOut);
            fs.mkdirSync(path.dirname(absMetaOut), { recursive: true });
            const payload = {
                ...result.sourceMeta,
                file: cacheFile,
            };
            fs.writeFileSync(absMetaOut, JSON.stringify(payload, null, 2) + '\n', 'utf8');
        }
    }

    if (options.githubOutput) {
        writeGithubOutput(options.githubOutput, result);
    }

    if (result.status === 'missing') {
        console.warn('[check-source] 源文件不存在（' + result.reason + '）: ' + result.url + '，跳过更新转换。');
    } else if (result.status === 'unchanged') {
        console.log('[check-source] 源文件距离上次生成未发生更新（' + result.reason + '）: ' + result.url + '，跳过更新转换。');
    } else if (result.status === 'forced') {
        console.log('[check-source] 源文件存在且已强制触发重新生成（sha256: ' + result.sourceMeta.sha256 + '）。');
    } else if (result.status === 'initial') {
        console.log('[check-source] 源文件存在，需初始化生成或补全缺失产物（sha256: ' + result.sourceMeta.sha256 + '）。');
    } else {
        console.log('[check-source] 检测到源文件已更新（sha256: ' + result.sourceMeta.sha256 + '），准备执行转换。');
    }
}

main().catch((error) => {
    if (error instanceof ConfigError) {
        console.error('配置错误: ' + error.message);
    } else {
        console.error('检测失败: ' + (error && error.message ? error.message : error));
    }
    process.exit(1);
});
