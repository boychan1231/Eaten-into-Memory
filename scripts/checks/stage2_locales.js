import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT_DIR, readProjectFile, fileExists, collectLocaleKeys } from './utils.js';

// =========================================================
// 關卡 2：雙語字典、標籤成對、Emoji、重複箭頭與禁用詞檢查
// =========================================================
export function stage2LocaleAndFormatCheck() {
    const ctx = { window: {} };
    vm.createContext(ctx);
    vm.runInContext(readProjectFile('locales/zh-TW.js'), ctx);
    vm.runInContext(readProjectFile('locales/en-US.js'), ctx);

    const zh = ctx.window.I18N_LOCALES['zh-TW'];
    const en = ctx.window.I18N_LOCALES['en-US'];
    assert(zh && en, '語系物件 window.I18N_LOCALES["zh-TW"] / ["en-US"] 不可為空');

    const zk = new Set(collectLocaleKeys(zh));
    const ek = new Set(collectLocaleKeys(en));
    const onlyZh = [...zk].filter(k => !ek.has(k));
    const onlyEn = [...ek].filter(k => !zk.has(k));

    assert.deepEqual(onlyZh, [], `zh-TW 多出未對齊鍵值: ${onlyZh.join(', ')}`);
    assert.deepEqual(onlyEn, [], `en-US 多出未對齊鍵值: ${onlyEn.join(', ')}`);

    // 檢查 tutorial.* 內的 HTML 標籤是否成對
    for (const [langName, localeObj] of [['zh-TW', zh], ['en-US', en]]) {
        assert(localeObj.tutorial, `${langName} 缺少 tutorial 區塊`);
        for (const [k, rawVal] of Object.entries(localeObj.tutorial)) {
            const str = String(rawVal);
            const openStrong = (str.match(/<strong>/g) || []).length;
            const closeStrong = (str.match(/<\/strong>/g) || []).length;
            assert.equal(openStrong, closeStrong, `${langName}.tutorial.${k} 的 <strong> 標籤不成對`);

            const openSpan = (str.match(/<span\b[^>]*>/g) || []).length;
            const closeSpan = (str.match(/<\/span>/g) || []).length;
            assert.equal(openSpan, closeSpan, `${langName}.tutorial.${k} 的 <span> 標籤不成對`);
        }
    }

    // 檢查 Emoji 殘留
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u26A0]/gu;
    for (const rel of ['index.html', 'classic.html', 'js/ui/tutorial_mode.js', 'locales/zh-TW.js', 'locales/en-US.js']) {
        const content = readProjectFile(rel);
        const matches = content.match(emojiRe) || [];
        assert.equal(matches.length, 0, `${rel} 仍殘留 ${matches.length} 個 Emoji (${matches.join(' ')})`);
    }

    // 檢查重複歡迎箭頭與重複 keyframe（涵蓋拆分後的 style*.css）
    const styleCss = ['styles/style.css', 'styles/style_modals_fx.css', 'styles/style_extras.css']
        .map(f => readProjectFile(f))
        .join('\n');
    const tutorialJs = readProjectFile('js/ui/tutorial_mode.js');
    const keyframeCount = (styleCss.match(/@keyframes\s+tutorialBounceArrow\b/g) || []).length;
    assert.equal(keyframeCount, 1, `styles/style*.css 中 @keyframes tutorialBounceArrow 出現次數應為 1，實測為 ${keyframeCount}`);
    assert(!styleCss.includes('tutorial-welcome-arrow'), 'styles/style*.css 不應再包含 tutorial-welcome-arrow');
    assert(!tutorialJs.includes('tutorial-welcome-arrow'), 'js/ui/tutorial_mode.js 不應再包含 tutorial-welcome-arrow');

    // 檢查專案禁用詞（遵守 AGENTS.md 增量位置檢查守則：只在有新增或修改文字時檢查該位置）
    const bannedWordRe = new RegExp('\\u512a\\u5316');
    const sampleBanned = '\u512a\u5316';

    // 單元斷言：僅檢查 + 新增／修改行、忽略未異動行與 - 刪除行、跳過隔離目錄，且命中時標記檔名:行號
    {
        const contextAndDeleteOnlyDiff = [
            'diff --git a/js/core/game.js b/js/core/game.js',
            '--- a/js/core/game.js',
            '+++ b/js/core/game.js',
            '@@ -5,3 +5,3 @@',
            ` const oldNote = '${sampleBanned}';`,
            `-${sampleBanned}`,
            '+const cleanLine = true;'
        ].join('\n');
        const resClean = collectBannedWordHitsFromUnifiedDiff(contextAndDeleteOnlyDiff, bannedWordRe);
        assert.deepEqual(resClean.hits, [], '未修改上下文與刪除行不應觸發禁用詞警示');
        assert.equal(resClean.checkedLineCount, 1, '應只計算 + 新增／修改行數');

        const addedBannedDiff = [
            'diff --git a/js/core/game.js b/js/core/game.js',
            '--- a/js/core/game.js',
            '+++ b/js/core/game.js',
            '@@ -9,0 +10,1 @@',
            `+const bad = '${sampleBanned}';`
        ].join('\n');
        const resHit = collectBannedWordHitsFromUnifiedDiff(addedBannedDiff, bannedWordRe);
        assert.deepEqual(resHit.hits, ['js/core/game.js:10'], '命中時應精確回報 檔名:行號');

        const ignoredDirDiff = [
            'diff --git a/vendor/mock.js b/vendor/mock.js',
            '--- a/vendor/mock.js',
            '+++ b/vendor/mock.js',
            '@@ -1,0 +1,1 @@',
            `+const ignored = '${sampleBanned}';`
        ].join('\n');
        const resIgnored = collectBannedWordHitsFromUnifiedDiff(ignoredDirDiff, bannedWordRe);
        assert.deepEqual(resIgnored.hits, [], '隔離目錄內新增行應略過檢查');
    }

    const diffCheck = checkAddedOrModifiedBannedWords(bannedWordRe);
    assert.deepEqual(diffCheck.hits, [], `新增或修改位置內含禁用詞: ${diffCheck.hits.join(', ')}`);

    if (diffCheck.checkedLineCount > 0) {
        return `雙語 ${zk.size} 鍵 100% 對齊、標籤成對、0 Emoji、單一歡迎箭頭、0 禁用詞（僅檢查異動 ${diffCheck.checkedLineCount} 行）`;
    }
    return `雙語 ${zk.size} 鍵 100% 對齊、標籤成對、0 Emoji、單一歡迎箭頭、本次無新增／修改文字（略過禁用詞檢查）`;
}

