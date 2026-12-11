(function () {
  const API_BASE_URL = "https://api.geuo.org";
  const TURNSTILE_SITEKEY = "0x4AAAAAAEAJzFw5203x0pX3"; // 你的密钥
  function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("show"));
    setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  // ---------- 日期格式化（带多浏览器兼容保护） ----------
  function formatDate(dateStr) {
    if (!dateStr) return "";

    let d;
    if (typeof dateStr === "string") {
      const isISO = dateStr.includes("T") || dateStr.endsWith("Z");
      const cleanStr = isISO ? dateStr : dateStr.replace(/-/g, "/");
      d = new Date(cleanStr);
    } else {
      d = new Date(dateStr);
    }

    if (isNaN(d.getTime())) return dateStr || "";

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  const viewToggleBtn = document.getElementById("viewToggleBtn");
  const sortToggleBtn = document.getElementById("sortToggleBtn");
  const sortIcon = sortToggleBtn
    ? sortToggleBtn.querySelector(".sort-icon")
    : null;
  const commentStage = document.getElementById("commentStage");
  const listStage = document.getElementById("listStage");
  const timeTooltip = document.getElementById("time-tooltip");

  // 提升时间提示框层级，防止被 zIndex: 10 的容器遮挡
  if (timeTooltip) {
    timeTooltip.style.zIndex = "9999";
  }

  // ---------- 景深与滚动效果核心函数（统一提升至当前作用域，保证全局可用） ----------
const _listBackdrops = new Map();
const _listVisible = new Set();

// 彻底清理 Body 上残存的所有 backdrop 节点
function clearAllBackdrops() {
  _listIO.disconnect();
  _listBackdrops.forEach((b) => b.remove());
  _listBackdrops.clear();
  _listVisible.clear();
}

const _listIO = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      const el = e.target;
      if (e.isIntersecting && e.intersectionRatio > 0) {
        _listVisible.add(el);
        if (!_listBackdrops.has(el)) {
          const d = document.createElement("div");
          d.className = "list-item-backdrop";

          // 关键修复：直接强制设置 fixed 定位与禁止鼠标事件，防止侵入文档流撑开右侧/底部布局
          d.style.position = "fixed";
          d.style.pointerEvents = "none";
          d.style.opacity = "0";

          document.body.appendChild(d);
          _listBackdrops.set(el, d);
        }
      } else {
        _listVisible.delete(el);
        const b = _listBackdrops.get(el);
        if (b) {
          b.style.opacity = "0";
          setTimeout(() => {
            if (_listBackdrops.get(el) === b) {
              b.remove();
              _listBackdrops.delete(el);
            }
          }, 220);
        }
      }
    });
  },
  { threshold: [0, 0.01, 0.2] },
);

function updateListBackdrops() {
  if (_listBackdrops.size === 0) return;
  const updates = [];
  _listBackdrops.forEach((backdrop, card) => {
    if (!_listVisible.has(card)) return;
    const r = card.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    updates.push({
      card,
      backdrop,
      rect: r,
      br: getComputedStyle(card).borderRadius,
    });
  });
  for (const u of updates) {
    const pad = 0;
    u.backdrop.style.left = `${Math.round(u.rect.left - pad)}px`;
    u.backdrop.style.top = `${Math.round(u.rect.top - pad)}px`;
    u.backdrop.style.width = `${Math.round(u.rect.width + pad * 2)}px`;
    u.backdrop.style.height = `${Math.round(u.rect.height + pad * 2)}px`;
    u.backdrop.style.borderRadius = u.br || "24px";
    u.backdrop.style.opacity = "1";
  }
}

function updateListItemsEffect() {
  if (!listStage || !listStage.classList.contains("active")) {
    _listBackdrops.forEach((b) => (b.style.opacity = "0"));
    return;
  }

  const H = listStage.clientHeight;
  if (H === 0) return;

  const listRectTop = listStage.getBoundingClientRect().top;
  const scrollTop = listStage.scrollTop;

  // 📱 判断是否为移动端 (屏幕宽度 < 768px)
  const isMobile = window.innerWidth < 768;

  // 📱 移动端缩小触发边距与过渡区域（延迟缩小的开始时刻）
  const topPadding = isMobile ? 40 : 80;
  const fadeZone = isMobile ? 80 : 130;

  const items = listStage.querySelectorAll(".list-item");
  const tasks = [];

  // 🔴 性能核心阶段 1：【集中读取 DOM】
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.dataset.isAnimating === "true") continue;

    const rect = item.getBoundingClientRect();
    tasks.push({
      item: item,
      index: i,
      top: rect.top - listRectTop,
      bottom: rect.bottom - listRectTop,
    });
  }

  // 🔴 性能核心阶段 2：【集中写入 DOM】
  for (let i = 0; i < tasks.length; i++) {
    const { item, index, top, bottom } = tasks[i];

    const effectiveItemTop = Math.max(top, bottom - fadeZone);
    const effectiveItemBottom = Math.min(bottom, top + fadeZone);

    let rawProgress = 0;
    let direction = 0;

    if (index === 0 && scrollTop <= 2) {
      rawProgress = 0;
    } else if (effectiveItemTop < topPadding) {
      rawProgress = Math.min(
        1,
        Math.max(0, (topPadding - effectiveItemTop) / fadeZone),
      );
      direction = -1;
    } else if (effectiveItemBottom > H - topPadding) {
      rawProgress = Math.min(
        1,
        Math.max(0, (effectiveItemBottom - (H - topPadding)) / fadeZone),
      );
      direction = 1;
    }

    // 优化：如果卡片完全在视野安全区
    if (rawProgress === 0) {
      if (item.dataset.effectState !== "normal") {
        item.style.transformOrigin = "center center";
        item.style.pointerEvents = "auto";
        item.style.setProperty("--scroll-scale", "1");
        item.style.setProperty("--scroll-opacity", "1");
        item.style.setProperty("--scroll-blur", "0px");
        item.style.setProperty("--scroll-translate", "0px");
        item.dataset.effectState = "normal";
      }
      continue;
    }

    // 进入特效区
    item.dataset.effectState = "active";

    const progress = Math.pow(rawProgress, 2);

    // 📱 根据设备动态调整特效参数
    const scaleFactor = isMobile ? 0.05 : 0.13;       // 移动端最大仅缩小至 0.95，桌面端保持 0.87
    const blurMax = isMobile ? 1.5 : 4;               // 移动端降低模糊上限（仅 1.5px），大幅防晕
    const translateYMax = isMobile ? -12 : -30;       // 移动端减小位移距离

    const scale = 1 - scaleFactor * progress;
    const opacity = Math.max(0, 1 - (isMobile ? 1.2 : 1.6) * progress);
    const blur = blurMax * progress;
    const translateY = direction * translateYMax * progress;

    // iOS 堆叠锚点设定
    if (direction === -1) {
      item.style.transformOrigin = "top center";
    } else if (direction === 1) {
      item.style.transformOrigin = "bottom center";
    }

    // 事件防护
    item.style.pointerEvents = opacity < 0.2 ? "none" : "auto";

    // 写入 CSS 变量
    item.style.setProperty("--scroll-scale", scale.toFixed(3));
    item.style.setProperty("--scroll-opacity", opacity.toFixed(3));
    item.style.setProperty("--scroll-blur", `${blur.toFixed(1)}px`);
    item.style.setProperty("--scroll-translate", `${translateY.toFixed(1)}px`);
  }

  updateListBackdrops();
}

