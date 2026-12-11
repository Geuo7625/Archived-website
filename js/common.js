(function () {
window.addEventListener('load', () => {
    const prefetched = new Set();

    // 全局事件委托：不再为每个 <a> 标签单独绑定事件，自动兼容后续动态插入的链接
    document.addEventListener('mouseover', (e) => {
        const link = e.target.closest('a[href]');
        if (!link) return;

        try {
            const url = new URL(link.href);

            // 1. 跨域/外链、带锚点(#)不预加载
            if (url.origin !== location.origin || url.hash) return;
   
            // 2. 补全末尾斜杠（消除 301 重定向）
            if (!url.pathname.endsWith('/') && !url.pathname.includes('.')) {
                url.pathname += '/';
            }

            // 3. 排除当前页面、已预加载过的链接
            if (url.href === location.href || prefetched.has(url.href)) return;

            // 4. 记录并插入 prefetch
            prefetched.add(url.href);
            const prefetch = document.createElement('link');
            prefetch.rel = 'prefetch';
            prefetch.href = url.href;
            document.head.appendChild(prefetch);
        } catch (err) {}
    }, { passive: true });
});

    // Google Analytics
    var gaScript = document.createElement('script');
    gaScript.src = './ga.js'; // ⚠️ 根据你实际放置 ga.js 的路径修改（如 ./ga.js 或 /ga.js）
    document.head.appendChild(gaScript);})();


    // ==========================================
    // ⚡ Cloudflare Turnstile 核心控制变量与渲染函数
    // ==========================================
    let turnstileWidgetId = null;
    const TURNSTILE_SITEKEY = '0x4AAAAAAEAJzFw5203x0pX3'; // 你的密钥

    // 全局 SDK 加载完成回调：仅标记准备完毕，不要在此时渲染！
    window.onloadTurnstileCallback = function () {
        // 留空即可，等待用户点击提交时再动态调用 renderTurnstile
    };

    /**
     * 动态渲染/刷新 Turnstile
     * @param {Function} onSuccess 验证成功时的回调函数 (接收 token)
     * @param {Function} onError 验证失败时的回调函数
     */
    function renderTurnstile(onSuccess, onError) {
        if (!window.turnstile) return;

        const container = document.getElementById('cf-turnstile-container');
        if (!container) return;

        // 如果之前已有实例，先销毁，保证每次呼出都是全新的
        if (turnstileWidgetId !== null) {
            try {
                turnstile.remove(turnstileWidgetId);
            } catch (e) { }
            turnstileWidgetId = null;
        }

        // 映射主题
        const savedTheme = localStorage.getItem('theme') || 'auto';
        const theme = (savedTheme === 'auto' ? 'auto' : (savedTheme === 'dark' ? 'dark' : 'light'));

        // ⚡ 渲染组件并传入关键的 callback
        turnstileWidgetId = turnstile.render('#cf-turnstile-container', {
            sitekey: TURNSTILE_SITEKEY,
            theme: theme,
            size: 'normal',
            callback: function (token) {
                // 关键：验证成功后，自动触发传入的提交逻辑！
                if (typeof onSuccess === 'function') {
                    onSuccess(token);
                }
            },
            'error-callback': function () {
                if (typeof onError === 'function') {
                    onError();
                }
            }
        });
    }


    // ==========================================
    // 1. 页面进入动画与 View Transition 协调控制
    // ==========================================
    if ('onpagereveal' in window) {
        window.addEventListener('pagereveal', (e) => {
            if (e.viewTransition) {
                // 如果通过 View Transition 载入，标记 html 从而跳过常规 1.5s 的加载动画，交由 View Transition 接管
                document.documentElement.classList.add('skip-entry-anim');

                // ⚡ [新增] 处理 View Transition 动态切页时，由于 DOM 容器被刷新，需在切页后重新绘制验证框
                setTimeout(() => {
                    renderTurnstile(localStorage.getItem('theme') || 'auto');
                }, 50);
            }
        });
    }

    function triggerPageEntry() {
        if (!document.documentElement.classList.contains('skip-entry-anim')) {
            requestAnimationFrame(() => {
                document.documentElement.classList.add('page-loaded');
            });
        }
        // ⚡ [新增] 页面初次加载完毕或刷新时，执行一次渲染
        renderTurnstile(localStorage.getItem('theme') || 'auto');
    }

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        triggerPageEntry();
    } else {
        window.addEventListener('DOMContentLoaded', triggerPageEntry);
    }

        // ⚡ [新增辅助函数] 动态控制手机系统状态栏/小横条颜色的 meta 标签
    function updateMetaThemeColor(isDark) {
        let meta = document.querySelector('meta[name="theme-color"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'theme-color';
            document.head.appendChild(meta);
        }
        // #16181d 为深色底色，#f2f3f7 为浅色底色（可按需调整色值）
        meta.setAttribute('content', isDark ? '#16181d' : '#f2f3f7');
    }

    // ==========================================
    // 2. 页面加载时立即应用主题，支持 auto 判断，防止闪烁
    // ==========================================
    const savedTheme = localStorage.getItem('theme') || 'auto';

    function applyInitialTheme(theme) {
        let isDark = false;
        if (theme === 'dark') {
            document.documentElement.setAttribute('data-theme', 'dark');
            isDark = true;
        } else if (theme === 'light') {
            document.documentElement.removeAttribute('data-theme');
            isDark = false;
        } else {
            // auto 模式下，检测系统当前是否为深色
            isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            if (isDark) {
                document.documentElement.setAttribute('data-theme', 'dark');
            } else {
                document.documentElement.removeAttribute('data-theme');
            }
        }
        // ⚡ [新增] 初次加载时更新手机小横条颜色
        updateMetaThemeColor(isDark);
    }
    applyInitialTheme(savedTheme);

