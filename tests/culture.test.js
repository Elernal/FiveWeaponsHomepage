import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { initLightbox } from '../src/features/photos.js';

/**
 * 装配包含五兵文化页与灯箱的测试 DOM 环境。
 */
function mountCultureDom() {
    const template = readFileSync('index.html', 'utf8');
    const bodyMatch = template.match(/<body>([\s\S]*)<\/body>/);
    const cultureHtml = readFileSync('src/pages/culture.html', 'utf8');
    document.body.innerHTML = bodyMatch[1].replace('<!-- page:culture -->', cultureHtml);
}

test('五兵文化页完整引用全部 13 张素材并支持灯箱放大与交互入口', () => {
    mountCultureDom();

    const cultureView = document.getElementById('page-culture');
    const images = Array.from(cultureView.querySelectorAll('img'));
    const expectedFiles = readdirSync('public/assets')
        .filter((name) => name.startsWith('culture-') && name.endsWith('.jpg'))
        .sort();

    // 核对页面引用的图片与 public/assets 下的 culture 素材完全一一对应
    const referencedFiles = images.map((img) => {
        const src = img.getAttribute('src');
        expect(src).toMatch(/^assets\/culture-.+\.jpg$/);
        expect(existsSync(`public/${src}`)).toBe(true);
        expect(img.dataset.placeholder).toBeTruthy();
        return src.replace(/^assets\//, '');
    }).sort();

    expect(referencedFiles).toEqual(expectedFiles);
    expect(referencedFiles).toHaveLength(13);

    // 核对每张图都能通过灯箱触发全屏预览
    initLightbox();
    const triggers = Array.from(cultureView.querySelectorAll('[data-lightbox-src]'));
    expect(triggers).toHaveLength(13);

    triggers[0].click();
    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightbox-img');
    const lightboxCaption = document.getElementById('lightbox-caption');
    expect(lightbox.classList.contains('open')).toBe(true);
    expect(lightboxImg.getAttribute('src')).toBe(triggers[0].dataset.lightboxSrc);
    expect(lightboxCaption.textContent).toBe(triggers[0].dataset.lightboxCaption);

    // 核对底部跳转与复制 QQ 入口存在
    expect(cultureView.querySelector('[data-page="equipment"]')).not.toBeNull();
    expect(cultureView.querySelector('[data-copy-qq]')).not.toBeNull();
});