const BANNED_WORD_IGNORED_PREFIXES = [
    'SFX/',
    'assets/',
    'vendor/',
    'node_modules/',
    'dist/',
    'build/',
    'Temp/',
    'Library/'
];

export function isIgnoredBannedWordPath(relPath) {
    const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
    if (!normalized) return true;
    if (normalized === 'ai_studio/AI_STUDIO_CONTEXT_BUNDLE.md') return true;
    return BANNED_WORD_IGNORED_PREFIXES.some(prefix => normalized.startsWith(prefix));
}

export function collectBannedWordHitsFromUnifiedDiff(diffText, bannedWordRe) {
    const hits = [];
    let checkedLineCount = 0;
    let currentFile = null;
    let currentNewLine = 0;

    const lines = String(diffText || '').split(/\r?\n/);
    for (const line of lines) {
        if (line.startsWith('diff --git ')) {
            currentFile = null;
            currentNewLine = 0;
            continue;
        }
        if (line === '+++ /dev/null') {
            currentFile = null;
            currentNewLine = 0;
            continue;
        }
        if (line.startsWith('+++ b/')) {
            currentFile = line.slice(6);
            continue;
        }
        if (line.startsWith('+++ "b/')) {
            const unquoted = line.slice(7).replace(/"$/, '');
            currentFile = unquoted;
            continue;
        }
        const hunkMatch = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
        if (hunkMatch) {
            currentNewLine = Number(hunkMatch[1]);
            continue;
        }
        if (!currentFile || isIgnoredBannedWordPath(currentFile)) {
            continue;
        }
        if (line.startsWith('+') && !line.startsWith('+++')) {
            checkedLineCount++;
            if (bannedWordRe.test(line.slice(1))) {
                hits.push(`${currentFile}:${currentNewLine}`);
            }
            currentNewLine++;
        } else if (line.startsWith(' ')) {
            currentNewLine++;
        }
    }

    return { hits, checkedLineCount };
}

function collectBannedWordHitsFromUntrackedFiles(files, bannedWordRe) {
    const hits = [];
    let checkedLineCount = 0;

    for (const rel of files) {
        if (!rel || isIgnoredBannedWordPath(rel)) continue;
        const absPath = path.join(ROOT_DIR, rel);
        if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) continue;
        const buf = fs.readFileSync(absPath);
        if (buf.length === 0 || buf.includes(0)) continue;

        const contentLines = buf.toString('utf8').split(/\r?\n/);
        for (let i = 0; i < contentLines.length; i++) {
            checkedLineCount++;
            if (bannedWordRe.test(contentLines[i])) {
                hits.push(`${rel}:${i + 1}`);
            }
        }
    }

    return { hits, checkedLineCount };
}