/*
    const animationCycleSeconds = 32;
    const currentAbsolutePosition = (Date.now() / 1000) % animationCycleSeconds;
    document.documentElement.style.setProperty('--bg-delay', `-${currentAbsolutePosition}s`);
*/


    // ==========================================
    // 页脚
    // ==========================================
    
import './end.js';


// ==================== 全局唯一 WebSocket 管理器 ==================== 
(function () { 
    window.wsListeners = window.wsListeners || []; 
    let reconnectTimer = null; 
    let pingInterval = null; 
    let isIntentionalClose = false; 

    // 🌟 终极修复 1：应对快速切换和 SPA 单页应用路由跳转
    // 只要这段 JS 被再次执行（意味着页面重新渲染了），立刻无情斩断旧的 socket！
    if (window.socket && window.socket.readyState !== WebSocket.CLOSED) {
        window.socket.onclose = null; // 剥夺旧连接的重连权利
        window.socket.close();        // 强行掐死幽灵连接
    }

    function connect() { 
        const isHttps = window.location.protocol === 'https:'; 
        const wsProtocol = isHttps ? 'wss:' : 'ws:'; 
        const curHostname = window.location.hostname; 
        const isLocal = curHostname === 'localhost' || curHostname === '127.0.0.1' || curHostname.startsWith('192.168.') || curHostname.startsWith('10.') || curHostname.startsWith('172.');
        // 怀旧版：后端 WS 已并入主服务、旧 8080 兼容端口默认关闭。
        // 生产统一连 API 域名（与 HTTP API 一致）；本地/内网连后端主服务 3000
        const socketUrl = isLocal
            ? `${wsProtocol}//${curHostname}:3000/ws`
            : `wss://api.geuo.org/ws`; 

        window.socket = new WebSocket(socketUrl); 

        window.socket.onopen = function () { 
            isIntentionalClose = false;
            clearInterval(pingInterval); 
            pingInterval = setInterval(() => { 
                if (window.socket && window.socket.readyState === WebSocket.OPEN) { 
                    window.socket.send(JSON.stringify({ type: 'ping' })); 
                } 
            }, 20000); 
        }; 

        window.socket.onmessage = function (event) { 
            try { 
                const data = JSON.parse(event.data); 
                
                const count = typeof data.onl === 'number' ? data.onl : data.onlineCount;
                if (typeof count === 'number') { 
                    const onlineEl = document.getElementById('online-count'); 
                    if (onlineEl) onlineEl.textContent = `${count}人在看`; 
                } 
                
                window.wsListeners.forEach(fn => { 
                    if (typeof fn === 'function') fn(data); 
                }); 
            } catch (e) {} 
        }; 

        window.socket.onclose = function () { 
            clearInterval(pingInterval); 
            clearTimeout(reconnectTimer); 
            
            window.wsListeners.forEach(fn => { 
                if (typeof fn === 'function') fn({ type: '_ws_disconnect' }); 
            }); 

            if (!isIntentionalClose) {
                reconnectTimer = setTimeout(connect, 5000); 
            }
        }; 

        window.socket.onerror = function () {}; 
    } 

    connect(); 

    // 🌟 终极修复 2：应对普通的 F5 刷新和关闭网页
    window.addEventListener('beforeunload', () => {
        if (window.socket && window.socket.readyState === WebSocket.OPEN) {
            isIntentionalClose = true;
            window.socket.close(); // 告诉服务器：我要走了，立刻减人头
        }
    });
})(); 


