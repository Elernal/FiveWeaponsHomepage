import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { GALLERY_SECTIONS, initGallery } from '../src/features/gallery.js';
import { initLightbox } from '../src/features/photos.js';

/**
 * 装配包含日常活动页与灯箱的测试 DOM 环境。
 */
function mountGalleryDom() {
    const template = readFileSync('index.html', 'utf8');
    const bodyMatch = template.match(/<body>([\s\S]*)<\/body>/);
    const galleryHtml = readFileSync('src/pages/gallery.html', 'utf8');
    document.body.innerHTML = bodyMatch[1].replace('<!-- page:gallery -->', galleryHtml);
}

test('日常活动的实拍图和缩略图均存在，图集使用缩略图并点击放大图', () => {
    for (const section of Object.values(GALLERY_SECTIONS)) {
        expect(section.thumbnails).toHaveLength(section.images.length);
        for (const [index, path] of section.images.entries()) {
            const thumbnail = section.thumbnails[index];
            expect(thumbnail).not.toBe(path);
            expect(existsSync(`public/${thumbnail}`), thumbnail).toBe(true);
            expect(existsSync(`public/${path}`), path).toBe(true);
        }
    }

    mountGalleryDom();
    initLightbox();
    initGallery();
    for (const [key, section] of Object.entries(GALLERY_SECTIONS)) {
        document.querySelector(`[data-gallery-section="${key}"]`).click();
        const card = document.querySelector('#photoWall .photo-card');
        expect(card.querySelector('img').getAttribute('src')).toBe(section.thumbnails[0]);
        card.click();
        expect(document.getElementById('lightbox-img').getAttribute('src')).toBe(section.images[0]);
        document.getElementById('lightbox-close').click();
    }
});

test('日常活动页支持馆内风采与汉服活动双分区独立分页、纯图无底字与灯箱预览', () => {
    mountGalleryDom();

    // 导航栏文案已更新为“日常活动”，且保留 gallery 路由标识
    const navTab = document.querySelector('.nav-tab[data-page="gallery"]');
    expect(navTab.textContent.trim()).toBe('日常活动');

    const mockSections = {
        venue: {
            label: '馆内风采',
            images: Array.from({ length: 22 }, (_, i) => `assets/v-${i + 1}.jpg`)
        },
        hanfu: {
            label: '汉服活动',
            images: Array.from({ length: 25 }, (_, i) => `assets/h-${i + 1}.jpg`)
        }
    };

    initLightbox();
    initGallery({ sections: mockSections, pageSize: 9 });

    const wall = document.getElementById('photoWall');
    const pagination = document.getElementById('galleryPagination');

    // 馆内风采第 1 页应显示 9 张纯图卡片，且底部无文字
    expect(wall.querySelectorAll('.photo-card')).toHaveLength(9);
    expect(wall.querySelector('.photo-caption')).toBeNull();
    expect(wall.textContent.trim()).toBe('');
    expect(pagination.textContent).toContain('第 1 / 3 页');

    // 翻到馆内风采第 2 页并验证动态生成的卡片可触发灯箱
    const page2Btn = Array.from(pagination.querySelectorAll('.gallery-page-btn'))
        .find((btn) => btn.textContent === '2');
    page2Btn.click();
    expect(pagination.textContent).toContain('第 2 / 3 页');

    const firstCardOnPage2 = wall.querySelector('.photo-card');
    expect(firstCardOnPage2.dataset.lightboxSrc).toBe('assets/v-10.jpg');
    firstCardOnPage2.click();
    expect(document.getElementById('lightbox').classList.contains('open')).toBe(true);
    expect(document.getElementById('lightbox-img').getAttribute('src')).toBe('assets/v-10.jpg');

    // 切换到汉服活动分区，应独立显示第 1 页（共 3 页）
    document.querySelector('[data-gallery-section="hanfu"]').click();
    expect(wall.querySelectorAll('.photo-card')).toHaveLength(9);
    expect(wall.querySelector('.photo-card').dataset.lightboxSrc).toBe('assets/h-1.jpg');
    expect(pagination.textContent).toContain('第 1 / 3 页');

    // 切回馆内风采，应记住此前停留的第 2 页
    document.querySelector('[data-gallery-section="venue"]').click();
    expect(pagination.textContent).toContain('第 2 / 3 页');
    expect(wall.querySelector('.photo-card').dataset.lightboxSrc).toBe('assets/v-10.jpg');
});
