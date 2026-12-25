import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT_DIR, readProjectFile, fileExists, collectLocaleKeys } from './utils.js';

// =========================================================
// 關卡 5：單一入口 HTML Script 存在性與載入順序檢查
// =========================================================
export function stage5HtmlLoadOrderCheck() {
    const requiredOrder = [
        'locales/zh-TW.js',
        'locales/en-US.js',
        'js/core/i18n.js',
        'js/core/config.js',
        'js/core/abilities.js',
        'js/core/game_setup.js',
        'js/core/ai_engine.js',
        'js/core/penalty.js',
        'js/core/game.js',
        'js/ui/ui_stage.js',
        'js/ui/ui_components.js',
        'js/ui/ui_animations.js',
        'js/ui/ui_panels.js',
        'js/ui/ui_panel_score.js',
        'js/ui/ui_panel_discard.js',
        'js/ui/ui_panel_abilities.js',
        'js/ui/ui_hand_drag.js',
        'js/ui/ui_settlement.js',
        'js/ui/ui_hud_fx.js',
        'js/ui/tutorial_mode.js',
        'js/ui/ui_settings.js',
        'js/ui/ui.js'
    ];

    let assetRefsChecked = 0;

    for (const htmlFile of ['index.html']) {
        const html = readProjectFile(htmlFile);
        const scripts = [];
        const scriptRe = /<script\s+[^>]*src=["']([^"']+)["']/gi;
        let match;
        while ((match = scriptRe.exec(html)) !== null) {
            const src = match[1];
            if (!/^https?:\/\//i.test(src)) {
                scripts.push(src);
                assert(fileExists(src), `${htmlFile} 引用的腳本檔案不存在: ${src}`);
            }
        }

        let lastIdx = -1;
        for (const req of requiredOrder) {
            const idx = scripts.indexOf(req);
            assert(idx >= 0, `${htmlFile} 缺少核心腳本: ${req}`);
            assert(idx > lastIdx, `${htmlFile} 腳本載入順序錯誤: ${req} 必須晚於 ${requiredOrder[requiredOrder.indexOf(req) - 1] || '前項'}`);
            lastIdx = idx;
        }

        const linkTagRe = /<link\s+[^>]*>/gi;
        while ((match = linkTagRe.exec(html)) !== null) {
            const tag = match[0];
            if (!/\brel=["']stylesheet["']/i.test(tag)) continue;
            const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
            if (!hrefMatch) continue;
            const href = hrefMatch[1];
            if (!/^(https?:|data:|#)/i.test(href)) {
                assert(fileExists(href), `${htmlFile} 引用的樣式檔案不存在: ${href}`);
                assetRefsChecked++;
            }
        }

        const imgRe = /<img\s+[^>]*src=["']([^"']+)["']/gi;
        while ((match = imgRe.exec(html)) !== null) {
            const imgSrc = match[1];
            if (!/^(https?:|data:|#)/i.test(imgSrc)) {
                assert(fileExists(imgSrc), `${htmlFile} 引用的圖片檔案不存在: ${imgSrc}`);
                assetRefsChecked++;
            }
        }

        // 檢查 <div> 開閉平衡與主分頁層級結構（避免孤立 </div> 破壞 DOM 樹）
        assertDivBalanceAndHierarchy(htmlFile, html);

        // 檢查設定頁是否保留素材名單與授權頁連結
        assert(/href=["']credits\.html(?:\?[^"']*)?["']/i.test(html), `${htmlFile} 缺少連往 credits.html 的素材名單與授權連結`);
    }

    assert(fileExists('credits.html'), '缺少素材名單與授權頁: credits.html');

    // 檢查單一入口 HTML 與雙語字典的標籤健康度及 26 張 game-icons 完整度
    const EXPECTED_GAME_ICONS = [
        'all-seeing-eye',
        'astrolabe',
        'backward-time',
        'brain',
        'buy-card',
        'card-discard',
        'card-pick',
        'checked-shield',
        'claw-slashes',
        'clockwork',
        'crossed-chains',
        'dial-padlock',
        'empty-hourglass',
        'energy-shield',
        'explosion-rays',
        'gears',
        'gems',
        'heart-wings',
        'hourglass',
        'metronome',
        'pendulum-swing',
        'pocket-watch',
        'round-star',
        'sands-of-time',
        'sundial',
        'time-trap'
    ];
    for (const iconName of EXPECTED_GAME_ICONS) {
        assert(
            fileExists(`assets/icons/game-icons/${iconName}.svg`),
            `缺少規則圖示檔案: assets/icons/game-icons/${iconName}.svg`
        );
    }

    const nestedImgRe = /<img[^>]*<img/i;
    const imgInAttrRe = /\b(?:aria-label|alt|title|src|href|placeholder|value|data-[a-z0-9-]+)=(["'])(?:(?!\1)[\s\S])*?<img/i;
    const imgInCommentRe = /<!--(?:(?!-->)[\s\S])*?<img/i;
    const gameIconRefRe = /assets\/icons\/game-icons\/([a-z0-9-]+)\.svg/gi;

    for (const rel of ['index.html', 'locales/zh-TW.js', 'locales/en-US.js']) {
        const content = readProjectFile(rel);
        assert(!nestedImgRe.test(content), `${rel} 含巢狀 <img> 損毀標籤`);
        assert(!imgInAttrRe.test(content), `${rel} 的 HTML 屬性內誤嵌 <img> 標籤`);
        assert(!imgInCommentRe.test(content), `${rel} 的 HTML 註解內誤嵌 <img> 標籤`);

        const usedIcons = new Set();
        let iconMatch;
        while ((iconMatch = gameIconRefRe.exec(content)) !== null) {
            const iconName = iconMatch[1];
            const iconRel = `assets/icons/game-icons/${iconName}.svg`;
            assert(fileExists(iconRel), `${rel} 引用的圖示檔案不存在: ${iconRel}`);
            usedIcons.add(iconName);
        }
        const missingIcons = EXPECTED_GAME_ICONS.filter(name => !usedIcons.has(name));
        assert.deepEqual(missingIcons, [], `${rel} 遺漏規則圖示: ${missingIcons.join(', ')}`);
    }

    for (const cssRel of ['styles/style.css', 'styles/modern.css']) {
        const cssText = readProjectFile(cssRel);
        const cssDir = path.posix.dirname(cssRel);
        const urlRe = /url\(\s*['"]?([^'")]+)['"]?\s*\)/gi;
        let match;
        while ((match = urlRe.exec(cssText)) !== null) {
            const rawUrl = match[1].trim();
            if (!rawUrl || /^(https?:|data:|#)/i.test(rawUrl)) continue;
            assert(!rawUrl.startsWith('fonts/') && !rawUrl.startsWith('assets/'), `${cssRel} 仍使用舊根目錄相對路徑: ${rawUrl}`);
            const resolvedRel = path.posix.normalize(path.posix.join(cssDir, rawUrl));
            if (resolvedRel.startsWith('assets/')) {
                assert(fileExists(resolvedRel), `${cssRel} 引用的圖片資源不存在: ${rawUrl} -> ${resolvedRel}`);
            }
            assetRefsChecked++;
        }
    }

    // 單一 PixiJS 入口退役防回歸斷言（不攔截 modern.html 的合法跳轉）
    assert(!fileExists('classic.html'), 'classic.html 已退役，不應再存在於專案根目錄');
    assert(fileExists('modern.html'), '缺少舊連結相容跳轉頁: modern.html');
    const modernHtmlSrc = readProjectFile('modern.html');
    assert(
        /url=index\.html/i.test(modernHtmlSrc) && /location\.replace\(\s*['"]index\.html['"]\s*\)/i.test(modernHtmlSrc),
        'modern.html 必須維持合法轉向 index.html'
    );
    const indexHtmlSrc = readProjectFile('index.html');
    assert(!/classic\.html/i.test(indexHtmlSrc), 'index.html 不應殘留 classic.html 切換連結或參照');
    const creditsHtmlSrc = readProjectFile('credits.html');
    assert(
        !/classic\.html|from['"]?\s*\)\s*===\s*['"]classic/i.test(creditsHtmlSrc),
        'credits.html 不應殘留 classic.html 返回分支'
    );

    // --hand-bg-image 由 styles/style.css 解析，不可使用相對於根目錄的 url('assets/...') 造成 /styles/assets/ 404
    const handDragSrc = readProjectFile('js/ui/ui_hand_drag.js');
    assert(
        !/bgUrl\s*=\s*["']url\(["']?assets\//i.test(handDragSrc),
        'js/ui/ui_hand_drag.js 的 --hand-bg-image 不得使用 url("assets/...")（請改用 ../assets/ 或 Data URI 以免 /styles/assets/ 404）'
    );

    return `index.html 單一入口（含 modern.html 相容跳轉）載入順序與 DOM 結構正確，26 張規則圖示完整且 ${assetRefsChecked} 筆 HTML/CSS 資源路徑無斷鏈`;
}

function assertDivBalanceAndHierarchy(htmlFile, html) {
    const clean = String(html || '').replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));
    const stack = [];
    const parentsById = Object.create(null);
    const divRe = /<div\b[^>]*>|<\/div>/gi;
    let match;

    while ((match = divRe.exec(clean)) !== null) {
        const lineNo = clean.slice(0, match.index).split('\n').length;
        const token = match[0];
        if (/^<\/div/i.test(token)) {
            assert(stack.length > 0, `${htmlFile} 第 ${lineNo} 行出現多餘的 </div> 閉合標籤`);
            stack.pop();
        } else {
            const idMatch = token.match(/\bid=["']([^"']+)["']/i);
            const clsMatch = token.match(/\bclass=["']([^"']+)["']/i);
            const item = {
                lineNo,
                id: idMatch ? idMatch[1] : '',
                classes: clsMatch ? clsMatch[1].trim().split(/\s+/) : []
            };
            if (item.id) {
                parentsById[item.id] = stack.length > 0 ? stack[stack.length - 1] : null;
            }
            stack.push(item);
        }
    }

    assert.equal(
        stack.length,
        0,
        `${htmlFile} 存在未閉合的 <div> 標籤（行號: ${stack.map(s => s.lineNo).join(', ')}）`
    );

    for (const tabId of ['game-content', 'rules-content', 'settings-content']) {
        const parent = parentsById[tabId];
        assert(
            parent && parent.classes.includes('tab-wrapper'),
            `${htmlFile} 的 #${tabId} 直接父層必須為 .tab-wrapper，實測為 ${parent ? `#${parent.id || '(無 id)'}.${parent.classes.join('.')}` : '頂層'}`
        );
    }

    if (htmlFile === 'index.html') {
        for (const subViewId of ['rules-basic-view', 'rules-detailed-view']) {
            const parent = parentsById[subViewId];
            assert(
                parent && parent.id === 'rules-content',
                `${htmlFile} 的 #${subViewId} 直接父層必須為 #rules-content，實測為 ${parent ? `#${parent.id || '(無 id)'}` : '頂層'}`
            );
        }
    }
}