(function () {
    // ---------- 样式注入 ----------
    const style = document.createElement('style');
    style.textContent = `
        .pure-js-mouse-canvas {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            pointer-events: none !important;
            z-index: 999999 !important;
        }
    `;
    document.head.appendChild(style);

    // ---------- 全局 Canvas ----------
    const canvas = document.createElement('canvas');
    canvas.className = 'pure-js-mouse-canvas';
    canvas.id = 'particle-canvas';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    let width, height, dpr;
    let isMobile = false;

    // 粒子容器
    const trailParticles = [];   // 拖尾粒子
    const clickParticles = [];   // 点击粒子
    const rings = [];            // 点击扩散圆环

    let isMouseDown = false;

    // ---------- 工具函数 ----------
    const shapes = ['circle', 'diamond', 'star'];
    const shapeWeights = [0.70, 0.20, 0.10];

    const darkColors = [
        { r: 255, g: 255, b: 255, prob: 0.60 },
        { r: 190, g: 230, b: 255, prob: 0.25 },
        { r: 120, g: 190, b: 255, prob: 0.15 }
    ];
    const lightColors = [
        { r: 60, g: 75, b: 95, prob: 0.60 },
        { r: 0, g: 102, b: 204, prob: 0.25 },
        { r: 60, g: 130, b: 210, prob: 0.15 }
    ];

    function getWeightedRandom(items, weights) {
        const r = Math.random();
        let sum = 0;
        for (let i = 0; i < items.length; i++) {
            sum += weights[i];
            if (r <= sum) return items[i];
        }
        return items[0];
    }

    function easeOutQuad(t) {
        return t * (2 - t);
    }

    function getIsDark() {
        return document.documentElement.getAttribute('data-theme') === 'dark';
    }

    // ---------- 拖尾粒子类（适配时间差 dtScale） ----------
    class TrailParticle {
        constructor(x, y, isDark) {
            this.x = x + (Math.random() - 0.5) * 5;
            this.y = y + (Math.random() - 0.5) * 5;
            this.size = Math.random() * 2 + 1;
            this.life = 1;
            this.decay = Math.random() * 0.025 + 0.018;
            this.vx = (Math.random() - 0.5) * 0.4;
            this.vy = (Math.random() - 0.5) * 0.4 - 0.15;

            const hues = [200, 210, 0];
            const hue = hues[Math.floor(Math.random() * hues.length)];

            if (isDark) {
                this.color = hue === 0
                    ? `rgba(245, 248, 255,`
                    : `hsla(${hue}, 40%, 75%,`;
            } else {
                if (hue === 0) {
                    this.color = `rgba(60, 75, 95,`;
                } else {
                    this.color = `hsla(${hue}, 30%, 45%,`;
                }
            }
        }

        update(dtScale) {
            this.x += this.vx * dtScale;
            this.y += this.vy * dtScale;
            this.life -= this.decay * dtScale;
        }

        draw(ctx) {
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fillStyle = `${this.color} ${Math.max(0, this.life * 0.85)})`;
            ctx.shadowColor = 'rgba(180, 210, 255, 0.4)';
            ctx.shadowBlur = 4;
            ctx.fill();
        }
    }

    // ---------- 视口适配 ----------
    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        isMobile = width < 1024;

        if (isMobile) {
            trailParticles.length = 0;
            clickParticles.length = 0;
            rings.length = 0;
            canvas.style.display = 'none';
            return;
        } else {
            canvas.style.display = 'block';
        }

        dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    window.addEventListener('resize', resize);
    resize();

    // ---------- 事件监听 ----------
    document.addEventListener('mousedown', (e) => {
        if (isMobile) return;
        isMouseDown = true;
        const dark = getIsDark();
        for (let i = 0; i < 2; i++) {
            trailParticles.push(new TrailParticle(e.clientX, e.clientY, dark));
        }
    });

    document.addEventListener('mouseup', () => {
        isMouseDown = false;
    });

    document.addEventListener('mousemove', (e) => {
        if (isMobile || !isMouseDown) return;
        const dark = getIsDark();
        trailParticles.push(new TrailParticle(e.clientX, e.clientY, dark));
    });

    // ---------- 点击特效事件 ----------
    window.addEventListener('click', function (e) {
        if (isMobile) return;

        const x = e.clientX;
        const y = e.clientY;
        const isDark = getIsDark();
        const currentPalette = isDark ? darkColors : lightColors;
        const ringColor = isDark ? '190, 230, 255' : '0, 102, 204';

        // 扩散圆环
        rings.push({ x, y, life: 0, maxLife: 45, color: ringColor });

        // 彩色粒子
        const count = Math.floor(Math.random() * 5) + 12;
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = Math.random() * 2 + 1.2;

            const r = Math.random();
            let sum = 0;
            let baseColor = currentPalette[0];
            for (let j = 0; j < currentPalette.length; j++) {
                sum += currentPalette[j].prob;
                if (r <= sum) {
                    baseColor = currentPalette[j];
                    break;
                }
            }

            const radiusChoices = [2, 2.5, 3];
            const shape = getWeightedRandom(shapes, shapeWeights);

            const particle = {
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: radiusChoices[Math.floor(Math.random() * radiusChoices.length)],
                color: baseColor,
                life: 0,
                maxLife: Math.floor(Math.random() * 20) + 65,
                shape: shape,
                rotation: Math.random() * Math.PI * 2,
                rotSpeed: 0
            };

            if (shape === 'diamond') particle.rotSpeed = 0.05;
            if (shape === 'star') particle.rotSpeed = 0.08;

            clickParticles.push(particle);
        }
    });

    // ---------- 基于时间的渲染循环 ----------
    let lastTime = performance.now();
    const TARGET_FPS = 180; // 以 180 FPS 为基准参考标准
    const TARGET_INTERVAL = 1000 / TARGET_FPS; // 每帧约 5.556ms

    function animate(currentTime) {
        if (isMobile) {
            requestAnimationFrame(animate);
            return;
        }

        const now = currentTime || performance.now();
        // 限制最大 delta 为 100ms，防止卡顿或切后台回来时瞬间跳跃
        const delta = Math.min(now - lastTime, 100);
        lastTime = now;

        // 当前帧相对于 180 FPS 的时间缩放系数
        const dtScale = delta / TARGET_INTERVAL;

        ctx.clearRect(0, 0, width, height);

        // 1. 绘制扩散圆环
        for (let i = rings.length - 1; i >= 0; i--) {
            const r = rings[i];
            r.life += dtScale;
            if (r.life > r.maxLife) {
                rings.splice(i, 1);
                continue;
            }
            const progress = r.life / r.maxLife;
            const ease = easeOutQuad(progress);
            const currentRadius = 4 + (45 - 4) * ease;
            const alpha = 0.3 * (1 - progress);

            ctx.beginPath();
            ctx.arc(r.x, r.y, currentRadius, 0, Math.PI * 2);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = `rgba(${r.color}, ${Math.max(0, alpha)})`;
            ctx.stroke();
        }

        // 2. 绘制点击粒子
        for (let i = clickParticles.length - 1; i >= 0; i--) {
            const p = clickParticles[i];
            p.life += dtScale;
            if (p.life > p.maxLife) {
                clickParticles.splice(i, 1);
                continue;
            }

            // 指数衰减（保证不同帧率下的累加阻力和缩小比例完全一致）
            const friction = Math.pow(0.965, dtScale);
            const shrink = Math.pow(0.99, dtScale);

            p.vx *= friction;
            p.vy *= friction;
            p.vy += 0.07 * dtScale;
            p.x += p.vx * dtScale;
            p.y += p.vy * dtScale;
            p.radius *= shrink;
            p.rotation += p.rotSpeed * dtScale;

            const alpha = Math.max(0, 1 - (p.life / p.maxLife));
            const colorStr = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${alpha})`;

            ctx.save();
            ctx.shadowBlur = 8;
            ctx.shadowColor = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${alpha * 0.7})`;
            ctx.fillStyle = colorStr;
            ctx.strokeStyle = colorStr;
            ctx.lineWidth = 1;

            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);

            if (p.shape === 'circle') {
                ctx.beginPath();
                ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
                ctx.fill();
            } else if (p.shape === 'diamond') {
                ctx.beginPath();
                ctx.moveTo(0, -p.radius * 1.3);
                ctx.lineTo(p.radius * 0.9, 0);
                ctx.lineTo(0, p.radius * 1.3);
                ctx.lineTo(-p.radius * 0.9, 0);
                ctx.closePath();
                ctx.fill();
            } else if (p.shape === 'star') {
                ctx.beginPath();
                ctx.moveTo(-p.radius * 1.3, 0);
                ctx.lineTo(p.radius * 1.3, 0);
                ctx.moveTo(0, -p.radius * 1.3);
                ctx.lineTo(0, p.radius * 1.3);
                ctx.stroke();
            }

            ctx.restore();
        }

        // 3. 绘制拖尾粒子
        for (let i = trailParticles.length - 1; i >= 0; i--) {
            const p = trailParticles[i];
            p.update(dtScale);
            p.draw(ctx);
            if (p.life <= 0) {
                trailParticles.splice(i, 1);
            }
        }

        requestAnimationFrame(animate);
    }

    requestAnimationFrame(animate);
})();


    
// ==========================================
// 鼠标指针 (JS 驱动变量 - 性能优化版)
// ==========================================
/*
(function() {
  var s = document.createElement('script');
  s.src = '/image/cursor/ani-cursor.js';
  s.onload = function() {
    var lib = window['ani-cursor.js'];
    if (!lib || !lib.LoadANICursorPromise) return;
    var B = '/image/cursor/';
    var urls = {
      arrow:  B + encodeURIComponent('arrow.ani'),
      beam:   B + encodeURIComponent('beam.ani'),
      select: B + encodeURIComponent('select.ani')
    };
    var n = 0, info = {};
    function go(key) {
      lib.LoadANICursorPromise(urls[key]).then(function(r) {
        info[key] = r; if (++n === 3) build();
      });
    }
    go('arrow'); go('beam'); go('select');

    function createCursorPlayer(aniInfo) {
      if (!aniInfo) return null;
      var totalTime = aniInfo.totalRoundTime || 1000;
      var str = aniInfo.KeyFrameContent || '';
      var regex = /([\d.]+)%\s*\{\s*cursor:\s*([^;]+);?/g;
      var frames = [];
      var match;
      while ((match = regex.exec(str)) !== null) {
        frames.push({
          time: (parseFloat(match[1]) / 100) * totalTime,
          value: match[2].trim()
        });
      }
      frames.sort(function(a, b) { return a.time - b.time; });

      return {
        totalTime: totalTime,
        frames: frames,
        getValueAt: function(nowMs) {
          if (!frames.length) return 'auto';
          var t = nowMs % totalTime;
          var currentVal = frames[0].value;
          for (var i = 0; i < frames.length; i++) {
            if (t >= frames[i].time) {
              currentVal = frames[i].value;
            } else {
              break;
            }
          }
          return currentVal;
        }
      };
    }

    function build() {
      var playerA = createCursorPlayer(info.arrow);
      var playerB = createCursorPlayer(info.beam);
      var playerC = createCursorPlayer(info.select);

      var tSel = [
        'input:not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"])',
        'textarea','p','span','h1','h2','h3','h4','h5','h6',
        'li','td','th','label','blockquote','pre','code',
        '.link-desc','.link-name',
        '.brand-headline','.brand-desc',
        '.welcome-title','.welcome-tagline','.welcome-bio'
      ].join(',');

      var pSel = [
        'a','button',
        '[role="button"]','summary',
        '.back-to-top',
        '.welcome-overlay',
        '.welcome-theme-toggle',
        '.welcome-mascot-credit',
        '.nav-item',
        '#nav-music',
        '.header-logo',
        '.footer-provider','a.footer-provider',
        '.gateway-home-btn',
        '.gateway-switch a',
        'input[type="submit"]','input[type="button"]',
        'input[type="checkbox"]','input[type="radio"]',
        'select','label[for]',
        '.slider-btn','.swiper-button-next','.swiper-button-prev'
      ].join(',');

      // ⚡ 优化 1：移除 body * 全局强制继承，靠自然的 CSS 继承机制传递，大幅降低渲染引擎开销
      var css = '';
      css += 'html, body { cursor: var(--cur-arrow, auto) !important; }\n';
      css += tSel + ' { cursor: var(--cur-beam, text) !important; }\n';
      css += pSel + ' { cursor: var(--cur-select, pointer) !important; }\n';

      var style = document.createElement('style');
      style.id = 'ani-cursor-styles';
      style.textContent = css;
      document.head.appendChild(style);

      var lastA = '', lastB = '', lastC = '';
      var rootStyle = document.documentElement.style;

      // ⚡ 优化 2：监听 Resize 事件，窗口调整大小时临时防抖暂停变量更新，避免 F12 刷屏
      var isResizing = false;
      var resizeTimer = null;
      window.addEventListener('resize', function() {
        isResizing = true;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function() {
          isResizing = false;
        }, 150);
      });

      function tick() {
        // 缩放窗口期间不更新 CSS 变量，解决 F12 疯狂发请求的问题
        if (!isResizing) {
          var now = performance.now();

          if (playerA) {
            var valA = playerA.getValueAt(now);
            if (valA !== lastA) {
              lastA = valA;
              rootStyle.setProperty('--cur-arrow', valA);
            }
          }

          if (playerB) {
            var valB = playerB.getValueAt(now);
            if (valB !== lastB) {
              lastB = valB;
              rootStyle.setProperty('--cur-beam', valB);
            }
          }

          if (playerC) {
            var valC = playerC.getValueAt(now);
            if (valC !== lastC) {
              lastC = valC;
              rootStyle.setProperty('--cur-select', valC);
            }
          }
        }

        requestAnimationFrame(tick);
      }

      requestAnimationFrame(tick);
    }
  };
  document.head.appendChild(s);
})();
*/