function runGit(args) {
    try {
        return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
            cwd: ROOT_DIR,
            encoding: 'utf8',
            maxBuffer: 20 * 1024 * 1024,
            stdio: ['ignore', 'pipe', 'pipe']
        });
    } catch {
        return null;
    }
}

function checkAddedOrModifiedBannedWords(bannedWordRe) {
    if (runGit(['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') {
        return { hits: [], checkedLineCount: 0, mode: 'no-git' };
    }

    const hasHead = runGit(['rev-parse', '--verify', 'HEAD']) !== null;
    const workingDiff = hasHead
        ? (runGit(['diff', '--unified=0', '--no-color', 'HEAD', '--']) || '')
        : `${runGit(['diff', '--cached', '--unified=0', '--no-color', '--']) || ''}\n${runGit(['diff', '--unified=0', '--no-color', '--']) || ''}`;
    const untrackedRaw = runGit(['ls-files', '--others', '--exclude-standard']) || '';
    const untrackedFiles = untrackedRaw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);

    if (workingDiff.trim().length > 0 || untrackedFiles.length > 0) {
        const diffRes = collectBannedWordHitsFromUnifiedDiff(workingDiff, bannedWordRe);
        const untrackedRes = collectBannedWordHitsFromUntrackedFiles(untrackedFiles, bannedWordRe);
        return {
            hits: [...diffRes.hits, ...untrackedRes.hits],
            checkedLineCount: diffRes.checkedLineCount + untrackedRes.checkedLineCount,
            mode: 'working-tree'
        };
    }

    const isCI = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
    if (!isCI) {
        return { hits: [], checkedLineCount: 0, mode: 'clean-skip' };
    }

    const baseRef = process.env.GITHUB_BASE_REF;
    let range = null;
    if (baseRef && runGit(['rev-parse', '--verify', `origin/${baseRef}`]) !== null) {
        range = `origin/${baseRef}...HEAD`;
    } else if (runGit(['rev-parse', '--verify', 'HEAD~1']) !== null) {
        range = 'HEAD~1..HEAD';
    } else {
        return { hits: [], checkedLineCount: 0, mode: 'ci-no-parent' };
    }

    const ciDiff = runGit(['diff', '--unified=0', '--no-color', range, '--']) || '';
    const ciRes = collectBannedWordHitsFromUnifiedDiff(ciDiff, bannedWordRe);
    return {
        hits: ciRes.hits,
        checkedLineCount: ciRes.checkedLineCount,
        mode: 'ci-diff'
    };
}

