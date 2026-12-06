import { logger } from '../utils/logger';
import { attachImageFallback } from './photos.js';

/** 默认每页展示的图片数量（桌面 3 列 × 3 行） */
export const DEFAULT_PAGE_SIZE = 9;

/**
 * 生成同一分区的放大图与缩略图路径。
 *
 * @param {string} label 分区名称。
 * @param {string} prefix 文件名前缀（如 gallery-venue）。
 * @param {number} count 图片总数。
 */
function buildGallerySection(label, prefix, count) {
    const paths = Array.from({ length: count }, (_, index) => {
        const num = String(index + 1).padStart(2, '0');
        return `assets/${prefix}-${num}`;
    });
    return {
        label,
        images: paths.map(path => `${path}.webp`),
        thumbnails: paths.map(path => `${path}-thumb.webp`)
    };
}

export const GALLERY_SECTIONS = {
    venue: buildGallerySection('馆内风采', 'gallery-venue', 43),
    hanfu: buildGallerySection('汉服活动', 'gallery-hanfu', 18)
};

/**
 * 创建单张纯图卡片节点（图片底下不渲染任何文字）。
 *
 * @param {string} src 放大图路径。
 * @param {string} thumbnail 缩略图路径。
 * @param {string} sectionLabel 所属分区名称。
 * @param {number} index 图片在分区内的 1-based 序号。
 * @param {number} total 分区总图片数。
 * @returns {HTMLDivElement} 卡片 DOM 元素。
 */
function createPhotoCard(src, thumbnail, sectionLabel, index, total) {
    const card = document.createElement('div');
    card.className = 'photo-card photo-card--pure';
    card.dataset.lightboxSrc = src;
    card.dataset.lightboxCaption = `${sectionLabel} · ${index} / ${total}`;

    const img = document.createElement('img');
    img.alt = `${sectionLabel} ${index}`;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.dataset.placeholder = `${sectionLabel} ${String(index).padStart(2, '0')}`;
    img.src = thumbnail;

    card.append(img);
    attachImageFallback(img);
    return card;
}

/**
 * 创建分页按钮元素。
 *
 * @param {string} text 按钮文案。
 * @param {boolean} disabled 是否禁用。
 * @param {boolean} active 是否当前页。
 * @param {() => void} onClick 点击回调。
 * @returns {HTMLButtonElement} 分页按钮。
 */
function createPageButton(text, disabled, active, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-page-btn';
    if (active) button.classList.add('active');
    button.textContent = text;
    button.disabled = disabled;
    if (active) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', onClick);
    return button;
}

/**
 * 初始化「日常活动」双分区分页图集。
 *
 * @param {{
 *   sections?: Record<string, { label: string; images: string[]; thumbnails?: string[] }>;
 *   pageSize?: number;
 * }} [options] 可选配置（用于测试或自定义每页张数）。
 * @returns {void}
 */
export function initGallery(options = {}) {
    const page = document.getElementById('page-gallery');
    const wall = document.getElementById('photoWall');
    const pagination = document.getElementById('galleryPagination');
    if (!page || !wall || !pagination) {
        logger.error('日常活动图集容器缺失，跳过初始化', {
            hasPage: Boolean(page),
            hasWall: Boolean(wall),
            hasPagination: Boolean(pagination)
        });
        return;
    }

    const sections = options.sections || GALLERY_SECTIONS;
    const pageSize = Math.max(1, options.pageSize || DEFAULT_PAGE_SIZE);
    const tabButtons = Array.from(page.querySelectorAll('[data-gallery-section]'));
    const sectionKeys = Object.keys(sections);
    if (sectionKeys.length === 0) return;

    /** 当前激活的分区键名 */
    let activeSection = sectionKeys[0];
    /** 记录每个分区各自停留的页码 */
    const sectionPages = Object.fromEntries(sectionKeys.map((key) => [key, 1]));

    /** 更新分区按钮上的照片总数徽标 */
    for (const key of sectionKeys) {
        const badge = page.querySelector(`[data-section-count="${key}"]`);
        if (badge) badge.textContent = `${sections[key].images.length} 张`;
    }

    /**
     * 渲染当前分区与当前页的图片网格及分页栏。
     *
     * @param {boolean} [scrollToWall=false] 是否在翻页后滚动回图集顶部。
     * @returns {void}
     */
    function render(scrollToWall = false) {
        const current = sections[activeSection];
        if (!current) return;

        const total = current.images.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const currentPage = Math.min(Math.max(1, sectionPages[activeSection] || 1), totalPages);
        sectionPages[activeSection] = currentPage;

        for (const tab of tabButtons) {
            const isActive = tab.dataset.gallerySection === activeSection;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', String(isActive));
        }

        const start = (currentPage - 1) * pageSize;
        const slice = current.images.slice(start, start + pageSize);
        const fragment = document.createDocumentFragment();
        slice.forEach((src, idx) => {
            const index = start + idx;
            const thumbnail = current.thumbnails?.[index] ?? src;
            fragment.append(createPhotoCard(src, thumbnail, current.label, index + 1, total));
        });
        wall.replaceChildren(fragment);

        renderPagination(currentPage, totalPages);

        if (scrollToWall && typeof wall.scrollIntoView === 'function') {
            const top = wall.getBoundingClientRect().top;
            if (top < 90) {
                wall.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }

    /**
     * 渲染底部分页控件。
     *
     * @param {number} currentPage 当前页码。
     * @param {number} totalPages 总页数。
     * @returns {void}
     */
    function renderPagination(currentPage, totalPages) {
        pagination.replaceChildren();
        if (totalPages <= 1) {
            pagination.classList.add('is-hidden');
            return;
        }
        pagination.classList.remove('is-hidden');

        pagination.append(
            createPageButton('上一页', currentPage <= 1, false, () => {
                sectionPages[activeSection] = currentPage - 1;
                render(true);
            })
        );

        for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
            pagination.append(
                createPageButton(String(pageNum), false, pageNum === currentPage, () => {
                    if (pageNum === currentPage) return;
                    sectionPages[activeSection] = pageNum;
                    render(true);
                })
            );
        }

        pagination.append(
            createPageButton('下一页', currentPage >= totalPages, false, () => {
                sectionPages[activeSection] = currentPage + 1;
                render(true);
            })
        );

        const summary = document.createElement('span');
        summary.className = 'gallery-page-summary';
        summary.textContent = `第 ${currentPage} / ${totalPages} 页`;
        pagination.append(summary);
    }

    for (const tab of tabButtons) {
        tab.addEventListener('click', () => {
            const targetSection = tab.dataset.gallerySection;
            if (!targetSection || !sections[targetSection] || targetSection === activeSection) {
                return;
            }
            activeSection = targetSection;
            render(false);
        });
    }

    render(false);
}