(function () {
    // 1. 动态注入 CSS 样式（防闪烁 + 确保置底）
    const style = document.createElement('style');
    style.textContent = `
        #geuo-bg-container {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            z-index: 0;
            pointer-events: none;
            overflow: hidden;
        }
        #geuo-particle-canvas {
            display: block;
            width: 100%;
            height: 100%;
        }
    `;
    (document.head || document.documentElement).appendChild(style);

    // 2. 初始化 DOM 节点与 Canvas 逻辑
    function init() {
        if (document.getElementById('geuo-bg-container')) return;

        const container = document.createElement('div');
        container.id = 'geuo-bg-container';

        const canvas = document.createElement('canvas');
        canvas.id = 'geuo-particle-canvas';
        container.appendChild(canvas);

        const targetParent = document.body || document.documentElement;
        targetParent.appendChild(container);

        const ctx = canvas.getContext('2d');
        let width, height, cols, rows;
        const fontSize = 16;
        let buffer1, buffer2;
        let mouseX = -100, mouseY = -100;
        let mouseVx = 0, mouseVy = 0;
        let isMouseMoving = false;
        let mouseStopTimer = null;
        let lastTime = 0;
        const targetFPS = 60;
        const frameInterval = 1000 / targetFPS;
        let geuoMap = [];
        let lastGeuoSwitchTime = 0;
        const GEUO_COUNT = 5;
        const GEUO_SWITCH_INTERVAL = 8000;
        const rippleChars = [
            '/', '\\', '{', '}', '<', '>', '[', ']', '(', ')',
            '1', '0', ':', '.', ';', '*', '+', '-', '=', '|',
            '~', '^', '#', '%', '&', '?'
        ];
        let charStateMap = [];

        // 绑定你网站的 data-theme 判断逻辑
        function getIsDark() {
            return document.documentElement.getAttribute('data-theme') === 'dark';
        }

        function initCanvas() {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
            cols = Math.floor(width / fontSize);
            rows = Math.floor(height / fontSize);
            buffer1 = new Float32Array(cols * rows);
            buffer2 = new Float32Array(cols * rows);
            charStateMap = new Array(cols * rows);
            for (let i = 0; i < cols * rows; i++) {
                charStateMap[i] = { char: '/', lastChange: 0, active: false };
            }
            refreshGeuoPositions();
        }

        function refreshGeuoPositions() {
            geuoMap = new Array(cols * rows).fill(null);
            let placed = 0;
            let attempts = 0;
            while (placed < GEUO_COUNT && attempts < 200) {
                attempts++;
                const r = Math.floor(Math.random() * (rows - 2)) + 1;
                const c = Math.floor(Math.random() * (cols - 6)) + 1;
                const baseIdx = r * cols + c;
                if (!geuoMap[baseIdx] && !geuoMap[baseIdx + 1] && !geuoMap[baseIdx + 2] && !geuoMap[baseIdx + 3]) {
                    geuoMap[baseIdx] = 'G';
                    geuoMap[baseIdx + 1] = 'e';
                    geuoMap[baseIdx + 2] = 'u';
                    geuoMap[baseIdx + 3] = 'o';
                    placed++;
                }
            }
        }

        function getSpatialHash(x, y, seed) {
            const n = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453;
            return n - Math.floor(n);
        }

        function injectEnergy(x, y, amount) {
            const cx = Math.floor(x / fontSize);
            const cy = Math.floor(y / fontSize);
            if (cx > 0 && cx < cols - 1 && cy > 0 && cy < rows - 1) {
                buffer1[cy * cols + cx] += amount;
            }
        }

        function animateCanvas(currentTime) {
            if (!lastTime) lastTime = currentTime;
            const deltaTime = currentTime - lastTime;

            if (deltaTime < 10 && lastTime !== currentTime) {
                requestAnimationFrame(animateCanvas);
                return;
            }
            const timeScale = deltaTime / frameInterval || 1;
            lastTime = currentTime;

            if (currentTime - lastGeuoSwitchTime > GEUO_SWITCH_INTERVAL) {
                refreshGeuoPositions();
                lastGeuoSwitchTime = currentTime;
            }

            if (isMouseMoving) {
                injectEnergy(mouseX, mouseY, 8);
            } else if (Math.abs(mouseVx) > 0.02 || Math.abs(mouseVy) > 0.02) {
                mouseX += mouseVx * timeScale;
                mouseY += mouseVy * timeScale;
                mouseVx *= Math.pow(0.88, timeScale);
                mouseVy *= Math.pow(0.88, timeScale);
                injectEnergy(mouseX, mouseY, 4);
            }

            const currentMouseCol = mouseX / fontSize;
            const currentMouseRow = mouseY / fontSize;
            const MAX_EFFECT_RADIUS = 12;

            for (let y = 1; y < rows - 1; y++) {
                for (let x = 1; x < cols - 1; x++) {
                    const idx = y * cols + x;
                    const dx = x - currentMouseCol;
                    const dy = y - currentMouseRow;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    const neighbors = buffer1[idx - 1] + buffer1[idx + 1] + buffer1[idx - cols] + buffer1[idx + cols];
                    let val = (neighbors * 0.42 - buffer2[idx]) * Math.pow(0.92, timeScale);
                    if (dist > MAX_EFFECT_RADIUS) {
                        val *= Math.pow(0.75, timeScale);
                    }
                    if (!isMouseMoving && Math.abs(mouseVx) <= 0.02 && Math.abs(mouseVy) <= 0.02) {
                        val *= Math.pow(0.93, timeScale);
                        if (Math.abs(val) < 0.01) val = 0;
                    }
                    buffer2[idx] = val;
                }
            }

            for (let x = 0; x < cols; x++) {
                buffer2[x] = 0;
                buffer2[(rows - 1) * cols + x] = 0;
            }
            for (let y = 0; y < rows; y++) {
                buffer2[y * cols] = 0;
                buffer2[y * cols + (cols - 1)] = 0;
            }

            const temp = buffer1;
            buffer1 = buffer2;
            buffer2 = temp;

            ctx.clearRect(0, 0, width, height);
            ctx.font = '14px monospace';
            ctx.textBaseline = 'top';

            // 不是深色即判定为浅色模式
            const light = !getIsDark();

            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const idx = y * cols + x;
                    const energy = Math.abs(buffer1[idx]);
                    const state = charStateMap[idx];
                    let char = geuoMap[idx];

                    if (!char) {
                        const interval = 300;
                        if (!state.active) {
                            if (energy > 0.08) {
                                state.active = true;
                                state.lastChange = currentTime;
                                const hash = getSpatialHash(x, y, Math.floor(currentTime / interval));
                                state.char = rippleChars[Math.floor(hash * rippleChars.length)];
                            } else {
                                state.char = '/';
                            }
                        } else {
                            if (energy < 0.02 && (currentTime - state.lastChange > interval)) {
                                state.active = false;
                                state.char = '/';
                            } else {
                                if (currentTime - state.lastChange > interval) {
                                    const hash = getSpatialHash(x, y, Math.floor(currentTime / interval));
                                    state.char = rippleChars[Math.floor(hash * rippleChars.length)];
                                    state.lastChange = currentTime;
                                }
                            }
                        }
                        char = state.char;
                    }

                    if (energy < 0.02 && !state.active) {
                        // 浅色模式静态：淡化透明度至 0.06
                        ctx.fillStyle = light ? 'rgba(160, 160, 170, 0.1)' : 'rgba(70, 70, 78, 0.14)';
                    } else {
                        const norm = Math.min(1, energy / 6);
                        const highlight = Math.pow(norm, 0.7);
                        const noise = (getSpatialHash(x, y, 0) - 0.5) * 12;
                        if (light) {
                            // 浅色模式涟漪：降低高亮对比度和 Alpha (0.08 ~ 0.23)
                            const gray = Math.max(80, Math.min(140, Math.floor(120 - highlight * 60 + noise)));
                            const alpha = 0.08 + highlight * 0.15;
                            ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray}, ${alpha})`;
                        } else {
                            const gray = Math.min(165, Math.max(85, Math.floor(85 + highlight * 60 + noise)));
                            const alpha = 0.2 + highlight * 0.5;
                            ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray}, ${alpha})`;
                        }
                    }
                    ctx.fillText(char, x * fontSize, y * fontSize);
                }
            }
            requestAnimationFrame(animateCanvas);
        }

        function onMouseMoveCanvas(e) {
            mouseVx = (e.clientX - mouseX) * 0.3;
            mouseVy = (e.clientY - mouseY) * 0.3;
            mouseX = e.clientX;
            mouseY = e.clientY;
            isMouseMoving = true;
            clearTimeout(mouseStopTimer);
            mouseStopTimer = setTimeout(() => { isMouseMoving = false; }, 700);
        }

        function onTouchMoveCanvas(e) {
            if (e.touches.length > 0) {
                const touch = e.touches[0];
                mouseVx = (touch.clientX - mouseX) * 0.3;
                mouseVy = (touch.clientY - mouseY) * 0.3;
                mouseX = touch.clientX;
                mouseY = touch.clientY;
                isMouseMoving = true;
                clearTimeout(mouseStopTimer);
                mouseStopTimer = setTimeout(() => { isMouseMoving = false; }, 700);
            }
        }

        function onTouchEndCanvas() {
            isMouseMoving = false;
        }

        document.addEventListener('mousemove', onMouseMoveCanvas, { passive: true });
        document.addEventListener('touchmove', onTouchMoveCanvas, { passive: true });
        document.addEventListener('touchend', onTouchEndCanvas);
        document.addEventListener('touchcancel', onTouchEndCanvas);
        window.addEventListener('resize', initCanvas);

        initCanvas();
        animateCanvas(performance.now());
    }

    init();
})();



