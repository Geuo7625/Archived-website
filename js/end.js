// ========================================== 
// 1. 动态注入页脚与 DOM 结构
// ========================================== 
const generalFooter = document.getElementById('footer-container'); 

if (generalFooter) { 
    generalFooter.innerHTML = `
<div class="footer-note desktop-footer" style="text-align: left; line-height: 1.4; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 12px;"> 
    <div> 
        <span style="font-family: system-ui, -apple-system, 'Microsoft YaHei', sans-serif;"> 
            © <span id="footer-year">2026</span> · Geuo 
        </span> 
        <br /> 
        <span style="font-size:0.65rem; opacity:0.5; display:inline-block; margin-top:2px;"> 
            <a href="https://icp.gov.moe/?keyword=20266016" target="_blank"> 
                萌ICP备20266016号 
            </a>&nbsp;&nbsp;|&nbsp;&nbsp; 
            <a href="https://status.geuo.org/status/e">状态</a>&nbsp;&nbsp;·&nbsp;&nbsp; 
            <a href="/sitemap.xml">站点地图</a>&nbsp;&nbsp;·&nbsp;&nbsp; 
            <a href="/rss">RSS</a>&nbsp;&nbsp;·&nbsp;&nbsp; 
            <span><span id="online-count">-人在看</span></span> 
        </span> 
    </div> 
    <div class="theme-toggle-wrapper" style="line-height: 1 !important;"> 
        <button id="theme-toggle-btn" class="theme-toggle-btn" title="切换主题"> 
            <span id="theme-content-wrapper" class="theme-content-wrapper"> 
                <span class="theme-btn-inner" style="display: inline-flex; align-items: center; gap: 6px; vertical-align: middle;"> 
                    <span class="theme-icon" style="display: inline-flex; align-items: center;"></span> 
                    <span class="theme-text"></span> 
                </span> 
            </span> 
        </button> 
    </div> 
</div>`; 

    // 确保 HTML 结构注入完成后，立刻执行主题初始化
    initThemeToggle(); 
}

// ========================================== 
// 2. 主题切换核心逻辑（支持动态系统监听，合并 auto 逻辑） 
// ========================================== 
function initThemeToggle() { 
    const toggleBtn = document.getElementById('theme-toggle-btn'); 
    const wrapper = document.getElementById('theme-content-wrapper'); 
    
    // 如果找不到 DOM 节点则退出（合并后只要容器存在就不会触发此 return）
    if (!toggleBtn || !wrapper) return; 

    const modes = ['auto', 'light', 'dark']; 
    const modeTexts = { auto: 'AUTO', light: 'LIGHT', dark: 'DARK' }; 

    let currentMode = localStorage.getItem('theme') || 'auto'; 

    // 初始化加载 
    const initialText = wrapper.querySelector('.theme-text'); 
    const initialIcon = wrapper.querySelector('.theme-icon'); 
    if (initialIcon) initialIcon.remove(); // 移除可能存在的图标元素 
    if (initialText) { 
        initialText.textContent = modeTexts[currentMode]; 
    } 

    function applyTheme(mode) { 
        let isDark = false; 
        if (mode === 'dark') { 
            document.documentElement.setAttribute('data-theme', 'dark'); 
            isDark = true; 
        } else if (mode === 'light') { 
            document.documentElement.removeAttribute('data-theme'); 
            isDark = false; 
        } else { 
            isDark = window.matchMedia('(prefers-color-scheme: dark)').matches; 
            if (isDark) { 
                document.documentElement.setAttribute('data-theme', 'dark'); 
            } else { 
                document.documentElement.removeAttribute('data-theme'); 
            } 
        } 
        localStorage.setItem('theme', mode); 

        // ⚡ 用户手动切换主题时，联动更新手机小横条颜色 
        if (typeof updateMetaThemeColor === 'function') {
            updateMetaThemeColor(isDark);
        }

        // ⚡ 用户手动点击按钮切主题时，联动重绘验证框颜色 
        if (typeof renderTurnstile === 'function') {
            renderTurnstile(mode);
        }
    } 

    // 系统主题改变时的监听函数 
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)'); 
    const handleSystemThemeChange = function (e) { 
        const activeMode = localStorage.getItem('theme') || 'auto'; 
        if (activeMode === 'auto') { 
            const isDark = e.matches; 
            if (isDark) { 
                document.documentElement.setAttribute('data-theme', 'dark'); 
            } else { 
                document.documentElement.removeAttribute('data-theme'); 
            } 

            // ⚡ 自动模式下系统变色时，同步更新小横条颜色 
            if (typeof updateMetaThemeColor === 'function') updateMetaThemeColor(isDark); 

            // ⚡ 自动模式下电脑/手机系统切换深浅色时，同步重绘验证框 
            if (typeof renderTurnstile === 'function') renderTurnstile('auto'); 
        } 
    }; 

    if (mediaQuery.addEventListener) { 
        mediaQuery.addEventListener('change', handleSystemThemeChange); 
    } else if (mediaQuery.addListener) { 
        mediaQuery.addListener(handleSystemThemeChange); 
    } 

    // 点击切换按钮事件 
    toggleBtn.addEventListener('click', function (e) { 
        e.stopPropagation(); 

        const allInners = Array.from(wrapper.querySelectorAll('.theme-btn-inner')); 

        let oldInner = null; 
        if (allInners.length > 0) { 
            oldInner = allInners[allInners.length - 1]; 

            for (let i = 0; i < allInners.length - 1; i++) { 
                allInners[i].remove(); 
            } 
        } 

        let nextIndex = (modes.indexOf(currentMode) + 1) % modes.length; 
        currentMode = modes[nextIndex]; 
        applyTheme(currentMode); 

        const newInner = document.createElement('span'); 
        newInner.className = 'theme-btn-inner slide-in-prepare'; 
        newInner.style.cssText = 'display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;'; 

        // 只保留纯英文文本，去除 SVG 节点 
        newInner.innerHTML = `<span class="theme-text">${modeTexts[currentMode]}</span>`; 
        wrapper.appendChild(newInner); 

        if (oldInner) { 
            oldInner.classList.remove('slide-in-active', 'slide-in-prepare'); 
            oldInner.classList.add('slide-out'); 

            const targetToContainer = oldInner; 
            setTimeout(() => { 
                targetToContainer.remove(); 
            }, 600); 
        } 

        void newInner.offsetWidth; 
        newInner.classList.remove('slide-in-prepare'); 
        newInner.classList.add('slide-in-active'); 

        setTimeout(() => { 
            newInner.classList.remove('slide-in-active'); 
        }, 600); 
    }); 
}