// 持续逐帧刷新景深，防止 DOM 变动/动画期间坐标失真
function syncListEffects(duration = 1000) {
  const startTime = performance.now();
  function loop(currentTime) {
    updateListItemsEffect();
    if (currentTime - startTime < duration) {
      requestAnimationFrame(loop);
    }
  }
  requestAnimationFrame(loop);
}

// 平滑滚动回顶函数
function smoothScrollTo(element, targetScrollTop, duration = 600) {
  if (!element) return;
  const start = element.scrollTop;
  const change = targetScrollTop - start;
  const startTime = performance.now();

  if (Math.abs(change) < 2) {
    element.scrollTop = targetScrollTop;
    updateListItemsEffect();
    return;
  }

  function easeInOutCubic(t, b, c, d) {
    t /= d / 2;
    if (t < 1) return (c / 2) * t * t * t + b;
    t -= 2;
    return (c / 2) * (t * t * t + 2) + b;
  }

  function animateScroll(currentTime) {
    const elapsedTime = currentTime - startTime;
    if (elapsedTime < duration) {
      element.scrollTop = easeInOutCubic(
        elapsedTime,
        start,
        change,
        duration,
      );
      updateListItemsEffect();
      requestAnimationFrame(animateScroll);
    } else {
      element.scrollTop = targetScrollTop;
      updateListItemsEffect();
    }
  }
  requestAnimationFrame(animateScroll);
}


  // 监听排序切换事件
  if (sortToggleBtn) {
    sortToggleBtn.addEventListener("click", () => {
      isSortAscending = !isSortAscending;

      if (sortIcon) {
        sortIcon.classList.toggle("asc", isSortAscending);
      }

      renderList(allMessagesData, true);
    });
  }

  // ---------- 初始化视图模式（带 localStorage 记忆） ----------
  let isBubbleView;
  try {
    const savedMode = localStorage.getItem("messageViewMode");
    if (savedMode !== null) {
      isBubbleView = savedMode === "bubble";
    } else {
      isBubbleView = window.innerWidth >= 1024;
    }
  } catch (e) {
    isBubbleView = window.innerWidth >= 1024;
  }

  const SWITCH_MID_MS = 80;
  const SWITCH_END_MS = 160;

  // ---------- 统一视图更新函数 ----------
  function updateViewMode() {
    const iconList = document.getElementById("icon-list");
    const iconBubble = document.getElementById("icon-bubble");
    const scrollRing = document.querySelector(".scroll-progress-ring");

    if (isBubbleView) {
      clearAllBackdrops(); // 切换回气泡视图时，立即彻底清除 Body 上的 backdrop 节点

      if (commentStage) {
        commentStage.classList.add("active");
        commentStage.style.pointerEvents = "auto";
        commentStage.style.zIndex = "10";
      }
      if (listStage) {
        listStage.classList.remove("active");
        listStage.style.pointerEvents = "none";
        listStage.style.zIndex = "1";
      }
      if (sortToggleBtn) sortToggleBtn.classList.add("hidden");
      if (scrollRing) scrollRing.classList.add("hidden");
      if (iconList) iconList.style.display = "block";
      if (iconBubble) iconBubble.style.display = "none";
    } else {
      if (commentStage) {
        commentStage.classList.remove("active");
        commentStage.style.pointerEvents = "none";
        commentStage.style.zIndex = "1";
      }
      if (listStage) {
        listStage.classList.add("active");
        listStage.style.pointerEvents = "auto";
        listStage.style.zIndex = "10";
      }
      if (sortToggleBtn) sortToggleBtn.classList.remove("hidden");
      if (scrollRing) scrollRing.classList.remove("hidden");
      if (iconList) iconList.style.display = "none";
      if (iconBubble) iconBubble.style.display = "block";

      syncListEffects(1000);
    }
  }

  updateViewMode();

  // ---------- 圆环点击一键回顶（修复：直接调用全域 smoothScrollTo） ----------
  const scrollRing = document.querySelector(".scroll-progress-ring");
  if (scrollRing && listStage) {
    scrollRing.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      smoothScrollTo(listStage, 0, 600);
    });
  }

  // ---------- 视图切换按钮 ----------
  if (viewToggleBtn) {
    viewToggleBtn.addEventListener("click", () => {
      viewToggleBtn.classList.add("switching");

      setTimeout(() => {
        isBubbleView = !isBubbleView;
        updateViewMode();

        try {
          localStorage.setItem(
            "messageViewMode",
            isBubbleView ? "bubble" : "list",
          );
        } catch (e) {}
      }, SWITCH_MID_MS);

      setTimeout(() => {
        viewToggleBtn.classList.remove("switching");
      }, SWITCH_END_MS);
    });
  }

  let allMessagesData = [];
  let isSortAscending = false;

  let bubblesPhysics = [];
  let particles = [];
  let globalSpeedMultiplier = 1;
  let globalBubbleMsgIndex = 0; // 新增：用于记录气泡轮播到第几条留言

  // 气泡爆炸特效
  function triggerExplosion(bState) {
    if (bState.isExploding) return;
    bState.isExploding = true;

    const index = bubblesPhysics.indexOf(bState);
    if (index > -1) bubblesPhysics.splice(index, 1);

    if (allMessagesData.length > 0 && bubblesPhysics.length === 0) {
      setTimeout(() => {
        if (!commentStage.querySelector(".easter-egg-text")) {
          const egg = document.createElement("div");
          egg.className = "easter-egg-text";
          egg.textContent = "IQOO这招太狠了。。。";
          commentStage.appendChild(egg);
        }
      }, 600);
    }

    const el = bState.el;
    const inner = el.querySelector(".bubble-inner");
    if (!inner) return;

    // ===== 关键修改：给外层容器添加 removing 类 =====
    el.classList.add("removing");

    // inner 的消失动画可以和 removing 类一起生效，但为了视觉顺畅，这里保持原来的模糊＋放大
    inner.style.transition = "all 0.4s var(--bezier-standard)";
    inner.style.opacity = "0";
    inner.style.filter = "blur(10px)";
    inner.style.transform = "scale(1.3)";

    if (timeTooltip) timeTooltip.classList.remove("show");

    // ---- 粒子效果保持不变 ----
    const rect = inner.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const colors = [
      "#FFB347", "#FF6F61", "#6B5B95", "#88B04B",
      "#F7CAC9", "#92A8D1", "#F5DF4D"
    ];
    const particleCount = 18 + Math.floor(Math.random() * 12);

    for (let i = 0; i < particleCount; i++) {
      const particle = document.createElement("div");
      particle.className = "bubble-particle";
      document.body.appendChild(particle);

      const color = colors[Math.floor(Math.random() * colors.length)];
      particle.style.background = color;
      particle.style.boxShadow = `0 0 6px ${color}`;
      particle.style.left = centerX + "px";
      particle.style.top = centerY + "px";

      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 5;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - 4;

      particles.push({
        el: particle,
        x: centerX,
        y: centerY,
        vx: vx,
        vy: vy,
        life: 1.0,
        color: color,
      });
    }

    // 移除元素：监听 transitionend 或使用兜底定时器
    el.addEventListener('transitionend', () => {
      if (el.parentNode) el.remove();
    }, { once: true });

    // 安全兜底，防止 transitionend 未触发
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, 600);
}

  function renderBubbles(messages) {
    if (!commentStage) return;
    commentStage.innerHTML = "";
    bubblesPhysics = [];

    const sizes = ["bubble-sm", "bubble-md", "bubble-lg"];
    const stageRect = commentStage.getBoundingClientRect();

    const isMobile = stageRect.width <= 1024;
    const maxCount = isMobile ? 6 : 15;

    const displayMessages = messages.slice(0, maxCount);
    // 🔴 记录下一个等待被轮播替换的留言索引
    globalBubbleMsgIndex = displayMessages.length % (messages.length || 1);

    displayMessages.forEach((msg, index) => {
      const timeStr = formatDate(msg.created_at);
      const isAnonymous = !msg.nickname || msg.nickname === "匿名喵";
      const size = sizes[Math.floor(Math.random() * sizes.length)];

      const bubbleItem = document.createElement("div");
      bubbleItem.className = `bubble-item ${size}`;

      const bubbleInner = document.createElement("div");
      bubbleInner.className = "bubble-inner";

      bubbleInner.textContent = isAnonymous
        ? msg.content
        : `${msg.nickname}: ${msg.content}`;

      if (timeTooltip) {
        const tooltipText = msg.ip_region
          ? `${timeStr} · ${msg.ip_region}`
          : timeStr;
        
        // 🔴 将 Tooltip 绑在 DOM 属性上，方便后面动态替换内容时读取
        bubbleInner.dataset.tooltip = tooltipText;

        bubbleInner.addEventListener("mouseenter", () => {
          timeTooltip.textContent = bubbleInner.dataset.tooltip || "";
          timeTooltip.classList.add("show");
        });
        bubbleInner.addEventListener("mousemove", (e) => {
          timeTooltip.style.left = e.clientX + "px";
          timeTooltip.style.top = e.clientY + "px";
        });
        bubbleInner.addEventListener("mouseleave", () => {
          timeTooltip.classList.remove("show");
        });
      }

      bubbleItem.appendChild(bubbleInner);
      commentStage.appendChild(bubbleItem);

      requestAnimationFrame(() => {
        bubbleItem.classList.add("entered");
      });

      const rect = bubbleInner.getBoundingClientRect();
      const bWidth = rect.width || 120;
      const bHeight = rect.height || 40;

      const maxInScreen = isMobile ? 3 : 6;
      let initialX;

      if (index < maxInScreen) {
        initialX =
          (index * (stageRect.width - bWidth)) / maxInScreen +
          Math.random() * 20;
      } else {
        initialX =
          stageRect.width + Math.random() * 100 + (index - maxInScreen) * 130;
      }

      const bState = {
        el: bubbleItem,
        width: bWidth,
        height: bHeight,
        x: initialX,
        y: Math.random() * Math.max(10, stageRect.height - bHeight - 10),
        vx: -(0.2 + Math.random() * 0.3),
        vy: 0,
        baseSpeed: -(0.2 + Math.random() * 0.3),
        isDragging: false,
        moved: false,
        targetX: 0,
        targetY: 0,
        mouseX: 0,
        mouseY: 0,
        introOffsetX: 120 + Math.random() * 60,
      };

      const startDrag = (e) => {
        bState.isDragging = true;
        bState.moved = false;
        bubbleItem.style.zIndex = "100";

        const clientX = e.type.includes("touch")
          ? e.touches[0].clientX
          : e.clientX;
        const clientY = e.type.includes("touch")
          ? e.touches[0].clientY
          : e.clientY;

        bState.startX = clientX;
        bState.startY = clientY;

        bState.offsetX = bState.x - clientX;
        bState.offsetY = bState.y - clientY;

        bState.targetX = bState.x;
        bState.targetY = bState.y;
        bubbleItem.classList.add("paused");
        if (timeTooltip) timeTooltip.classList.remove("show");
      };

      const onDrag = (e) => {
        if (!bState.isDragging) return;
        let cx = e.type.includes("touch") ? e.touches[0].clientX : e.clientX;
        let cy = e.type.includes("touch") ? e.touches[0].clientY : e.clientY;

        if (
          Math.abs(cx - bState.startX) > 4 ||
          Math.abs(cy - bState.startY) > 4
        ) {
          bState.moved = true;
        }

        bState.targetX = cx + bState.offsetX;
        bState.targetY = cy + bState.offsetY;

        if (e.cancelable) e.preventDefault();
      };

      const stopDrag = () => {
        if (!bState.isDragging) return;
        bState.isDragging = false;
        bubbleItem.style.zIndex = "";
        bubbleItem.classList.remove("paused");

        if (!bState.moved) {
          triggerExplosion(bState);
        }
      };

      bubbleInner.addEventListener("mousedown", startDrag);
      document.addEventListener("mousemove", onDrag, { passive: false });
      document.addEventListener("mouseup", stopDrag);

      bubbleInner.addEventListener("touchstart", startDrag, { passive: false });
      document.addEventListener("touchmove", onDrag, { passive: false });
      document.addEventListener("touchend", stopDrag);

      bubblesPhysics.push(bState);
    });
  }

  function createListItemDOM(msg) {
    const timeStr = formatDate(msg.created_at);
    const isAnonymous = !msg.nickname || msg.nickname === "匿名喵";
    const displayName = isAnonymous ? "匿名喵" : msg.nickname;

    const wrapper = document.createElement("div");
    wrapper.className = "list-item-wrapper";

    const listItem = document.createElement("div");
    listItem.className = "list-item";

    // 外层包裹 list-blur-bg 容器（保持原有DOM布局结构不动）
    listItem.innerHTML = `
        <div class="list-blur-bg">
            <div class="list-header">
                <span class="list-name"></span>
                <div class="list-meta">
                    <span class="list-time">${timeStr}</span>
                    <span class="list-ip">${msg.ip_region || " "}</span>
                </div>
            </div>
            <div class="list-content-wrapper">
                <div class="list-content"></div>
                <span class="expand-tip">…… 点击展开</span>
            </div>
        </div>
    `;

    const contentEl = listItem.querySelector(".list-content");
    const expandTip = listItem.querySelector(".expand-tip");
    listItem.querySelector(".list-name").textContent = displayName;
    contentEl.textContent = msg.content;

    requestAnimationFrame(() => {
      if (contentEl.scrollHeight > contentEl.clientHeight + 10) {
        expandTip.style.display = "inline";
      } else {
        expandTip.style.display = "none";
      }
    });

    listItem.addEventListener("click", () => {
      const isExpanded = listItem.classList.contains("expanded");
      if (!isExpanded) {
        contentEl.style.setProperty(
          "--expand-height",
          contentEl.scrollHeight + "px",
        );
        listItem.classList.add("expanded");
        expandTip.textContent = "点击收起";
      } else {
        contentEl.style.maxHeight = contentEl.scrollHeight + "px";
        requestAnimationFrame(() => {
          listItem.classList.remove("expanded");
          contentEl.style.maxHeight = "";
        });
        expandTip.textContent = "…… 点击展开";
      }

      syncListEffects(500);
    });

    wrapper.appendChild(listItem);
    return wrapper;
  }

  function applyViewportAnimationDelays(container) {
    const items = container.querySelectorAll(".list-item");
    const viewHeight = window.innerHeight;
    let visibleIndex = 0;

    const STAGGER_STEP = 0.08;
    const MAX_DELAY = 0.3;

    items.forEach((item) => {
      const rect = item.getBoundingClientRect();

      if (rect.bottom < 0) {
        item.style.animationDelay = "0s";
      } else if (rect.top < viewHeight && rect.bottom > 0) {
        item.style.animationDelay = `${Math.min(visibleIndex * STAGGER_STEP, MAX_DELAY)}s`;
        visibleIndex++;
      } else {
        item.style.animationDelay = `${MAX_DELAY}s`;
      }
    });
  }

  // 渲染列表并重新注册景深监听器
  function renderList(messages, isSortAction = true) {
    if (!listStage) return;
    if (!Array.isArray(messages)) return;

    const currentScrollTop = listStage.scrollTop;

    const sortedMessages = [...messages].sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      return isSortAscending ? timeA - timeB : timeB - timeA;
    });

    // 清理旧节点的 Observer 监听与 backdrop 缓存
    clearAllBackdrops();

    const listContainer = document.createElement("div");
    listContainer.className = "list-items-container";

    const STAGGER_STEP = 0.04;
    const MAX_DELAY = 0.3;

    const animClass = isSortAction ? "sort-fade-anim" : "blur-anim";

    sortedMessages.forEach((msg, index) => {
      const listItem = createListItemDOM(msg);

      listItem.classList.add(animClass);

      if (isSortAction) {
        listItem.style.animationDelay = "0s";
      } else {
        listItem.style.animationDelay = `${Math.min(index * STAGGER_STEP, MAX_DELAY)}s`;
      }
      listContainer.appendChild(listItem);
    });

    listStage.innerHTML = "";
    listStage.appendChild(listContainer);
    listStage.scrollTop = currentScrollTop;

    if (!isSortAction) {
      applyViewportAnimationDelays(listContainer);
    }

    // 重新监听新卡片的 IntersectionObserver，保证边缘遮罩生效
    const newItems = listStage.querySelectorAll(".list-item");
    newItems.forEach((it) => _listIO.observe(it));

    // 立即触发 1000ms 连续渲染，覆盖动画淡入全程
    syncListEffects(1000);
  }

  // ---------- 徽章全局物理阻力状态机初始化 ----------
  if (!window.badgeWidthPhysics) {
    window.badgeWidthPhysics = {
      currentWidth: 0,
      targetWidth: 0,
      animationFrameId: null,
      lastTime: 0,
    };
  }

  function updateBadgeText(text) {
    const countBadge = document.getElementById("totalMessageCount");
    if (!countBadge) return;

    let textSpan = countBadge.querySelector(".badge-text");
    if (!textSpan) {
      textSpan = document.createElement("span");
      textSpan.className = "badge-text";
      countBadge.appendChild(textSpan);
    }

    const oldText = textSpan.textContent.trim();
    if (oldText === text) return;

    const physics = window.badgeWidthPhysics;

    if (!oldText) {
      textSpan.textContent = text;
      countBadge.style.width = "auto";
      if (physics) {
        physics.currentWidth = countBadge.getBoundingClientRect().width;
      }
      return;
    }

    const currentRectWidth = countBadge.getBoundingClientRect().width;
    if (currentRectWidth > 0) {
      physics.currentWidth = currentRectWidth;
      countBadge.style.width = `${physics.currentWidth}px`;
    }

    textSpan.classList.add("fade-exit");

    setTimeout(() => {
      textSpan.textContent = text;
      textSpan.classList.remove("fade-exit");

      countBadge.style.width = "auto";
      physics.targetWidth = countBadge.getBoundingClientRect().width;

      countBadge.style.width = `${physics.currentWidth}px`;
      textSpan.classList.add("fade-enter");

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          textSpan.classList.remove("fade-enter");
        });
      });

      const DAMPING = 0.12;

      function clipWidthInertiaLoop(currentTime) {
        if (!physics.lastTime) physics.lastTime = currentTime;
        const delta = currentTime - physics.lastTime;
        physics.lastTime = currentTime;

        const dtRatio = Math.min(delta / (1000 / 180), 4);

        const distance = physics.targetWidth - physics.currentWidth;
        const factor = 1 - Math.pow(1 - DAMPING, dtRatio);
        physics.currentWidth += distance * factor;
        countBadge.style.width = `${physics.currentWidth}px`;

        if (Math.abs(distance) < 0.05) {
          countBadge.style.width = "auto";
          physics.currentWidth = physics.targetWidth;
          physics.animationFrameId = null;
          physics.lastTime = 0;
        } else {
          physics.animationFrameId =
            requestAnimationFrame(clipWidthInertiaLoop);
        }
      }

      if (physics.animationFrameId) {
        cancelAnimationFrame(physics.animationFrameId);
      }
      physics.lastTime = 0;
      physics.animationFrameId = requestAnimationFrame(clipWidthInertiaLoop);
    }, 350);
  }

  async function loadAndInitBubbles() {
    if (!commentStage || !listStage) return;

    updateBadgeText("正在翻阅留言…");

    try {
      const response = await fetch(`${API_BASE_URL}/message`);

      if (!response.ok) {
        switch (response.status) {
          case 429:
            updateBadgeText("请求太频繁，稍后再试喵");
            break;
          case 404:
            updateBadgeText("接口不存在，稍后再试喵 ");
            break;
          case 500:
            updateBadgeText("服务器内部错误，稍后再试喵 ");
            break;
          case 502:
          case 503:
          case 504:
            updateBadgeText("服务器暂时不可用");
            break;
          default:
            updateBadgeText(`请求失败 (${response.status})`);
        }
        commentStage.innerHTML = "";
        listStage.innerHTML = "";
        return;
      }

      const result = await response.json();

      if (!result.success) {
        updateBadgeText(result.message || "未知错误");
        commentStage.innerHTML = "";
        listStage.innerHTML = "";
        return;
      }

      allMessagesData = result.data;
      updateBadgeText(`${allMessagesData.length} 条留言`);

      if (allMessagesData.length === 0) {
        commentStage.innerHTML =
          '<div style="color:var(--text-color);padding:20px;opacity:0.6;">还没留言，快来当第一个！</div>';
        listStage.innerHTML =
          '<div style="color:var(--text-color);padding:20px;opacity:0.6;text-align:center;">暂无留言</div>';
        updateViewMode();
        return;
      }

      renderBubbles(allMessagesData);
      renderList(allMessagesData, false);
      updateViewMode();
    } catch (error) {
      console.error(error);
      if (!navigator.onLine) {
        updateBadgeText("网络异常");
      } else {
        updateBadgeText("服务器暂时不可用");
      }
      commentStage.innerHTML = "";
      listStage.innerHTML = "";
    }
  }

  loadAndInitBubbles();

  const submitBtn = document.getElementById("submitBtn");
  const nicknameInput = document.querySelector(".nickname-input");
  const messageInput = document.getElementById("messageInput");
  const wordCountEl = document.getElementById("wordCount");
  const textareaWrapper = document.querySelector(".textarea-wrapper");
  const MAX_LENGTH = 300;

  function updateWordCount() {
    if (!messageInput || !wordCountEl) return;
    const len = messageInput.value.length;
    wordCountEl.textContent = `${len} / ${MAX_LENGTH}`;

    if (len >= MAX_LENGTH) {
      wordCountEl.className = "word-count at-limit";
    } else if (len > MAX_LENGTH * 0.8) {
      wordCountEl.className = "word-count near-limit";
    } else {
      wordCountEl.className = "word-count";
    }
  }

  let baseScrollHeight = 0;

  function updateTextareaHeight() {
    if (!messageInput || !textareaWrapper) return;

    const rawText = messageInput.value;

    const tempHeight = messageInput.style.height;
    messageInput.style.height = "1px";

    const currentScrollHeight = messageInput.scrollHeight;

    if (!rawText) {
      baseScrollHeight = currentScrollHeight;
      messageInput.style.height = tempHeight;
      textareaWrapper.style.minHeight = "140px";
      return;
    }

    if (!baseScrollHeight) {
      messageInput.value = "A";
      baseScrollHeight = messageInput.scrollHeight;
      messageInput.value = rawText;
    }

    messageInput.style.height = tempHeight;

    const isMultiline =
      currentScrollHeight > baseScrollHeight + 10 || rawText.includes("\n");

    if (isMultiline) {
      textareaWrapper.style.minHeight = "220px";
    } else {
      textareaWrapper.style.minHeight = "140px";
    }
  }

  if (messageInput) {
    messageInput.addEventListener("input", () => {
      updateWordCount();
      updateTextareaHeight();
    });

    updateTextareaHeight();
  }

  const emojiToggleBtn = document.getElementById("emojiToggleBtn");
  const emojiPickerWrapper = document.getElementById("emojiPickerWrapper");
  const emojiPickerContent = document.getElementById("emojiPickerContent");

  const quickInputs = [
    "👻",
    "👾",
    "🤖",
    "🙊",
    "🫥",
    "🧊",
    "🪵",
    "🐖",
    "🐾",
    "🌙",
    "⭐",
    "☁️",
    "🍥",
    "🍞",
  ];

  if (emojiPickerContent) {
    quickInputs.forEach((item) => {
      const span = document.createElement("span");
      span.className = "quick-insert-item";
      span.textContent = item;

      span.addEventListener("click", () => {
        if (!nicknameInput) return;
        const start =
          nicknameInput.selectionStart || nicknameInput.value.length;
        const end = nicknameInput.selectionEnd || nicknameInput.value.length;
        const text = nicknameInput.value;

        if (text.length + item.length > 30) return;

        nicknameInput.value = text.slice(0, start) + item + text.slice(end);
        nicknameInput.focus();
        nicknameInput.selectionStart = nicknameInput.selectionEnd =
          start + item.length;
      });

      emojiPickerContent.appendChild(span);
    });
  }

  if (emojiToggleBtn && emojiPickerWrapper) {
    emojiToggleBtn.addEventListener("click", () => {
      emojiPickerWrapper.classList.toggle("open");
    });
  }

  const isPrivateCheckbox = document.getElementById("isPrivateCheckbox");
  const ipLabel = document.getElementById("ipLabel");
  const optionsDivider = document.getElementById("optionsDivider");
  const helpToggleBtn = document.getElementById("helpToggleBtn");
  const helpPanelWrapper = document.getElementById("helpPanelWrapper");
  const helpIpText = document.getElementById("helpIpText");

  if (isPrivateCheckbox) {
    isPrivateCheckbox.addEventListener("change", (e) => {
      const isChecked = e.target.checked;
      if (isChecked) {
        if (ipLabel) ipLabel.classList.add("hide-ip-option");
        if (optionsDivider) optionsDivider.classList.add("hide-ip-option");
      } else {
        if (ipLabel) ipLabel.classList.remove("hide-ip-option");
        if (optionsDivider) optionsDivider.classList.remove("hide-ip-option");
      }
    });
  }

  if (helpToggleBtn && helpPanelWrapper) {
    helpToggleBtn.addEventListener("click", () => {
      helpPanelWrapper.classList.toggle("open");
    });
  }

  const originalPlaceholder = messageInput
    ? messageInput.placeholder || "想说点什么呢..."
    : "";
  let inputShakeTimeout;

  const targetBlurElement = document.getElementById("messageFormWrapper");
  const verifyOverlay = document.getElementById("verifyOverlay");
  const verifyCancelBtn = document.getElementById("verifyCancelBtn");
  const verifyText = verifyOverlay
    ? verifyOverlay.querySelector(".verify-text")
    : null;

  let turnstileWidgetId = null;

  // 1. 退出验证状态
  function exitVerifyState() {
    if (targetBlurElement) targetBlurElement.classList.remove("is-verifying");
    if (verifyOverlay) verifyOverlay.classList.remove("active");

    if (submitBtn) {
      submitBtn.classList.remove("loading");
      submitBtn.disabled = false;
    }

    if (typeof turnstile !== "undefined" && turnstileWidgetId !== null) {
      try {
        turnstile.reset(turnstileWidgetId);
      } catch (e) {}
    }

    setTimeout(() => {
      if (verifyText) verifyText.textContent = "很快就好…";
    }, 500);
  }

  if (verifyCancelBtn) {
    verifyCancelBtn.addEventListener("click", exitVerifyState);
  }

  // 2. 启动 Turnstile 验证弹窗
  function startTurnstileVerification(onSuccess, onError) {
    if (!window.turnstile) {
      showToast("出问题了欸，刷新重试下..?", "error");
      exitVerifyState();
      return;
    }

    const container = document.getElementById("cf-turnstile-container");
    if (!container) return;

    if (turnstileWidgetId !== null) {
      try {
        turnstile.remove(turnstileWidgetId);
      } catch (e) {}
      turnstileWidgetId = null;
    }
    container.innerHTML = "";

    const savedTheme = localStorage.getItem("theme") || "auto";
    const theme =
      savedTheme === "auto" ? "auto" : savedTheme === "dark" ? "dark" : "light";

    turnstileWidgetId = turnstile.render("#cf-turnstile-container", {
      sitekey: TURNSTILE_SITEKEY,
      theme: theme,
      size: "normal",
      execution: "execute",
      callback: function (token) {
        if (typeof onSuccess === "function") {
          onSuccess(token);
        }
      },
      "error-callback": function () {
        if (typeof onError === "function") {
          onError();
        }
      },
    });

    setTimeout(() => {
      if (turnstileWidgetId !== null && window.turnstile) {
        try {
          turnstile.execute("#cf-turnstile-container");
        } catch (e) {}
      }
    }, 0);
  }

  // 3. 真实的 API 提交函数
  async function executeSubmit(token) {
    if (verifyText) verifyText.textContent = "验证通过，正在提交留言…";

    const nickname = nicknameInput ? nicknameInput.value.trim() : "";
    const content = messageInput.value.trim();

    try {
      const showIpRegionCheckbox = document.getElementById(
        "showIpRegionCheckbox",
      );
      const isPrivateCheckbox = document.getElementById("isPrivateCheckbox");

      const is_private = isPrivateCheckbox
        ? isPrivateCheckbox.checked
          ? 1
          : 0
        : 0;
      const is_public = is_private ? 0 : 1;
      const show_ip_region = is_private
        ? 0
        : showIpRegionCheckbox
          ? showIpRegionCheckbox.checked
            ? 1
            : 0
          : 0;

      const response = await fetch(`${API_BASE_URL}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          content,
          cf_turnstile_token: token,
          show_ip_region: show_ip_region,
          is_public: is_public,
        }),
      });

      if (showIpRegionCheckbox) showIpRegionCheckbox.checked = false;
      if (isPrivateCheckbox) {
        isPrivateCheckbox.checked = false;
        isPrivateCheckbox.dispatchEvent(new Event("change"));
      }

      const result = await response.json();

      if (result.success) {
        showToast(result.message, "success");
        messageInput.value = "";
        updateWordCount();
        updateTextareaHeight();

        exitVerifyState();

        submitBtn.classList.add("success");
        setTimeout(() => {
          submitBtn.classList.remove("success");
        }, 2000);

        if (isBubbleView) {
          loadAndInitBubbles();
        } else {
          let newMsgData = result.data && result.data.id ? result.data : null;
          if (!newMsgData) {
            const refetch = await fetch(`${API_BASE_URL}/message`);
            const refetchResult = await refetch.json();
            if (
              refetchResult.success &&
              refetchResult.data &&
              refetchResult.data.length > allMessagesData.length
            ) {
              newMsgData = isSortAscending
                ? refetchResult.data[refetchResult.data.length - 1]
                : refetchResult.data[0];
              allMessagesData = refetchResult.data;
            }
          } else {
            if (isSortAscending) {
              allMessagesData.push(newMsgData);
            } else {
              allMessagesData.unshift(newMsgData);
            }
          }

          const listContainer = listStage.querySelector(
            ".list-items-container",
          );
          if (listContainer && newMsgData) {
            updateBadgeText(`${allMessagesData.length} 条留言`);
            const el = createListItemDOM(newMsgData);
            el.style.animation = "none";
            el.style.transition = "none";
            if (isSortAscending) {
              listContainer.appendChild(el);
            } else {
              listContainer.insertBefore(el, listContainer.firstChild);
            }
            const card = el.querySelector(".list-item") || el;
            const targetHeight = el.offsetHeight;
            card.dataset.isAnimating = "true";
            el.style.willChange = "height, margin, padding";
            card.style.willChange = "transform, opacity, filter";

            const flexGap = 16;
            const startMargin = isSortAscending
              ? { marginBottom: `-${flexGap}px` }
              : { marginTop: `-${flexGap}px` };

            const wrapperAnim = el.animate(
              [
                { height: "0px", ...startMargin, padding: "0px" },
                {
                  height: `${targetHeight}px`,
                  marginTop: "0px",
                  marginBottom: "0px",
                  padding: "",
                },
              ],
              {
                duration: 750,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                fill: "forwards",
              },
            );

            const cardAnim = card.animate(
              [
                {
                  opacity: 0,
                  transform: "scale(0.85) translateY(-30px)",
                  filter: "blur(12px)",
                },
                {
                  opacity: 1,
                  transform: "scale(1) translateY(0px)",
                  filter: "blur(0px)",
                },
              ],
              {
                duration: 750,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                fill: "forwards",
              },
            );

            const targetScroll = isSortAscending ? listStage.scrollHeight : 0;
            smoothScrollTo(listStage, targetScroll, 750);

            cardAnim.onfinish = () => {
              wrapperAnim.cancel();
              cardAnim.cancel();
              el.style.animation = "none";
              el.style.height = "";
              el.style.marginTop = "";
              el.style.marginBottom = "";
              el.style.willChange = "auto";
              card.style.willChange = "auto";
              delete card.dataset.isAnimating;

              const innerItem = el.querySelector(".list-item");
              if (innerItem) _listIO.observe(innerItem);

              syncListEffects(1000);
            };
          }
        }
      } else {
        showToast(`提交失败: ${result.message}`, "error");
        if (verifyText) verifyText.textContent = "出问题了欸，重试下..?";
        exitVerifyState();
      }
    } catch (error) {
      showToast("网络出问题了，重试下..?", "error");
      if (verifyText) verifyText.textContent = "网络出问题了";
      exitVerifyState();
    }
  }

  // 4. 点击提交按钮入口事件
  if (submitBtn && messageInput) {
    submitBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const content = messageInput.value.trim();

      if (!content) {
        clearTimeout(inputShakeTimeout);
        messageInput.classList.remove("input-error");
        wordCountEl && wordCountEl.classList.remove("input-error");
        void messageInput.offsetWidth;
        messageInput.classList.add("input-error");
        wordCountEl && wordCountEl.classList.add("input-error");
        messageInput.placeholder = "留言内容不能为空~";

        inputShakeTimeout = setTimeout(() => {
          messageInput.classList.remove("input-error");
          wordCountEl && wordCountEl.classList.remove("input-error");
          messageInput.placeholder = originalPlaceholder;
        }, 1500);
        return;
      }

      if (targetBlurElement) targetBlurElement.classList.add("is-verifying");
      if (verifyOverlay) verifyOverlay.classList.add("active");

      submitBtn.disabled = true;
      submitBtn.classList.add("loading");

      startTurnstileVerification(
        function onSuccess(token) {
          executeSubmit(token);
        },
        function onError() {
          if (verifyText) verifyText.textContent = "出问题了欸，请重新验证…";
        },
      );
    });
  }

  if (commentStage) {
    let touchStartX = 0,
      isHorizontalSwipe = false;
    let targetMultiplier = 1;

    commentStage.addEventListener(
      "wheel",
      (e) => {
        targetMultiplier +=
          (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) *
          0.16;
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) e.preventDefault();
      },
      { passive: false },
    );

    commentStage.addEventListener(
      "touchstart",
      (e) => {
        if (e.target.classList.contains("bubble-inner")) return;
        touchStartX = e.touches[0].clientX;
        isHorizontalSwipe = true;
      },
      { passive: true },
    );

    commentStage.addEventListener(
      "touchmove",
      (e) => {
        if (!isHorizontalSwipe) return;
        const currentX = e.touches[0].clientX;
        targetMultiplier += (touchStartX - currentX) * 0.8;
        touchStartX = currentX;
      },
      { passive: true },
    );

    let lastPhysicsTime = 0;

  function physicsLoop(currentTime) {
    if (!lastPhysicsTime) lastPhysicsTime = currentTime;
    const delta = currentTime - lastPhysicsTime;
    lastPhysicsTime = currentTime;

    const dtRatio = Math.min(delta / (1000 / 180), 4);

    if (isBubbleView) {
      targetMultiplier +=
        (1 - targetMultiplier) * (1 - Math.pow(1 - 0.06, dtRatio));
      if (targetMultiplier > 15) targetMultiplier = 15;
      if (targetMultiplier < -12) targetMultiplier = -12;

      globalSpeedMultiplier +=
        (targetMultiplier - globalSpeedMultiplier) *
        (1 - Math.pow(1 - 0.25, dtRatio));
      if (Math.abs(globalSpeedMultiplier - 1) < 0.01)
        globalSpeedMultiplier = 1;

      const stageRect = commentStage.getBoundingClientRect();
      const PADDING = 15;

      if (stageRect.height > 50 && stageRect.width > 50) {
        bubblesPhysics.forEach((b) => {
          const minX = PADDING;
          const maxX = stageRect.width - b.width - PADDING;
          const minY = PADDING;
          const maxY = stageRect.height - b.height - PADDING;

          if (b.introOffsetX > 0.1) {
            b.introOffsetX *= Math.pow(0.99, dtRatio);
          } else {
            b.introOffsetX = 0;
          }

          if (b.isDragging) {
            b.vx += (b.targetX - b.x) * 0.28 * dtRatio;
            b.vy += (b.targetY - b.y) * 0.28 * dtRatio;
            b.vx *= Math.pow(0.65, dtRatio);
            b.vy *= Math.pow(0.65, dtRatio);
          } else {
            const currentBaseSpeed = b.baseSpeed * globalSpeedMultiplier;
            b.vx +=
              (currentBaseSpeed - b.vx) * (1 - Math.pow(1 - 0.03, dtRatio));
            b.vy += (0 - b.vy) * (1 - Math.pow(1 - 0.05, dtRatio));
          }

          b.x += b.vx * dtRatio;
          b.y += b.vy * dtRatio;

          // 🔴 修改重点：区分拖拽状态与正常飘动状态
          if (b.isDragging) {
            if (b.y < minY) {
              b.y = minY;
              b.vy *= -0.8;
            }
            if (b.y > maxY) {
              b.y = maxY;
              b.vy *= -0.8;
            }
          } else {
            // 非拖拽状态（正常飘动）：越界后重置坐标并轮播下一条留言
           // 计算气泡在屏幕上的实际坐标
const screenX = stageRect.left + b.x;
const screenY = stageRect.top + b.y;

// 判断是否完全移出屏幕外 30px
const isOutLeft = screenX + b.width < -30 && b.vx < 0;
const isOutRight = screenX > window.innerWidth + 30 && b.vx > 0;

            if (isOutLeft || isOutRight) {
              if (isOutLeft) {
    // 从右侧屏幕外 20~60px 处重新进入
    b.x = window.innerWidth + 20 + Math.random() * 40 - stageRect.left;
} else {
    // 从左侧屏幕外 20~60px 处重新进入
    b.x = -b.width - 20 - Math.random() * 40 - stageRect.left;
}

              // 自动切换为下一条未显示的留言
              if (allMessagesData && allMessagesData.length > 0) {
                const nextMsg = allMessagesData[globalBubbleMsgIndex];
                globalBubbleMsgIndex = (globalBubbleMsgIndex + 1) % allMessagesData.length;

                const inner = b.el.querySelector(".bubble-inner");
                if (inner && nextMsg) {
                  const isAnonymous = !nextMsg.nickname || nextMsg.nickname === "匿名喵";
                  inner.textContent = isAnonymous
                    ? nextMsg.content
                    : `${nextMsg.nickname}: ${nextMsg.content}`;

                  const timeStr = formatDate(nextMsg.created_at);
                  inner.dataset.tooltip = nextMsg.ip_region
                    ? `${timeStr} · ${nextMsg.ip_region}`
                    : timeStr;

                  requestAnimationFrame(() => {
                    const rect = inner.getBoundingClientRect();
                    b.width = rect.width || 120;
                    b.height = rect.height || 40;
                  });
                }
              }
            }
          }

          // 计算相对视口的坐标
const viewportX = stageRect.left + b.x;
const viewportY = stageRect.top + b.y;
b.el.style.transform = `translate3d(${viewportX + b.introOffsetX}px, ${viewportY}px, 0)`;
        });
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += 0.15 * dtRatio;
      p.vx *= Math.pow(0.99, dtRatio);
      p.vy *= Math.pow(0.99, dtRatio);
      p.x += p.vx * dtRatio;
      p.y += p.vy * dtRatio;
      p.life -= (1 / 150) * dtRatio;
      if (p.life <= 0) {
        p.el.remove();
        particles.splice(i, 1);
        continue;
      }
      p.el.style.left = p.x + "px";
      p.el.style.top = p.y + "px";
      p.el.style.opacity = p.life;
      p.el.style.transform = `translate(-50%, -50%) scale(${p.life})`;
    }

    requestAnimationFrame(physicsLoop);
  }


    requestAnimationFrame(physicsLoop);
  }

  // 绑定滚动进度条与 Resize 监听
  if (listStage) {
    let isScrolling = false;
    const scrollRingProgress = document.getElementById("scrollRingProgress");

    const RING_CIRCUMFERENCE = scrollRingProgress
      ? scrollRingProgress.getTotalLength()
      : 87.96;

    if (scrollRingProgress) {
      scrollRingProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
      scrollRingProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
      scrollRingProgress.style.opacity = "0";
    }

    listStage.addEventListener(
      "scroll",
      () => {
        if (!isScrolling) {
          window.requestAnimationFrame(() => {
            updateListItemsEffect();

            if (scrollRingProgress) {
              const scrollTop = listStage.scrollTop;
              const maxScroll = listStage.scrollHeight - listStage.clientHeight;

              if (maxScroll <= 0 || scrollTop <= 0) {
                scrollRingProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
                scrollRingProgress.style.opacity = "0";
              } else {
                const rawPercent = scrollTop / maxScroll;
                const scrollPercent = Math.min(1, Math.max(0, rawPercent));
                const offset =
                  RING_CIRCUMFERENCE - RING_CIRCUMFERENCE * scrollPercent;
                scrollRingProgress.style.strokeDashoffset = offset.toFixed(2);
                scrollRingProgress.style.opacity = "1";
              }
            }

            isScrolling = false;
          });
          isScrolling = true;
        }
      },
      { passive: true },
    );

    window.addEventListener("resize", () => {
      requestAnimationFrame(updateListItemsEffect);
    });
  }
})();