/*
(() => {
  const css = `
    .bg-txt { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
    .bg-txt span { position: absolute; font-weight: bold; opacity: 0.8; user-select: none; }
  `;
  document.head.appendChild(document.createElement('style')).textContent = css;

  const box = document.body.appendChild(document.createElement('div'));
  box.className = 'bg-txt';

  const words = [ 'Test', '测试', 'Test', 'Test', '测试'];
  const colors = ['#3fc7f4', '#7448ec', '#248431', '#393b93', '#3b82f6', '#06b6d4', '#10b981', '#eab308'];

  for (let i = 0; i < 100; i++) {
    const el = document.createElement('span');
    el.textContent = words[Math.floor(Math.random() * words.length)];
    el.style.color = colors[Math.floor(Math.random() * colors.length)];
    el.style.left = Math.random() * 90 + 'vw';
    el.style.top = Math.random() * 90 + 'vh';
    el.style.fontSize = Math.random() * 24 + 14 + 'px';
    el.style.transform = `rotate(${Math.random() * 60 - 30}deg)`;
    box.appendChild(el);
  }
})();   
*/


/*=======================浏览器检测======================*/
(function () {
  // 1. 判断是否为微信或 QQ 内置浏览器
  const ua = navigator.userAgent.toLowerCase();
  const isWeChat = /micromessenger/i.test(ua);
  const isQQ = /qq\//i.test(ua); // 匹配 QQ 内置浏览器环境

  // 如果既不是微信也不是QQ，或者用户之前已经选择关闭，直接跳过
  if ((!isWeChat && !isQQ) || localStorage.getItem('hide_inapp_browser_warning')) {
    return;
  }

  // 2. 动态注入 CSS 样式（包含高斯模糊与毛玻璃弹窗）
  const style = document.createElement('style');
  style.textContent = `
.inapp-warning-overlay { 
  position: fixed; 
  top: 0; 
  left: 0; 
  width: 100vw; 
  height: 100vh; 
  z-index: 999999; 
  backdrop-filter: blur(10px); 
  -webkit-backdrop-filter: blur(10px); 
  display: flex; 
  align-items: center; 
  justify-content: center; 
  background: rgba(0, 0, 0, 0.2); 
  padding: 20px; 
  box-sizing: border-box; 
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; 
  /* 遮罩层渐变过渡 */
  transition: opacity 0.3s ease, visibility 0.3s ease;
} 

/* 隐藏状态：给 overlay 加上 .is-hidden 即可触发淡出隐藏 */
.inapp-warning-overlay.is-hidden {
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}

.inapp-warning-card { 
  background: rgba(255, 255, 255, 0.75); 
  border: 1px solid rgba(255, 255, 255, 0.3); 
  backdrop-filter: blur(12px); 
  -webkit-backdrop-filter: blur(12px); 
  border-radius: 24px; 
  padding: 24px; 
  max-width: 360px; 
  width: 100%; 
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15); 
  text-align: center; 
  color: #333; 
  
  /* 卡片进场与缩放动画 */
  animation: cardPopIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease;
} 

/* 隐藏状态下的卡片缩放与透明度变化 */
.inapp-warning-overlay.is-hidden .inapp-warning-card {
  transform: scale(0.85) translateY(10px);
  opacity: 0;
}

.inapp-warning-title { 
  font-size: 18px; 
  font-weight: 600; 
  margin-bottom: 12px; 
  color: #f17386; 
} 

.inapp-warning-desc { 
  font-size: 14px; 
  line-height: 1.6; 
  color: #555; 
  margin-bottom: 20px; 
  text-align: left; 
} 

.inapp-warning-btn { 
  background: #9c9b9b; 
  color: #fff; 
  border: none; 
  padding: 10px 20px; 
  border-radius: 10px; 
  font-size: 14px; 
  font-weight: 500; 
  cursor: pointer; 
  width: 100%; 
  outline: none; 
  /* 扩展 transition 支持背景色与微动效果 */
  transition: background-color 0.2s ease, transform 0.1s ease; 
} 

/* 按钮悬停变色 */
.inapp-warning-btn:hover { 
  background: #757575; 
} 

/* 按钮点击反馈 */
.inapp-warning-btn:active { 
  background: #7c9090; 
  transform: scale(0.98); 
}

/* 进场 Keyframes 动画 */
@keyframes cardPopIn {
  from {
    opacity: 0;
    transform: scale(0.9) translateY(15px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

  `;
  document.head.appendChild(style);

  // 3. 构建 HTML 弹窗节点
  const overlay = document.createElement('div');
  overlay.className = 'inapp-warning-overlay';
  overlay.innerHTML = `
    <div class="inapp-warning-card">
      <div class="inapp-warning-title">浏览器兼容性</div>
      <div class="inapp-warning-desc">
        检测到您正在使用 <strong>${isWeChat ? '微信' : 'QQ'} 内置浏览器</strong>。<br><br>
        该浏览器渲染内核可能导致动画丢失、页面卡顿。建议点击右上角 <strong>「...」</strong> 选择 <strong>「在浏览器打开」</strong> (如 Chrome / Safari)。
      </div>
      <button class="inapp-warning-btn" id="closeInAppWarning">我知道了，继续访问</button>
    </div>
  `;

  // 4. 挂载节点并绑定关闭事件
  const init = () => {
    document.body.appendChild(overlay);
    document.getElementById('closeInAppWarning').addEventListener('click', () => {
      overlay.remove();
      // 使用 localStorage 记录，关闭后永不再弹（若希望每次重新打开软件时再弹，换成 sessionStorage）
      localStorage.setItem('hide_inapp_browser_warning', 'true');
    });
  };

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();


/*========================================================*/

