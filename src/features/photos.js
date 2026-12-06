/**
 * 为单张图片绑定加载失败的占位回退逻辑。
 *
 * @param {HTMLImageElement} img 目标图片元素。
 * @returns {void}
 */
export function attachImageFallback(img) {
    if (!img || img.dataset.fallbackBound === 'true') return;
    img.dataset.fallbackBound = 'true';

    const source = img.getAttribute('src');
    let fallback = img.dataset.imageFallback;

    /**
     * 图片加载失败时切换到备用图或占位容器。
     *
     * @returns {void}
     */
    function showFallback() {
        if (fallback) {
            img.src = fallback;
            fallback = undefined;
            return;
        }

        const placeholder = document.createElement('div');
        if (img.hasAttribute('data-brand-fallback')) {
            placeholder.className = 'brand-fallback';
            const symbol = document.createElement('span');
            symbol.textContent = '闽';
            placeholder.append(symbol);
        } else {
            placeholder.className = 'img-placeholder';
            const title = document.createElement('strong');
            title.textContent = img.dataset.placeholder || '活动照片';
            placeholder.append(title, document.createElement('br'), source || '');
        }
        img.replaceWith(placeholder);
    }

    img.addEventListener('error', showFallback);
    if (img.complete && !img.naturalWidth) showFallback();
}

/**
 * 为页面中已声明占位或备用图的图片批量绑定回退处理。
 *
 * @returns {void}
 */
export function initImageFallbacks() {
    const selector = 'img[data-placeholder], img[data-image-fallback]';
    for (const img of document.querySelectorAll(selector)) {
        attachImageFallback(img);
    }
}

/**
 * 初始化全屏灯箱，使用事件委托兼容分页动态渲染的图片卡片。
 *
 * @returns {void}
 */
export function initLightbox() {
    const lightbox = document.getElementById('lightbox');
    const photo = document.getElementById('lightbox-img');
    const caption = document.getElementById('lightbox-caption');
    const close = document.getElementById('lightbox-close');
    if (!lightbox || !photo || !caption || !close) return;

    if (lightbox.dataset.lightboxBound === 'true') return;
    lightbox.dataset.lightboxBound = 'true';

    document.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const trigger = target.closest('[data-lightbox-src]');
        if (!trigger) return;

        const useImage = trigger.hasAttribute('data-lightbox-use-image');
        const image = useImage ? trigger.querySelector('img') : null;
        const src = image?.currentSrc || image?.src || trigger.dataset.lightboxSrc || '';
        const label = trigger.dataset.lightboxCaption || '';

        photo.onerror = () => {
            caption.textContent = label
                ? `${label}（请将照片命名为 ${src}）`
                : `图片暂未就绪（${src}）`;
        };
        photo.src = src;
        caption.textContent = label;
        lightbox.classList.add('open');
    });

    lightbox.addEventListener('click', (event) => {
        if (event.target === lightbox || event.target === close) {
            lightbox.classList.remove('open');
        }
    });
}
