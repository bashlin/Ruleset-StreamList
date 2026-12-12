'use strict';

/**
 * 二进制规则集编译器封装（sing-box .srs 与 mihomo .mrs）。
 *
 * 自动探测本机 PATH 或环境变量指定的 sing-box / mihomo CLI：
 * - binary = 'auto': 检测到 CLI 时自动编译，缺失则安全跳过
 * - binary = 'always': 必须存在对应 CLI，缺失时抛出错误
 * - binary = 'never': 禁用所有二进制编译
 */

const { execFileSync } = require('child_process');

const VALID_BINARY_MODES = new Set(['auto', 'always', 'never']);

function probeBinary(bin, args) {
    try {
        const output = execFileSync(bin, args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            encoding: 'utf8',
            timeout: 5000,
        });
        const firstLine = String(output || '')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find(Boolean);
        return {
            available: true,
            bin: bin,
            version: firstLine || 'unknown',
        };
    } catch (error) {
        return {
            available: false,
            bin: bin,
            version: null,
            error: error && error.message ? error.message : String(error),
        };
    }
}

function detectCompilers(overrides) {
    const opts = overrides || {};
    const singBoxBin = opts.singBoxBin || process.env.SING_BOX_BIN || 'sing-box';
    const mihomoBin = opts.mihomoBin || process.env.MIHOMO_BIN || 'mihomo';

    return {
        'sing-box': probeBinary(singBoxBin, ['version']),
        mihomo: probeBinary(mihomoBin, ['-v']),
    };
}

function compileBinary(task, compilers, mode) {
    const effectiveMode = mode || 'auto';
    if (!VALID_BINARY_MODES.has(effectiveMode)) {
        throw new Error('无效的 binary 编译模式: ' + effectiveMode + '（可选 auto | always | never）');
    }

    if (effectiveMode === 'never') {
        return { status: 'disabled', tool: task.tool };
    }

    const compiler = compilers && compilers[task.tool];
    if (!compiler || !compiler.available) {
        if (effectiveMode === 'always') {
            const installHint =
                task.tool === 'sing-box'
                    ? '请安装 sing-box CLI 或设置 SING_BOX_BIN 环境变量'
                    : '请安装 mihomo CLI 或设置 MIHOMO_BIN 环境变量';
            throw new Error(
                'binary=always 要求编译 ' + task.outputFile + '，但未找到可用的 ' + task.tool + ' CLI。' + installHint
            );
        }
        return { status: 'skipped-no-binary', tool: task.tool };
    }

    let args;
    if (task.tool === 'sing-box') {
        args = ['rule-set', 'compile', '--output', task.outputFile, task.inputFile];
    } else if (task.tool === 'mihomo') {
        args = ['convert-ruleset', task.behavior, task.inputFormat || 'yaml', task.inputFile, task.outputFile];
    } else {
        throw new Error('不支持的二进制编译工具: ' + task.tool);
    }

    try {
        execFileSync(compiler.bin, args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            encoding: 'utf8',
            timeout: 30000,
        });
    } catch (error) {
        const stderr = error && error.stderr ? String(error.stderr).trim() : '';
        const detail = stderr || (error && error.message ? error.message : String(error));
        throw new Error(task.tool + ' 编译失败 (' + task.inputFile + ' -> ' + task.outputFile + '): ' + detail);
    }

    return {
        status: 'compiled',
        tool: task.tool,
        outputFile: task.outputFile,
    };
}

module.exports = {
    VALID_BINARY_MODES: VALID_BINARY_MODES,
    detectCompilers: detectCompilers,
    compileBinary: compileBinary,
};
