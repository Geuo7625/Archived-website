/* ============================================================
 * index.js — Geuo 个人站单页核心物理交互控制引擎（去除 JS 模糊干扰与实时 Snap 修复版）
 * ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  // ============================================================
  // 1. 全屏高阻尼惯性滚动状态机（时间归一化无缝环形引擎）
  // ============================================================
  let currentPage = 0; // 虚拟无限页码
  let targetProgress = 0; // 虚拟目标进度
  let currentProgress = 0; // 虚拟当前渐变进度
  let gestureDelta = 0;
  let snapTimeout = null;

  const sections = document.querySelectorAll(".scroll-section");
  const totalPages = sections.length;

  const scrollbar = document.getElementById("customScrollbar");
  const scrollThumb = document.getElementById("scrollThumb");
  const GESTURE_MAX = 720;

  let lastTime = performance.now();

  function animationLoop(nowTime) {
    const currentTime = nowTime || performance.now();
    const deltaTime = Math.min(currentTime - lastTime, 64);
    lastTime = currentTime;

    const frameRatio = deltaTime * 0.18;
    const lerpFactor = 1 - Math.pow(0.925, frameRatio);

    currentProgress += (targetProgress - currentProgress) * lerpFactor;

    // 环状空间映射
    const wrappedProgress =
      ((currentProgress % totalPages) + totalPages) % totalPages;

    // 🌟 核心修复 1：实时根据当前视口位置给最接近的 Section 添加 active-snap 类
    const currentActiveIndex = Math.round(wrappedProgress) % totalPages;

    sections.forEach((section, index) => {
      let diff = index - wrappedProgress;
      diff =
        ((((diff + totalPages / 2) % totalPages) + totalPages) % totalPages) -
        totalPages / 2;

      // 实时切换 active-snap，让 CSS 交错动画在滚入视口时第一时间触发
      if (index === currentActiveIndex) {
        section.classList.add("active-snap");
      } else {
        section.classList.remove("active-snap");
      }

      if (Math.abs(diff) < 1.0) {
        const opacity = 1.0 - Math.abs(diff);
        const translateY = diff * 90;
        const scale = 1.0 - Math.abs(diff) * 0.04;

        section.style.opacity = opacity;
        section.style.transform = `translateY(${translateY}px) scale(${scale})`;
        // 🌟 核心修复 2：完全移除 JS 写入的 section.style.filter，交给 CSS 处理
        section.style.filter = "";
        section.style.pointerEvents = Math.abs(diff) < 0.4 ? "auto" : "none";
        section.style.visibility = "visible";
      } else {
        section.style.opacity = 0;
        section.style.visibility = "hidden";
        section.style.pointerEvents = "none";
        section.style.filter = "";
      }
    });

    updateScrollbarThumb(wrappedProgress);

    if (
      gestureDelta === 0 &&
      Math.abs(targetProgress - currentProgress) < 0.001
    ) {
      const actualPage = ((currentPage % totalPages) + totalPages) % totalPages;
      currentProgress = actualPage;
      targetProgress = actualPage;
      currentPage = actualPage;
    }

    requestAnimationFrame(animationLoop);
  }
  requestAnimationFrame(animationLoop);

  function processGesture(delta) {
    showScrollbarTemporarily();
    gestureDelta += delta;
    if (gestureDelta > GESTURE_MAX) gestureDelta = GESTURE_MAX;
    if (gestureDelta < -GESTURE_MAX) gestureDelta = -GESTURE_MAX;

    targetProgress = currentPage + (gestureDelta / GESTURE_MAX) * 0.45;
  }

  function lockTargetPage() {
    const isMobile = window.innerWidth <= 1024;
    const snapThreshold = isMobile ? 0.06 : 0.22;

    const ratio = gestureDelta / GESTURE_MAX;

    if (ratio >= snapThreshold) {
      currentPage++;
    } else if (ratio <= -snapThreshold) {
      currentPage--;
    }
    gestureDelta = 0;
    targetProgress = currentPage;
  }

  // ============================================================
  // 鼠标滚轮与触摸屏拦截
  // ============================================================
  window.addEventListener(
    "wheel",
    (e) => {
      const actualCurrentPage =
        ((currentPage % totalPages) + totalPages) % totalPages;
      const activeSection = sections[actualCurrentPage];

      const canScroll = activeSection.scrollHeight > activeSection.clientHeight;
      const atTop = activeSection.scrollTop <= 1;
      const atBottom =
        Math.ceil(activeSection.scrollTop + activeSection.clientHeight) >=
        activeSection.scrollHeight - 1;

      if (canScroll) {
        if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) {
          return;
        }
      }

      e.preventDefault();
      processGesture(e.deltaY * 1.1);
      clearTimeout(snapTimeout);
      snapTimeout = setTimeout(lockTargetPage, 65);
    },
    { passive: false },
  );

  let touchStartY = 0;
  window.addEventListener(
    "touchstart",
    (e) => {
      touchStartY = e.touches[0].clientY;
    },
    { passive: true },
  );

  window.addEventListener(
    "touchmove",
    (e) => {
      if (!e.touches.length) return;
      const currentY = e.touches[0].clientY;
      const deltaY = touchStartY - currentY;

      const actualCurrentPage =
        ((currentPage % totalPages) + totalPages) % totalPages;
      const activeSection = sections[actualCurrentPage];

      const canScroll = activeSection.scrollHeight > activeSection.clientHeight;
      const atTop = activeSection.scrollTop <= 1;
      const atBottom =
        Math.ceil(activeSection.scrollTop + activeSection.clientHeight) >=
        activeSection.scrollHeight - 1;

      if (canScroll) {
        if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) {
          touchStartY = currentY;
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      const isMobile = window.innerWidth <= 1024;
      const sensitivity = isMobile ? 1.5 : 1.5;

      processGesture(deltaY * sensitivity);
      touchStartY = currentY;
    },
    { passive: false },
  );

  window.addEventListener("touchend", lockTargetPage, { passive: true });

  // ============================================================
  // 2. 高斯模糊动态滚动条管理
  // ============================================================
  let barVisibilityTimer = null;
  function showScrollbarTemporarily() {
    if (!scrollbar) return;
    scrollbar.classList.add("visible");
    clearTimeout(barVisibilityTimer);
    barVisibilityTimer = setTimeout(() => {
      scrollbar.classList.remove("visible");
    }, 1200);
  }

  function updateScrollbarThumb(wrappedProgress) {
    if (!scrollbar || !scrollThumb) return;
    const trackHeight = scrollbar.clientHeight;
    const thumbHeight = trackHeight / totalPages;
    scrollThumb.style.height = `${thumbHeight}px`;

    let scrollbarProgress = wrappedProgress;
    if (wrappedProgress > totalPages - 1) {
      const overflow = wrappedProgress - (totalPages - 1);
      scrollbarProgress = (totalPages - 1) * (1 - overflow);
    }

    scrollThumb.style.transform = `translateY(${scrollbarProgress * thumbHeight}px)`;
  }

  // ============================================================
  // 3. 页面路由导航
  // ============================================================
  function navigateToPage(targetActualIndex) {
    const wrappedCurrent =
      ((currentPage % totalPages) + totalPages) % totalPages;
    let diff = targetActualIndex - wrappedCurrent;
    diff =
      ((((diff + totalPages / 2) % totalPages) + totalPages) % totalPages) -
      totalPages / 2;

    currentPage = currentPage + diff;
    targetProgress = currentPage;
    gestureDelta = 0;
  }

  const scrollHintP1 = document.getElementById("scrollHintP1");
  if (scrollHintP1)
    scrollHintP1.addEventListener("click", () => navigateToPage(1));

  const scrollHintP2 = document.getElementById("scrollHintP2");
  if (scrollHintP2)
    scrollHintP2.addEventListener("click", () => navigateToPage(2));

  // ============================================================
  // 4. 慢速终端打字机效果
  // ============================================================
  const heroTitleEl = document.getElementById("heroTitle");
  const titleCursor = document.getElementById("titleCursor");

  function startSlowTyping() {
    if (!heroTitleEl) return;
    heroTitleEl.innerHTML = "";
    if (titleCursor) {
      titleCursor.style.display = "inline-block";
      heroTitleEl.appendChild(titleCursor);
    }

    const segments = [
      { text: "Welcome to ", highlight: false },
      { text: "Geuo's", highlight: true },
      { text: " Space", highlight: false },
    ];

    let allChars = [];
    segments.forEach((seg) => {
      for (let c of seg.text) {
        allChars.push({ char: c, highlight: seg.highlight });
      }
    });

    let currentSpan = null;
    let currentTextNode = null;

    function typeCharStep(index) {
      if (index >= allChars.length) {
        setTimeout(initializeTextProximityEffect, 200);
        return;
      }
      const item = allChars[index];

      if (item.highlight) {
        if (!currentSpan) {
          currentSpan = document.createElement("span");
          currentSpan.className = "highlight";
          heroTitleEl.insertBefore(currentSpan, titleCursor);
          currentTextNode = null;
        }
        currentSpan.textContent += item.char;
      } else {
        currentSpan = null;
        if (!currentTextNode) {
          currentTextNode = document.createTextNode(item.char);
          heroTitleEl.insertBefore(currentTextNode, titleCursor);
        } else {
          currentTextNode.textContent += item.char;
        }
      }

      const progress = index / (allChars.length - 1 || 1);
      const easeFactor = 0.7 + Math.abs(progress - 0.5) * 0.6;
      let currentDelay = 110 * easeFactor + (Math.random() * 40 - 15);
      if (item.char === " ") currentDelay *= 0.5;
      if (/[',.]/.test(item.char)) currentDelay += 350;

      setTimeout(() => typeCharStep(index + 1), Math.max(30, currentDelay));
    }

    setTimeout(() => {
      typeCharStep(0);
    }, 900);
  }

  startSlowTyping();

  // ============================================================
  // 5. 鼠标近接距离悬浮偏移算法
  // ============================================================
  function initializeTextProximityEffect() {
    if (!heroTitleEl) return;
    const childNodes = Array.from(heroTitleEl.childNodes);

    childNodes.forEach((node) => {
      if (node.id === "titleCursor") return;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        const fragment = document.createDocumentFragment();
        for (let char of text) {
          const span = document.createElement("span");
          span.className = "prox-char";
          span.innerHTML = char === " " ? "&nbsp;" : char;
          fragment.appendChild(span);
        }
        heroTitleEl.replaceChild(fragment, node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.classList.contains("highlight")) {
          node.classList.add("prox-char");
        }
      }
    });

    const charSpans = heroTitleEl.querySelectorAll(".prox-char");
    const triggerRadius = 160;
    const maxOffsetUp = 5;

    window.addEventListener("mousemove", (e) => {
      const actualCurrentPage =
        ((currentPage % totalPages) + totalPages) % totalPages;
      if (actualCurrentPage !== 0) return;

      const mouseX = e.clientX;
      const mouseY = e.clientY;

      charSpans.forEach((span) => {
        const rect = span.getBoundingClientRect();
        const spanCenterX = rect.left + rect.width / 2;
        const spanCenterY = rect.top + rect.height / 2;
        const distance = Math.hypot(mouseX - spanCenterX, mouseY - spanCenterY);

        if (distance < triggerRadius) {
          const ratio = 1 - distance / triggerRadius;
          const easeRatio = Math.sin((ratio * Math.PI) / 2);
          const currentOffset = easeRatio * maxOffsetUp;
          span.style.transform = `translateY(${-currentOffset}px)`;
        } else {
          span.style.transform = `translateY(0px)`;
        }
      });
    });

    document.addEventListener("mouseleave", () => {
      charSpans.forEach((span) => (span.style.transform = `translateY(0px)`));
    });
  }

  // ============================================================
  // 6. 点击拦截与一言数据流
  // ============================================================
  const exploreBtn = document.getElementById("exploreBtn");

  const hitokotoEl = document.getElementById("hitokoto");
  let hitokotoLock = false;

  async function fetchPureHitokoto() {
    if (!hitokotoEl || hitokotoLock) return;
    hitokotoLock = true;
    hitokotoEl.classList.add("blur-effect");
    try {
      const res = await fetch("https://v1.hitokoto.cn/?c=d&c=i&c=k");
      const data = await res.json();
      setTimeout(() => {
        hitokotoEl.classList.remove("blur-effect");
        hitokotoEl.textContent = data.hitokoto;
        hitokotoLock = false;
      }, 400);
    } catch (err) {
      setTimeout(() => {
        hitokotoEl.classList.remove("blur-effect");
        hitokotoEl.textContent = "衔流不止，自成星海。";
        hitokotoLock = false;
      }, 400);
    }
  }
  setTimeout(fetchPureHitokoto, 2200);
  if (hitokotoEl) hitokotoEl.addEventListener("click", fetchPureHitokoto);

  // ============================================================
  // 7. 实时在线状态同步
  // ============================================================
  const statusIndicator = document.getElementById("statusIndicator");
  const statusText = document.getElementById("statusText");

  if (statusIndicator && statusText) {
    const isHttps = window.location.protocol === "https:";
    const wsProtocol = isHttps ? "wss:" : "ws:";
    const curHostname = window.location.hostname;

    const isLocal =
      curHostname === "localhost" ||
      curHostname === "127.0.0.1" ||
      curHostname.startsWith("192.168.") ||
      curHostname.startsWith("10.") ||
      curHostname.startsWith("172.");
    // 怀旧版：后端 WS 已并入主服务、旧 8080 兼容端口默认关闭。
    // 生产统一连 API 域名（与 HTTP API 一致）；本地/内网连后端主服务 3000
    const wsUrl = isLocal
      ? `${wsProtocol}//${curHostname}:3000/ws`
      : `wss://api.geuo.org/ws`;

    let ws = null;
    let lastDelayText = "";

    function updateDelayWithSlideBlur(container, oldVal, newVal) {
      container.innerHTML = ` 
                <span class="delay-scroller"> 
                    <span class="delay-num new-val">${newVal}</span> 
                    <span class="delay-num old-val">${oldVal}</span> 
                </span> 
            `;

      const scroller = container.querySelector(".delay-scroller");
      const newSp = container.querySelector(".new-val");
      const oldSp = container.querySelector(".old-val");

      scroller.style.transform = "translateY(-50%)";
      newSp.style.filter = "blur(4px)";
      newSp.style.opacity = "0";
      oldSp.style.filter = "blur(0px)";
      oldSp.style.opacity = "1";

      void scroller.offsetWidth;

      scroller.style.transition =
        "transform 0.45s cubic-bezier(0.16, 1, 0.3, 1)";
      newSp.style.transition = "filter 0.4s ease, opacity 0.4s ease";
      oldSp.style.transition = "filter 0.4s ease, opacity 0.4s ease";

      scroller.style.transform = "translateY(0)";
      newSp.style.filter = "blur(0px)";
      newSp.style.opacity = "1";
      oldSp.style.filter = "blur(4px)";
      oldSp.style.opacity = "0";

      setTimeout(() => {
        if (container.querySelector(".new-val")) {
          container.innerHTML = `<span class="delay-num">${newVal}</span>`;
        }
      }, 450);
    }

    function connectWS() {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log("Online status observer connected.");
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const sttList = Array.isArray(data.stt)
            ? data.stt
            : data.networkStatus;
          const pcStatus = sttList?.find((item) => item.id === "pc");

          if (pcStatus) {
            if (pcStatus.status === 1) {
              const newDelay =
                typeof pcStatus.ms === "number"
                  ? `${pcStatus.ms.toFixed(1)} ms`
                  : pcStatus.text || "--";

              if (!statusText.querySelector("#delayContainer")) {
                statusText.innerHTML = `<span class="status-highlight">在线</span> (<div class="delay-scroller-container" id="delayContainer"><span class="delay-num">${newDelay}</span></div>)`;
                statusText.style.color = "";
                statusIndicator.className = "status-indicator online";
                lastDelayText = newDelay;
              } else if (newDelay !== lastDelayText) {
                const container = document.getElementById("delayContainer");
                if (container) {
                  updateDelayWithSlideBlur(container, lastDelayText, newDelay);
                }
                lastDelayText = newDelay;
              }
            } else {
              statusText.innerHTML = `<span class="status-offline">不在线</span>`;
              statusText.style.color = "#9ca3af";
              statusIndicator.className = "status-indicator offline";
              lastDelayText = "";
            }
          }
        } catch (err) {
          console.error("WebSocket 帧解析失败:", err);
        }
      };

      ws.onerror = (err) => {
        console.error("WebSocket 状态同步连接失败:", err);
      };

      ws.onclose = () => {
        statusText.innerHTML = `<span class="status-offline" style="color: #f87171;">...</span>`;
        statusIndicator.className = "status-indicator offline";
        lastDelayText = "";
        setTimeout(connectWS, 5000);
      };
    }

    connectWS();
  }

   // ============================================================
  // 8. 首次加载展现 (关于我按钮先，主人在线状态后)
  // ============================================================
  const statusBannerEl = document.querySelector(".status-banner");
  // 🌟 修复：直接选择按钮本体，而不是父容器 .action-section
  const redirectBtnEl = document.querySelector(".redirect-btn");

  if (statusBannerEl) statusBannerEl.classList.add("load-entrance-prepare");
  if (redirectBtnEl) redirectBtnEl.classList.add("load-entrance-prepare");

  // 第一步：关于我按钮区域优先滑入 (1500ms)
  setTimeout(() => {
    if (redirectBtnEl) {
      redirectBtnEl.classList.add("load-entrance-active");
      setTimeout(() => {
        redirectBtnEl.classList.remove(
          "load-entrance-prepare",
          "load-entrance-active",
        );
      }, 1100);
    }
  }, 1500);

  // 第二步：主人在线状态延后滑入 (2000ms)
  setTimeout(() => {
    if (statusBannerEl) {
      statusBannerEl.classList.add("load-entrance-active");
      setTimeout(() => {
        statusBannerEl.classList.remove(
          "load-entrance-prepare",
          "load-entrance-active",
        );
      }, 1100);
    }
  }, 2000);


});

// ============================================================
// Geuo粒子
// ============================================================

(function () {
  // 1. 拦截小屏设备，屏幕宽度 <= 1024px 时直接不加载 WebGL，节省性能
  if (window.innerWidth <= 1024) return;
  // 防抖与重复注入检测
  if (window._fluidGeUoInitialized) return;
  window._fluidGeUoInitialized = true;

  // 动态加载 Three.js
  if (typeof THREE === "undefined") {
    const script = document.createElement("script");
    script.src =
      "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
    script.onload = initFluidParticles;
    document.head.appendChild(script);
  } else {
    initFluidParticles();
  }

  function initFluidParticles() {
    // 创建全局背景容器，允许事件穿透
    const container = document.createElement("div");
    container.style.position = "fixed";
    container.style.top = "0";
    container.style.left = "0";
    container.style.width = "100vw";
    container.style.height = "100vh";
    container.style.zIndex = "-1";
    container.style.pointerEvents = "none";
    container.style.overflow = "hidden";
    container.style.background = "transparent";
    document.body.appendChild(container);

    let width = window.innerWidth;
    let height = window.innerHeight;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.0));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(
      width / -2,
      width / 2,
      height / 2,
      height / -2,
      0.1,
      1000,
    );
    camera.position.z = 10;

    const baseScale = Math.min(width / 1000, 1.5);

    // 创建锚点并进行绝对居中修正
    function createCenteredTextAnchors() {
      const anchors = [];
      const addPoint = (x, y) => anchors.push({ x, y });



            // 引入全局放大系数
      const zoom = 1.2;

      // ==================== G ====================
      // 基准点向中心收拢
      const gx = -290, gy = 8;
      for (let i = 0; i <= 40; i++) {
        const angle = Math.PI * 1.65 * (i / 40) + Math.PI * 0.18;
        addPoint(gx + Math.cos(angle) * 68 * zoom, gy - Math.sin(angle) * 68 * zoom);
      }
      for (let i = 0; i <= 13; i++) {
        addPoint(gx + (i * 5.2) * zoom, gy - 8 * zoom);
      }
      for (let i = 0; i <= 9; i++) {
        addPoint(gx + 55 * zoom, gy + (-13 - i * 5) * zoom);
      }

      // ==================== E ====================
      const ex = -150, ey = -8;
      const es = 0.88 * zoom; 
      for (let i = 0; i <= 22; i++) addPoint(ex, ey + (-55 + i * 5) * es);
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        addPoint(ex + t * 90 * es, ey + (-55 + Math.sin(t * Math.PI) * 3) * es);
      }
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        addPoint(ex + t * 65 * es, ey + Math.sin(t * Math.PI) * 3 * es);
      }
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        addPoint(ex + t * 90 * es, ey + (55 - Math.sin(t * Math.PI) * 3) * es);
      }

      // ==================== U ====================
      const ux = 110, uy = 12;
      const us = 1.08 * zoom;
      for (let i = 0; i <= 42; i++) {
        const angle = Math.PI + Math.PI * (i / 42);
        addPoint(
          ux + Math.cos(angle) * 58 * us,
          uy + Math.sin(angle) * 58 * us
        );
      }
      for (let i = 0; i <= 12; i++) addPoint(ux - 58 * us, uy + i * 5 * us);
      for (let i = 0; i <= 12; i++) addPoint(ux + 58 * us, uy + 55 * us - i * 5 * us);

      // ==================== O ====================
      const ox = 330, oy = -14;
      const os = 0.9 * zoom;
      for (let i = 0; i < 40; i++) {
        const angle = Math.PI * 2 * (i / 40);
        addPoint(
          ox + Math.cos(angle) * 58 * os,
          oy + Math.sin(angle) * 58 * os
        );
      }


      // 计算边界盒并居中缩放
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      anchors.forEach((a) => {
        a.x *= baseScale;
        a.y *= baseScale;
        if (a.x < minX) minX = a.x;
        if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y;
        if (a.y > maxY) maxY = a.y;
      });
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;

      const upwardShift = 90; // 根据需要调整上移的距离，数值越大移得越高
      anchors.forEach((a) => {
        a.x -= centerX;
        a.y -= centerY - upwardShift;
      });

      return anchors;
    }

    const particles = [];
    const createParticle = (x, y, isAmbient) => {
      particles.push({
        x: x,
        y: y,
        vx: 0,
        vy: 0,
        baseX: x,
        baseY: y,
        tx: x,
        ty: y,
        id: particles.length,
        isAmbient: isAmbient,
        seed: Math.random() * Math.PI * 2,
        speed: 0.3 + Math.random() * 0.7, // 更大的速度差异
      });
    };

    const targets = createCenteredTextAnchors();
    targets.forEach((target) => {
      createParticle(target.x, target.y, false);
      for (let j = 0; j < 3; j++) {
        createParticle(
          target.x + (Math.random() - 0.5) * 25 * baseScale,
          target.y + (Math.random() - 0.5) * 25 * baseScale,
          false,
        );
      }
    });

    // 生成环境游离粒子
    for (let i = 0; i < 350; i++) {
      createParticle(
        (Math.random() - 0.5) * width * 1.5,
        (Math.random() - 0.5) * height * 1.5,
        true,
      );
    }

    const particleGeo = new THREE.CircleGeometry(1.2 * baseScale, 8);
    const alphas = new Float32Array(particles.length);
    particleGeo.setAttribute(
      "instanceAlpha",
      new THREE.InstancedBufferAttribute(alphas, 1),
    );

    // 注入着色器以支持实例级别的透明度（Alpha）变更
    const particleMat = new THREE.MeshBasicMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    particleMat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        `attribute float instanceAlpha;\nvarying float vAlpha;\n` +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <color_vertex>",
        `#include <color_vertex>\nvAlpha = instanceAlpha;`,
      );
      shader.fragmentShader = `varying float vAlpha;\n` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "vec4 diffuseColor = vec4( diffuse, opacity );",
        `vec4 diffuseColor = vec4( diffuse, vAlpha );`,
      );
    };

    const instancedMesh = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      particles.length,
    );
    const dummy = new THREE.Object3D();
    const _color = new THREE.Color();

    // 随机生成低饱和偏青色
    particles.forEach((p) => {
      const h = 0.45 + Math.random() * 0.1; // 162° ~ 198°
      const s = 0.2 + Math.random() * 0.2; // 20% ~ 40% 饱和度
      const l = 0.4 + Math.random() * 0.3; // 40% ~ 70% 亮度
      _color.setHSL(h, s, l);
      instancedMesh.setColorAt(p.id, _color);
      alphas[p.id] = p.isAmbient ? 0.2 : 0.8;
    });
    instancedMesh.instanceColor.needsUpdate = true;
    scene.add(instancedMesh);

    const mouse = { x: -9999, y: -9999, vx: 0, vy: 0 };
    const ripples = [];
    let lastRipplePos = { x: -9999, y: -9999 };

    const updateMousePos = (clientX, clientY) => {
      let currentX = clientX - width / 2;
      let currentY = -(clientY - height / 2);

      mouse.vx = currentX - mouse.x;
      mouse.vy = currentY - mouse.y;
      mouse.x = currentX;
      mouse.y = currentY;

      let mouseSpeed = Math.hypot(mouse.vx, mouse.vy);
      let distFromLastRipple = Math.hypot(
        currentX - lastRipplePos.x,
        currentY - lastRipplePos.y,
      );

      if (distFromLastRipple > 40 * baseScale && mouseSpeed > 1.0) {
        ripples.push({
          x: mouse.x,
          y: mouse.y,
          radius: 0,
          strength: Math.min(mouseSpeed * 0.05, 0.8),
          life: 1.0,
        });
        lastRipplePos = { x: mouse.x, y: mouse.y };
      }
    };

    // 事件监听挂载至 window，防止被页面其他 DOM 阻挡
    window.addEventListener("pointermove", (e) =>
      updateMousePos(e.clientX, e.clientY),
    );
    window.addEventListener("resize", () => {
      width = window.innerWidth;
      height = window.innerHeight;
      renderer.setSize(width, height);
      camera.left = width / -2;
      camera.right = width / 2;
      camera.top = height / 2;
      camera.bottom = height / -2;
      camera.updateProjectionMatrix();
    });

    const clock = new THREE.Clock();

    function updatePhysics(time) {
      for (let i = ripples.length - 1; i >= 0; i--) {
        let r = ripples[i];
        r.radius += 4.0 * baseScale;
        r.life -= 0.012;
        if (r.life <= 0) ripples.splice(i, 1);
      }

      mouse.vx *= 0.8;
      mouse.vy *= 0.8;

      const maxDevDist = 90 * baseScale; // 偏移完全透明的最大距离阈值

      particles.forEach((p) => {
        // 异构化随机波动矩阵（解耦 x/y 轴与全局关联）
        let timeFreq = time * p.speed;
        let waveX =
          Math.sin(p.baseY * 0.03 + timeFreq + p.seed * 3.1) * 8 * baseScale;
        let waveY =
          Math.cos(p.baseX * 0.04 + timeFreq * 0.8 + p.seed * 1.7) *
          8 *
          baseScale;

        // 增加次级高频噪波
        waveX += Math.sin(timeFreq * 1.5 + p.seed * 2.0) * 3 * baseScale;
        waveY += Math.cos(timeFreq * 1.2 + p.seed * 2.5) * 3 * baseScale;

        let wanderRadius = p.isAmbient ? 60 * baseScale : 4 * baseScale;
        p.tx =
          p.baseX + waveX + Math.sin(time * p.speed + p.seed) * wanderRadius;
        p.ty =
          p.baseY +
          waveY +
          Math.cos(time * p.speed * 0.8 + p.seed) * wanderRadius;

        let dxTarget = p.tx - p.x;
        let dyTarget = p.ty - p.y;
        let spring = p.isAmbient ? 0.001 : 0.008;
        let maxRestoringForce = 0.3;

        let forceX = dxTarget * spring;
        let forceY = dyTarget * spring;
        let forceMag = Math.hypot(forceX, forceY);
        if (forceMag > maxRestoringForce) {
          forceX = (forceX / forceMag) * maxRestoringForce;
          forceY = (forceY / forceMag) * maxRestoringForce;
        }
        p.vx += forceX;
        p.vy += forceY;

        ripples.forEach((r) => {
          let dx = p.x - r.x;
          let dy = p.y - r.y;
          let dist = Math.hypot(dx, dy);
          let distFromCrest = dist - r.radius;
          let waveWidth = 60 * baseScale;

          if (Math.abs(distFromCrest) < waveWidth && dist > 0.1) {
            let phase = distFromCrest / waveWidth;
            let force = Math.sin(phase * Math.PI) * r.strength * r.life;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
        });

        let mdx = p.x - mouse.x;
        let mdy = p.y - mouse.y;
        let mDist = Math.hypot(mdx, mdy);
        let influenceRadius = 80 * baseScale;

        if (mDist < influenceRadius && mDist > 0.1) {
          let effect = Math.pow(1.0 - mDist / influenceRadius, 2.0);
          let pushForce = effect * 0.04;
          p.vx += (mdx / mDist) * pushForce;
          p.vy += (mdy / mDist) * pushForce;
          p.vx += mouse.vx * effect * 0.003;
          p.vy += mouse.vy * effect * 0.003;
        }

        p.vx *= 0.76; // 稍微增加阻尼抑制过度发散
        p.vy *= 0.76;
        p.x += p.vx;
        p.y += p.vy;

        // 计算真实物理位置与原始锚点的偏移距离
        // 在 animate 循环或 updatePhysics 内部实时判断
        const isDarkMode =
          document.documentElement.getAttribute("data-theme") === "dark";

        // 根据深色模式调整基础透明度（深色模式下数值调低，例如降至原来的 40% 左右）
        let devDist = Math.hypot(p.x - p.baseX, p.y - p.baseY);
        let opacityFactor = Math.max(0.0, 1.0 - devDist / maxDevDist);

        // 深色模式下：游离粒子 0.12，文字粒子 0.3（可根据喜好微调）
        let baseAlpha = p.isAmbient
          ? isDarkMode
            ? 0.3
            : 0.4
          : isDarkMode
            ? 0.35
            : 0.85;

        alphas[p.id] = Math.max(baseAlpha * opacityFactor, 0.01);

        dummy.position.set(p.x, p.y, 0);
        dummy.updateMatrix();
        instancedMesh.setMatrixAt(p.id, dummy.matrix);
      });

      instancedMesh.instanceMatrix.needsUpdate = true;
      instancedMesh.geometry.attributes.instanceAlpha.needsUpdate = true;
    }

    function animate() {
      requestAnimationFrame(animate);
      updatePhysics(clock.getElapsedTime());
      renderer.render(scene, camera);
    }

    animate();
  }
})();
