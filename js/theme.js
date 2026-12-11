(function () {
    const STORAGE_KEY = 'theme';

    // 1. 获取并计算当前实际应该应用的主题
    function getActualTheme() {
        const saved = localStorage.getItem(STORAGE_KEY) || 'auto';
        if (saved === 'auto') {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return saved;
    }

    // 2. 应用主题到 HTML 节点
    function applyTheme() {
        const theme = getActualTheme();
        document.documentElement.setAttribute('data-theme', theme);
    }

    // 3. 立即执行，防止屏幕白光闪烁（此时 DOM 还没加载完，但 <html> 已经存在）
    applyTheme();

    // 4. 监听系统主题变化（仅在自动模式下跟随系统变色）
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
        const saved = localStorage.getItem(STORAGE_KEY) || 'auto';
        if (saved === 'auto') {
            applyTheme();
            updateThemeUI();
        }
    };

    // 兼容新老浏览器的监听写法（防止部分手机浏览器因不支持 addEventListener 崩溃）
    if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', handleSystemThemeChange);
    } else if (mediaQuery.addListener) {
        mediaQuery.addListener(handleSystemThemeChange);
    }

    // 5. 更新按钮 UI 的文字和图标（防御性设计，确保 DOM 存在时才操作）
    function updateThemeUI() {
        const saved = localStorage.getItem(STORAGE_KEY) || 'auto';
        const modeTexts = { auto: '自动', light: '浅色', dark: '深色' };
        const modeIcons = { auto: '🌓', light: '☀️', dark: '🌙' };

        const textEl = document.getElementById('theme-toggle-text');
        const iconEl = document.querySelector('.theme-toggle-btn .theme-icon');
        if (textEl) textEl.textContent = modeTexts[saved];
        if (iconEl) iconEl.textContent = modeIcons[saved];
    }

    // 6. 挂载全局切换函数：自动 -> 浅色 -> 深色 -> 自动
    window.toggleTheme = function () {
        const saved = localStorage.getItem(STORAGE_KEY) || 'auto';
        let next;

        if (saved === 'auto') {
            next = 'light';
        } else if (saved === 'light') {
            next = 'dark';
        } else {
            next = 'auto';
        }

        localStorage.setItem(STORAGE_KEY, next);
        applyTheme();
        updateThemeUI();
    };

    // 暴露更新 UI 的接口，供 common.js 渲染完 footer 后手动调用（双保险）
    window.updateThemeUI = updateThemeUI;

    // 7. 智能同步：DOM 加载完成后立即同步一次 UI
    document.addEventListener('DOMContentLoaded', updateThemeUI);

    // 8. 终极保险（针对 common.js 异步渲染的情况）：监听整个 DOM，按钮一旦蹦出来立刻给它校对状态
    if (typeof MutationObserver !== 'undefined') {
        const observer = new MutationObserver((mutations, obs) => {
            const btn = document.querySelector('.theme-toggle-btn');
            if (btn) {
                updateThemeUI();
                obs.disconnect(); // 找到按钮并校对后，停止监听，释放内存
            }
        });
        observer.observe(document.documentElement, {
            childList: true,
            subtree: true
        });
    }
})();
