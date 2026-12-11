(function () {
    // 1. 动态注入 CSS 样式（背景光晕 + 动画 + 适配全局）
    const style = document.createElement('style');
    style.textContent = `
        #geuo-bg-container {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            pointer-events: none;
            overflow: hidden;
            background:
                radial-gradient(ellipse 1600px 1000px at 30% 40%, rgba(80, 140, 220, 0.1) 0%, transparent 70%),
                radial-gradient(ellipse 1200px 800px at 70% 60%, rgba(110, 70, 190, 0.07) 0%, transparent 70%),
                linear-gradient(135deg, #0a0c10, #12161e);
            background-size: 150% 150%, 150% 150%, auto;
            animation: geuoBgFlow 25s ease infinite alternate;
            transition: background 0.6s ease;
        }

        @media (prefers-color-scheme: light) {
            #geuo-bg-container {
                background:
                    radial-gradient(ellipse 1400px 900px at 20% 30%, rgba(215, 225, 240, 0.32) 0%, transparent 75%),
                    radial-gradient(ellipse 1200px 800px at 80% 65%, rgba(200, 215, 235, 0.28) 0%, transparent 75%),
                    linear-gradient(135deg, #f2f4f8, #e9ecf2);
                background-size: auto, auto, auto;
                animation: none;
            }
        }

        @keyframes geuoBgFlow {
            0% { background-position: 0% 0%, 0% 0%, 0% 0%; }
            100% { background-position: 30% 20%, -20% 30%, 0% 0%; }
        }

        #geuo-particle-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
        }
    `;
    document.head.appendChild(style);

    // 2. 初始化 DOM 节点与 Canvas 逻辑
    function init() {
        if (document.getElementById('geuo-bg-container')) return;

        const container = document.createElement('div');
        container.id = 'geuo-bg-container';

        const canvas = document.createElement('canvas');
        canvas.id = 'geuo-particle-canvas';
        container.appendChild(canvas);

        document.body.appendChild(container);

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

        function isLightMode() {
            return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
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
            if (deltaTime < 10) {
                requestAnimationFrame(animateCanvas);
                return;
            }
            const timeScale = deltaTime / frameInterval;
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

            const light = isLightMode();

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
                        ctx.fillStyle = light ? 'rgba(120, 120, 130, 0.15)' : 'rgba(70, 70, 78, 0.14)';
                    } else {
                        const norm = Math.min(1, energy / 6);
                        const highlight = Math.pow(norm, 0.7);
                        const noise = (getSpatialHash(x, y, 0) - 0.5) * 12;
                        if (light) {
                            const gray = Math.max(40, Math.min(130, Math.floor(120 - highlight * 60 + noise)));
                            const alpha = 0.18 + highlight * 0.26;
                            ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray}, ${alpha})`;
                        } else {
                            const gray = Math.min(165, Math.max(85, Math.floor(85 + highlight * 60 + noise)));
                            const alpha = 0.16 + highlight * 0.26;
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
        requestAnimationFrame(animateCanvas);
    }

    // 确保 DOM 加载完成后运行
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
