// ======================================================================

(function () {
  const applyBox = document.getElementById("applyBox");
  const applyHeader = document.getElementById("applyHeader");
  const applyForm = document.getElementById("applyForm");
  const friendsGrid = document.getElementById("friendsGrid");

  // ================= Toast 堆叠实现（与留言页统一） =================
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
  // =================================================================

  // ================= 补充换行占位，保持 2 行高度防止跳动 =================
  const welcomeText = document.getElementById("welcomeText");
  const loadingText = `朋友们正在赶来…`;
  const networkErrorText = `获取失败，稍后再试喵`;
  const rateLimitText = `请求有点频繁，稍后再试喵_(:з」∠)_`;
  // ==============================================================

  // 记录友链总数供清空时恢复
  let totalFriendsCount = 0; 
  
  // ================= 文本平滑滑动切换 (彻底去除防抖) =================
  function changeTextWithBlur(newHtml) {
    if (!welcomeText) return;

    // 首次运行时，将直接写入的 HTML 用 layer 容器包裹起来以支持动画
    if (!welcomeText.querySelector('.text-slide-layer')) {
      const initialText = welcomeText.innerHTML;
      welcomeText.innerHTML = '';
      const initialLayer = document.createElement('div');
      initialLayer.className = 'text-slide-layer';
      initialLayer.innerHTML = initialText;
      welcomeText.appendChild(initialLayer);
    }

    // 获取当前正在显示的有效文本层
    const currentLayer = welcomeText.querySelector('.text-slide-layer:not(.text-slide-leave)');
    
    // 如果内容没有变化，直接阻断，避免触发无意义的重绘动画
    if (currentLayer && currentLayer.innerHTML === newHtml) return;

    // 1. 让旧的层向下滑动并变为透明
    if (currentLayer) {
      currentLayer.classList.add('text-slide-leave');
      // 400ms 后动画结束，清理冗余的 DOM 节点
      setTimeout(() => {
        if (currentLayer.parentNode === welcomeText) {
          currentLayer.remove();
        }
      }, 400); 
    }

    // 2. 创建新的层，放置在上方准备滑入
    const newLayer = document.createElement('div');
    newLayer.className = 'text-slide-layer text-slide-enter';
    newLayer.innerHTML = newHtml;
    welcomeText.appendChild(newLayer);

    // 3. 强制触发浏览器重排 (Reflow)，使得初始的 enter 状态生效
    void newLayer.offsetWidth;

    // 4. 移除 enter 类，触发向中心滑动的过渡动画
    newLayer.classList.remove('text-slide-enter');
  }


  // 统一友链 API 基础地址
  const API_URL = "https://api.geuo.org/friends";
  const TURNSTILE_SITEKEY = "0x4AAAAAAEAJzFw5203x0pX3"; // 你的密钥

  // 安全地将可能带有转义实体的文本转换为纯文本
  function decodeHtmlEntity(str) {
    if (!str) return "";
    const temp = document.createElement("textarea");
    temp.innerHTML = str;
    return temp.value;
  }

  // ================= 提取至顶层作用域：获取精准相对坐标 =================
  function getRelativeRect(child, parent) {
    const childRect = child.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    return {
      top: childRect.top - parentRect.top,
      left: childRect.left - parentRect.left,
      width: childRect.width,
      height: childRect.height,
    };
  }

  // ================= 提取至顶层作用域：统一状态强制清理 (断路器) =================
  function cleanupExpandedFriendCards() {
    document
      .querySelectorAll(".friend-card-placeholder")
      .forEach((el) => el.remove());

    document.querySelectorAll(".friend-card").forEach((card) => {
      card.classList.remove(
        "pc-expanded-state",
        "expanded",
        "is-absolute",
        "no-hover",
      );

      card.style.transition = "none";
      card.style.position = "";
      card.style.top = "";
      card.style.left = "";
      card.style.width = "";
      card.style.height = "";

      if (card._placeholder) {
        card._placeholder = null;
      }

      const jumpBtn = card.querySelector(".friend-jump-btn");
      if (jumpBtn) jumpBtn.style.transform = "";

      void card.offsetWidth;
      card.style.transition = "";
    });

    if (typeof friendsGrid !== "undefined" && friendsGrid) {
      friendsGrid.classList.remove("card-expanding");
    }
  }

  // ================= 提取至顶层作用域：展开卡片 =================
  function openFriendCard(card, isPC) {
    if (!isPC) {
      card.classList.add("expanded");
      friendsGrid.classList.add("card-expanding");
      return;
    }

    const origRect = getRelativeRect(card, friendsGrid);

    // 2. 插入占位符
    const placeholder = document.createElement("div");
    placeholder.className = "friend-card friend-card-placeholder";
    
    // 【新增修复】：必须让占位符继承当前卡片的排序，否则占位符会飞到最前面导致闪烁！
    placeholder.style.order = card.style.order || ""; 
    
    friendsGrid.insertBefore(placeholder, card);
    card._placeholder = placeholder;



    // 3. 锁定绝对定位
    card.style.position = "absolute";
    card.style.top = origRect.top + "px";
    card.style.left = origRect.left + "px";
    card.style.width = origRect.width + "px";
    card.style.height = origRect.height + "px";
    card.classList.add("is-absolute");

    void card.offsetWidth;

    // 4. 计算展开后的终点位置
    const expandWidth = 40;
    const targetHeight = 195;
    const heightDiff = targetHeight - origRect.height;

    card.style.top = origRect.top - heightDiff / 2 + "px";
    card.style.left = origRect.left - expandWidth / 2 + "px";
    card.style.width = origRect.width + expandWidth + "px";
    card.style.height = targetHeight + "px";

    card.classList.add("pc-expanded-state");
    card.classList.add("expanded");
    friendsGrid.classList.add("card-expanding");
  }

  // ================= 提取至顶层作用域：收起卡片 =================
  function closeFriendCard(card, isPC) {
    const jumpBtn = card.querySelector(".friend-jump-btn");
    if (jumpBtn) jumpBtn.style.transform = "";

    card.classList.add("no-hover");
    const handleMouseLeave = () => {
      card.classList.remove("no-hover");
      card.removeEventListener("mouseleave", handleMouseLeave);
    };
    card.addEventListener("mouseleave", handleMouseLeave);

    if (!isPC || !card.classList.contains("is-absolute")) {
      card.classList.remove("expanded");
      friendsGrid.classList.remove("card-expanding");
      return;
    }

    card.classList.remove("pc-expanded-state");
    card.classList.remove("expanded");
    friendsGrid.classList.remove("card-expanding");

    // 基于占位符当前的精确渲染位置计算归位坐标
    const placeholder = card._placeholder;
    if (placeholder) {
      const pRect = getRelativeRect(placeholder, friendsGrid);
      card.style.top = pRect.top + "px";
      card.style.left = pRect.left + "px";
      card.style.width = pRect.width + "px";
      card.style.height = pRect.height + "px";
    }

    let isCleaned = false;
    const cleanup = (e) => {
      // 只认准 top 属性动画结束，防止 width/height 先结束导致提前中断位移动画
      if (e && e.type === "transitionend") {
        if (e.target !== card) return;
        if (e.propertyName !== "top") return;
      }

      if (isCleaned) return;

      if (card.classList.contains("expanded")) {
        isCleaned = true;
        card.classList.remove("no-hover");
        card.removeEventListener("mouseleave", handleMouseLeave);
        card.removeEventListener("transitionend", cleanup);
        return;
      }

      isCleaned = true;
      card.removeEventListener("transitionend", cleanup);

      card.style.transition = "none";
      card.classList.remove("is-absolute");
      card.style.position = "";
      card.style.top = "";
      card.style.left = "";
      card.style.width = "";
      card.style.height = "";

      if (card._placeholder) {
        card._placeholder.remove();
        card._placeholder = null;
      }

      void card.offsetWidth;
      card.style.transition = "";

      if (!card.matches(":hover")) {
        card.classList.remove("no-hover");
        card.removeEventListener("mouseleave", handleMouseLeave);
      }
    };

    card.addEventListener("transitionend", cleanup);
    setTimeout(() => cleanup(), 650);
  }

  // ================= 新增：标准数组洗牌算法 =================
  function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }
  // =========================================================


  // 动态从数据库加载通过审核的友链
  async function loadFriends() {
    if (welcomeText) {
      // 【修改】移除旧的纯文本赋值，改为插入带有初始状态的图层并触发动画
      welcomeText.innerHTML = '';
      const initLayer = document.createElement('div');
      initLayer.className = 'text-slide-layer text-slide-enter';
      initLayer.innerHTML = loadingText;
      welcomeText.appendChild(initLayer);
      
      // 强制触发浏览器重排，使初始的透明、缩放和模糊状态生效
      void initLayer.offsetWidth;
      
      // 移除 enter 类，使其平滑过渡到正常显示状态
      initLayer.classList.remove('text-slide-enter');
    }

    try {
      const res = await fetch(`${API_URL}?_t=${Date.now()}`);

      if (res.status === 429) {
        throw new Error("RATE_LIMITED");
      }
      if (!res.ok) {
        throw new Error("SERVER_ERROR");
      }

      const result = await res.json();

      if (result.success && Array.isArray(result.data)) {
        totalFriendsCount = result.data.length;
        const dynamicText = `${totalFriendsCount} 个朋友，排名不分先后`;
        changeTextWithBlur(dynamicText);

        const cards = friendsGrid.querySelectorAll(".friend-card");
        cards.forEach((card) => card.remove());

// 👇 ================= 开始：新增分组与随机排序逻辑 ================= 👇
        const onlineFriends = [];
        const offlineFriends = [];

        // 1. 按在线状态分组
        result.data.forEach(friend => {
          if (friend.online === true) {
            onlineFriends.push(friend);
          } else {
            offlineFriends.push(friend);
          }
        });

        // 2. 分别打乱两组的顺序
        shuffleArray(onlineFriends);
        shuffleArray(offlineFriends);

        // 3. 重新合并：在线的在前，不在线的垫底
        result.data = [...onlineFriends, ...offlineFriends];
        // 👆 ================= 结束：新增分组与随机排序逻辑 ================= 👆


        result.data.forEach((friend, index) => {
          const card = document.createElement("div");
          card.className = "friend-card";

          // 【修改点】：剔除 https://, http://, www. 等无用协议头，防止干扰
          const safeName = decodeHtmlEntity(friend.name);
          const safeDesc = decodeHtmlEntity(friend.description);
          const safeHost = decodeHtmlEntity(friend.host);
          const cleanUrl = (friend.url || "").replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
          
          // 将 Name 和 Host 组合为最高权重的“昵称”字段
card.dataset.name = safeName + " " + safeHost; 
card.dataset.desc = safeDesc;
card.dataset.url = cleanUrl;

          card.dataset.index = index; // 记录原始排序

          // ...（下面保留原有的 topRow, avatarImg, detailDiv 组装逻辑）...

          const topRow = document.createElement("div");
          topRow.className = "friend-card-top";

          const avatarImg = document.createElement("div");
          avatarImg.className = "friend-avatar";

          // 在线展示绿点声明
          let statusDot = null;
          if (friend.online === true) {
            statusDot = document.createElement("span");
            statusDot.className = "friend-status-dot online";
            statusDot.title = "站点响应正常";
          }

          if (friend.avatar) {
            const img = document.createElement("img");
            img.src = friend.avatar;
            img.alt = safeName;
            img.onerror = () => {
              avatarImg.textContent = safeName.charAt(0).toUpperCase();
              if (friend.online === true && statusDot) {
                avatarImg.appendChild(statusDot);
              }
            };
            avatarImg.appendChild(img);
            if (friend.online === true && statusDot) {
              avatarImg.appendChild(statusDot);
            }
          } else {
            avatarImg.textContent = safeName.charAt(0).toUpperCase();
            if (friend.online === true && statusDot) {
              avatarImg.appendChild(statusDot);
            }
          }

          const infoDiv = document.createElement("div");
          infoDiv.className = "friend-info";

          const nameSpan = document.createElement("span");
          nameSpan.className = "friend-name";
          nameSpan.textContent = safeName;

          const descSpan = document.createElement("span");
          descSpan.className = "friend-desc";

          const hasHost = safeHost && safeHost.trim() !== "";
          // 互换逻辑：卡片外层固定显示简介
          descSpan.textContent = safeDesc;

          infoDiv.appendChild(nameSpan);
          infoDiv.appendChild(descSpan);

          const jumpBtn = document.createElement("a");
          jumpBtn.className = "friend-jump-btn";
          jumpBtn.dataset.url = friend.url;
          jumpBtn.target = "_blank";
          jumpBtn.title = "访问网站";
          jumpBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>`;

          // 跳转按钮点击处理
          jumpBtn.addEventListener("click", (e) => {
            if (!card.classList.contains("expanded")) {
              return;
            }
            e.stopPropagation();
            window.open(jumpBtn.dataset.url, "_blank");
          });

          // 优化跳转按钮磁性吸附效果
          jumpBtn.addEventListener("mouseenter", () => {
            if (!card.classList.contains("expanded")) return;
            jumpBtn.style.transition = "transform 0.1s ease-out";
          });

          jumpBtn.addEventListener("mousemove", (e) => {
            if (!card.classList.contains("expanded")) return;

            const rect = jumpBtn.getBoundingClientRect();
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;

            const distanceX = e.clientX - centerX;
            const distanceY = e.clientY - centerY;

            const maxDistance = 12;
            const moveX = Math.max(
              -maxDistance,
              Math.min(maxDistance, distanceX * 0.4),
            );
            const moveY = Math.max(
              -maxDistance,
              Math.min(maxDistance, distanceY * 0.4),
            );

            jumpBtn.style.transform = `translate(${moveX}px, ${moveY}px) scale(1.1)`;
          });

          jumpBtn.addEventListener("mouseleave", () => {
            jumpBtn.style.transition =
              "transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)";
            jumpBtn.style.transform = "";
          });

          topRow.appendChild(avatarImg);
          topRow.appendChild(infoDiv);
          topRow.appendChild(jumpBtn);

          const detailsDiv = document.createElement("div");
          detailsDiv.className = "friend-card-details";

          // 友链地址点击复制功能
          const urlDiv = document.createElement("div");
          urlDiv.className = "detail-url";
          urlDiv.style.cursor = "pointer";
          urlDiv.title = "点击复制链接";

          const linkSvg = `<svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>`;
          const checkSvg = `<svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" class="check-anim" style="flex-shrink:0;"><polyline points="4 12 9 17 20 6"></polyline></svg>`;

          urlDiv.innerHTML = `<span class="url-icon-wrapper" style="display:inline-flex;align-items:center;">${linkSvg}</span> <span>${friend.url}</span>`;

          urlDiv.addEventListener("click", async (e) => {
            e.stopPropagation();
            try {
              await navigator.clipboard.writeText(friend.url);
              showToast("已复制: " + friend.url, "success");

              const iconWrapper = urlDiv.querySelector(".url-icon-wrapper");
              if (iconWrapper) {
                iconWrapper.innerHTML = checkSvg;
                setTimeout(() => {
                  iconWrapper.innerHTML = linkSvg;
                }, 2000);
              }
            } catch (err) {
              console.error("复制失败", err);
              showToast("复制失败，请手动选择复制", "error");
            }
          });

          const fullDescDiv = document.createElement("div");
          fullDescDiv.className = "detail-desc";

          if (hasHost) {
            // 存在昵称时，分别创建昵称和简介容器，并设置不同的字体大小
            const hostDiv = document.createElement("div");
            hostDiv.textContent = safeHost;
            hostDiv.style.fontSize = "0.95em"; // 昵称字体稍大
            hostDiv.style.fontWeight = "bold"; // 建议加粗以区分昵称
            hostDiv.style.marginBottom = "4px"; // 增加下边距与简介拉开距离

            const descDiv = document.createElement("div");
            descDiv.textContent = safeDesc;
            descDiv.style.fontSize = "0.85em"; // 简介字体略小，形成层次差距
            descDiv.style.opacity = "0.85"; // 稍微降低透明度减弱视觉比重

            fullDescDiv.appendChild(hostDiv);
            fullDescDiv.appendChild(descDiv);
          } else {
            // 不存在昵称时，兜底直接显示简介
            fullDescDiv.textContent = safeDesc;
          }

          detailsDiv.appendChild(urlDiv);
          detailsDiv.appendChild(fullDescDiv);

          card.appendChild(topRow);
          card.appendChild(detailsDiv);

          // 卡片点击逻辑绑定
          card.addEventListener("click", (e) => {
            const isExpanded = card.classList.contains("expanded");
            const isPC = window.innerWidth >= 600;

            if (isExpanded && e.target.closest(".friend-jump-btn")) return;

            if (isExpanded) {
              closeFriendCard(card, isPC);
            } else {
              cleanupExpandedFriendCards();

              if (applyBox && applyBox.classList.contains("expanded")) {
                if (typeof closeApplyBox === "function") closeApplyBox();
              }

              openFriendCard(card, isPC);
            }
          });

          card.style.transitionDelay = `${index * 50}ms`;
          friendsGrid.insertBefore(card, applyBox);
          void card.offsetWidth;
          card.classList.add("reveal");
          card.addEventListener("transitionend", function handler(e) {
            if (
              e.propertyName === "transform" ||
              e.propertyName === "opacity"
            ) {
              card.style.transitionDelay = "";
              card.removeEventListener("transitionend", handler);
            }
          });
        });
      } else {
        console.error("获取友链失败:", result.message || "数据结构异常");
        changeTextWithBlur(`&nbsp;<br>数据加载异常，请稍后重试`);
      }
    } catch (error) {
      console.error("无法加载友链数据:", error);
      if (error.message === "RATE_LIMITED") {
        changeTextWithBlur(rateLimitText);
      } else {
        changeTextWithBlur(networkErrorText);
      }
    }
  }
  // ================= 解决窗口改变大小时的对齐问题 =================
  window.addEventListener("resize", () => {
    const isPC = window.innerWidth >= 600;

    if (!isPC) {
      cleanupExpandedFriendCards();
      return;
    }

    const expandedCard = document.querySelector(
      ".friend-card.expanded.is-absolute",
    );
    if (!expandedCard || !expandedCard._placeholder) return;

    const placeholder = expandedCard._placeholder;
    const expandWidth = 40;
    const targetHeight = 195;
    const origHeight = 82;
    const heightDiff = targetHeight - origHeight;

    expandedCard.style.transition = "none";
    expandedCard.style.top = placeholder.offsetTop - heightDiff / 2 + "px";
    expandedCard.style.left = placeholder.offsetLeft - expandWidth / 2 + "px";
    expandedCard.style.width = placeholder.offsetWidth + expandWidth + "px";

    void expandedCard.offsetWidth;
    expandedCard.style.transition = "";
  });

  // 处理表单的展开与折叠
  if (applyBox && applyHeader) {
    applyBox.addEventListener("animationend", function handler(e) {
      if (e.animationName === "apply-box-entrance") {
        applyBox.style.animation = "none";
        applyBox.removeEventListener("animationend", handler);
      }
    });

    // 展开前：点击 applyHeader 展开
    applyHeader.addEventListener("click", function (e) {
      const isExpanded = applyBox.classList.contains("expanded");

      if (!isExpanded) {
        applyBox.classList.add("expanded");
        friendsGrid.classList.add("applying");

const searchContainer = document.getElementById("searchContainer");
        if (searchContainer) searchContainer.classList.add("hidden");

        setTimeout(() => {
          if (applyBox.classList.contains("expanded")) {
            friendsGrid.classList.add("hide-layout");
          }
        }, 400);
      }
    });

    // 叉号关闭逻辑
    const applyCloseWrapper = document.getElementById("applyCloseWrapper");
    const applyCloseBtn = document.getElementById("applyCloseBtn");

    if (applyCloseWrapper && applyCloseBtn) {
      // 1. 鼠标在 140px 感应区内移动时触发磁吸
      applyCloseWrapper.addEventListener("mousemove", function (e) {
        const rect = applyCloseWrapper.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        const distX = e.clientX - centerX;
        const distY = e.clientY - centerY;

        const deltaX = distX * 0.3;
        const deltaY = distY * 0.3;

        applyCloseBtn.style.transition =
          "transform 0.1s ease-out, background 0.3s ease";
        applyCloseBtn.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
      });

      // 2. 鼠标离开感应区后平滑复位
      applyCloseWrapper.addEventListener("mouseleave", function () {
        applyCloseBtn.style.transition =
          "transform 0.4s cubic-bezier(0.25, 1, 0.3, 1), background 0.3s ease";
        applyCloseBtn.style.transform = "translate(0, 0)";
      });

      // 3. 点击按钮关闭
      applyCloseBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        applyCloseBtn.style.transform = "translate(0, 0)";
        closeApplyBox();
      });
    }

    // 4. 全局点击处理：点击卡片外部触发收起
    document.addEventListener("click", function (event) {
      const activeCard = document.querySelector(".friend-card.expanded");
      if (activeCard && !activeCard.contains(event.target)) {
        const isPC = window.innerWidth >= 600;
        closeFriendCard(activeCard, isPC);
      }

      // 点击大卡片外部提醒
      if (applyBox && applyBox.classList.contains("expanded")) {
        if (
          !applyBox.contains(event.target) &&
          typeof applyCloseBtn !== "undefined" &&
          applyCloseBtn
        ) {
          applyCloseBtn.classList.remove("deepen-attention");
          void applyCloseBtn.offsetWidth; // 触发重绘
          applyCloseBtn.classList.add("deepen-attention");
        }
      }
    });
  }

  // 关闭申请箱
  function closeApplyBox() {
    applyBox.classList.remove("expanded");
    friendsGrid.classList.remove("hide-layout");
    void friendsGrid.offsetWidth;
    friendsGrid.classList.remove("applying");

const searchContainer = document.getElementById("searchContainer");
      if (searchContainer) searchContainer.classList.remove("hidden");


    if (applyBox && applyBox.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  // ================= 处理表单验证与提交 =================
  if (applyForm) {
    const applyFormWrapper = document.getElementById("applyFormWrapper");
    const verifyOverlay = document.getElementById("verifyOverlay");
    const verifyCancelBtn = document.getElementById("verifyCancelBtn");
    const verifyText = verifyOverlay
      ? verifyOverlay.querySelector(".verify-text")
      : null;

    // 退出验证状态并还原 UI
    function exitVerifyState() {
      if (applyFormWrapper) applyFormWrapper.classList.remove("is-verifying");
      if (verifyOverlay) verifyOverlay.classList.remove("active");

      if (typeof turnstile !== "undefined" && turnstileWidgetId !== null) {
        try {
          turnstile.reset(turnstileWidgetId);
        } catch (e) {}
      }
      setTimeout(() => {
        if (verifyText) verifyText.textContent = "很快就好…";
      }, 500);
    }

    // 点击取消验证按钮
    if (verifyCancelBtn) {
      verifyCancelBtn.addEventListener("click", exitVerifyState);
    }

    applyForm.addEventListener("submit", function (e) {
      e.preventDefault();

      // 1. 本地必填项检查
      let isFormValid = true;
      const requiredInputs = applyForm.querySelectorAll("input[required]");
      requiredInputs.forEach((input) => {
        if (!input.value.trim() || !input.checkValidity()) {
          isFormValid = false;
          input.classList.remove("input-error");
          void input.offsetWidth; // 强制重绘，使动画重新触发
          input.classList.add("input-error");

          if (input.dataset.errorTimer) {
            clearTimeout(Number(input.dataset.errorTimer));
          }
          input.dataset.errorTimer = setTimeout(() => {
            input.classList.remove("input-error");
            delete input.dataset.errorTimer;
          }, 2000);
        }
      });

      if (!isFormValid) {
        showToast("有未填写或格式错误的必填项...", "error");
        return;
      }
      // 2. 检查 Turnstile SDK 是否可用
      if (typeof turnstile === "undefined") {
        showToast("出问题了呜，请重试…", "error");
        return;
      }

      // 3. 展开高斯模糊与验证浮层
      applyFormWrapper.classList.add("is-verifying");
      if (verifyOverlay) verifyOverlay.classList.add("active");

      // 4. 调用验证流程
      startTurnstileVerification(
        function onSuccess(token) {
          executeSubmit(token);
        },
        function onError() {
          if (verifyText) verifyText.textContent = "出问题了欸，重试下..?";
        },
      );
    });

    // 5. 真正的 API 发送函数
    async function executeSubmit(turnstileToken) {
      if (verifyText) verifyText.textContent = "好耶，正在提交…";

      const name = document.getElementById("friendName").value.trim();
      const description = document.getElementById("friendDesc").value.trim();
      const url = document.getElementById("friendUrl").value.trim();
      const avatar = document.getElementById("friendAvatar").value.trim();
      const host = document.getElementById("friendHost")
        ? document.getElementById("friendHost").value.trim()
        : "";
      const email = document.getElementById("friendEmail").value.trim();
      const notes = document.getElementById("friendNotes").value.trim();

      const totalLength =
        name.length +
        description.length +
        url.length +
        avatar.length +
        host.length +
        email.length +
        notes.length;
      if (totalLength > 200) {
        showToast(
          `总内容长度（${totalLength} 字）超过 200 字上限了...`,
          "error",
        );
        exitVerifyState();
        return;
      }

      const payload = {
        name,
        description,
        url,
        avatar,
        host,
        email,
        notes,
        cf_turnstile_token: turnstileToken,
      };

      try {
        const response = await fetch(API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await response.json();

        if (result.success) {
          showToast(result.message || "谢谢喵，主人会尽快审核~", "success");
          exitVerifyState();
          if (typeof closeApplyBox === "function") closeApplyBox();
          setTimeout(() => {
            applyForm.reset();
          }, 500);
        } else {
          showToast("提交失败: " + result.message, "error");
          if (verifyText) verifyText.textContent = "出问题了欸，请重新验证…";
          if (typeof turnstile !== "undefined" && turnstileWidgetId !== null) {
            try {
              turnstile.reset(turnstileWidgetId);
            } catch (e) {}
          }
        }
      } catch (error) {
        console.error("Network Error:", error);
        showToast("网络好像出问题了…", "error");
        if (verifyText) verifyText.textContent = "网络异常，请重试…";
        if (typeof turnstile !== "undefined" && turnstileWidgetId !== null) {
          try {
            turnstile.reset(turnstileWidgetId);
          } catch (e) {}
        }
      }
    }
  }

  // ================= 处理右侧本站信息的点击复制 =================
  const copyBlocks = document.querySelectorAll(".md-code");
  const svgCopy = `<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
  const svgCheck = `<svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" class="check-anim"><polyline points="4 12 9 17 20 6"></polyline></svg>`;

  copyBlocks.forEach((block) => {
    block.addEventListener("click", async () => {
      const textToCopy = block.getAttribute("data-copy");
      if (!textToCopy) return;
      try {
        await navigator.clipboard.writeText(textToCopy);
        showToast("已复制: " + textToCopy, "success");
        const iconContainer = block.querySelector(".copy-icon");
        if (iconContainer) {
          iconContainer.innerHTML = svgCheck;
          iconContainer.classList.add("success");
          setTimeout(() => {
            iconContainer.innerHTML = svgCopy;
            iconContainer.classList.remove("success");
          }, 2000);
        }
      } catch (err) {
        console.error("复制失败", err);
        showToast("复制失败，请手动选择复制", "error");
      }
    });
  });

  // ==========================================
  // 友链申请须知 Markdown 文本与逻辑控制
  // ==========================================
  const friendNoticeMarkdown = `
# 好耶，是新的朋友 ✨

**很高兴能在这里遇到你～**

如果你也想和本站建立一个小小的连接，随时欢迎提交友链申请！

有几件小事想和你说一下：

- 网站要能够**正常访问哦**
- 欢迎先添加本站友链；如果暂时不方便，申请通过后再添加也可以
- 网站内容需**合法合规**，诱导跳转或纯商业盈利性质的网站不行喵

如果无法提交 那很抱歉… 可以通过邮箱发给我 [geuo7625@gmail.com](mailto:geuo7625@gmail.com)

---

## 友链管理说明
**关于头像缓存与显示**

- 默认不缓存头像；如需缓存，请在备注中注明「缓存头像」。缓存图片大小限制为 1MB。

**为了让大家都能有更好的访问体验，本站会偶尔做一些小整理：**

- 如果友链长期失效或网站内容发生较大变化，我可能会暂时调整友链状态；有特殊情况可以随时告诉我～


---


*感谢每一位愿意与本站建立连接的朋友。*
*愿我们都能在广阔的互联网世界里，留下属于自己的小小角落。✨*

`;

  // 初始化面板切换与 Markdown 内容渲染
  document.addEventListener("DOMContentLoaded", () => {
    // 1. 使用 marked 渲染 Markdown 到须知面板
    const noticeContainer = document.getElementById("noticeContent");
    if (noticeContainer && window.marked) {
      // 设置 marked 选项（可选：例如启用 GFM 换行）
      marked.setOptions({
        gfm: true,
        breaks: true,
      });

      noticeContainer.innerHTML = marked.parse(friendNoticeMarkdown);
    }

    // 2. 绑定分段滑块点击事件
    const tabBtns = document.querySelectorAll(".segmented-btn");
    const glider = document.getElementById("segmentedGlider");
    const panelsContainer = document.getElementById("panelsContainer");

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        // 关键：阻止点击事件冒泡到 apply-box / apply-header，防止被父级展开逻辑拦截
        e.stopPropagation();

        const targetTab = btn.getAttribute("data-tab");

        // 切换按钮激活样式
        tabBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        // 移动滑块
        if (glider) {
          glider.style.transform =
            targetTab === "notice" ? "translateX(100%)" : "translateX(0)";
        }

        // 切换面板状态
        if (panelsContainer) {
          panelsContainer.setAttribute("data-active-tab", targetTab);
        }
      });
    });
  });

  // ================= Turnstile 核心控制逻辑 =================
  let turnstileWidgetId = null;

  function startTurnstileVerification(onSuccess, onError) {
    if (!window.turnstile) return;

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
        turnstile.execute("#cf-turnstile-container");
      }
    }, 120);
  }

  // ================= 模糊匹配与得分算法 =================
  function getMatchScore(query, text) {
    if (!query) return 0;
    // 1. 完全包含（精准匹配得分最高）
    if (text.includes(query)) return 1000;
    
    // 2. 顺序模糊匹配（例如输入 "guo" 可以匹配到 "geuo"）
    let queryIdx = 0;
    let matchIndices = [];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === query[queryIdx]) {
        matchIndices.push(i);
        queryIdx++;
        if (queryIdx === query.length) break;
      }
    }
    // 如果所有字符按顺序命中，根据字符分散程度给分
    if (queryIdx === query.length) {
      let spread = matchIndices[matchIndices.length - 1] - matchIndices[0];
      return Math.max(100, 500 - spread); 
    }

    // 3. 容错匹配（打错一个字，仅限词长 >= 3）
    if (query.length >= 3) {
      for (let i = 0; i < query.length; i++) {
        let tempQuery = query.slice(0, i) + query.slice(i + 1);
        if (text.includes(tempQuery)) return 50; 
      }
    }
    return 0; // 不匹配
  }

  // ================= 极致平滑的 FLIP 布局动画 =================
  function applySmoothLayout(cards, matchScores, isSearching, updateDOMCallback) {
    const allElements = [...cards];
    if (applyBox) allElements.push(applyBox);

    // 1. 记录初始位置 (First)
    const firstRects = new Map();
    allElements.forEach(el => {
      if (el.style.display !== 'none') {
        firstRects.set(el, el.getBoundingClientRect());
      }
    });

    // 2. 更新 DOM 状态 (执行排序和显隐)
    updateDOMCallback();

    // 3. 记录新位置 (Last)
    const lastRects = new Map();
    allElements.forEach(el => {
      if (el.style.display !== 'none') {
        lastRects.set(el, el.getBoundingClientRect());
      }
    });

    // 4. Invert & Play (计算位移并应用丝滑过渡)
    allElements.forEach(el => {
      const first = firstRects.get(el);
      const last = lastRects.get(el);

      if (first && last) {
        // 卡片移动了位置：瞬间逆向偏移，然后动画归位
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (dx !== 0 || dy !== 0) {
          el.style.transform = `translate(${dx}px, ${dy}px)`;
          el.style.transition = 'none';
          requestAnimationFrame(() => {
            el.style.transform = 'translate(0, 0)';
            el.style.transition = 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)';
          });
        }
      } else if (!first && last) {
        // 卡片新出现：从缩小透明状态弹入
        el.style.opacity = '0';
        el.style.transform = 'scale(0.8)';
        el.style.transition = 'none';
        requestAnimationFrame(() => {
          el.style.opacity = '1';
          el.style.transform = 'scale(1)';
          el.style.transition = 'transform 0.4s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.4s ease';
        });
      } else if (first && !last) {
        // 卡片消失：在原地生成一个幽灵替身缓慢消散，避免 DOM 突变产生的僵硬感
        const clone = el.cloneNode(true);
        clone.style.position = 'absolute';
        clone.style.top = `${first.top + window.scrollY}px`;
        clone.style.left = `${first.left + window.scrollX}px`;
        clone.style.width = `${first.width}px`;
        clone.style.height = `${first.height}px`;
        clone.style.margin = '0';
        clone.style.pointerEvents = 'none';
        clone.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        clone.style.zIndex = '0';
        document.body.appendChild(clone);
        
        requestAnimationFrame(() => {
          clone.style.opacity = '0';
          clone.style.transform = 'scale(0.8)';
          setTimeout(() => clone.remove(), 300);
        });
      }
    });

    // 动画结束后清理行内样式
    setTimeout(() => {
      allElements.forEach(el => {
        if (el.style.display !== 'none') {
          el.style.transition = '';
          el.style.transform = '';
        }
      });
    }, 420);
  }

  // ================= 前端智能搜索控制器 (Fuse.js + Pinyin-Pro 强力驱动版) =================
  const searchInput = document.getElementById("friendSearchInput");
  const searchClearBtn = document.getElementById("searchClearBtn");
  let searchDebounceTimer = null;
  let lastResultSignature = 'ALL'; 

  if (searchInput && searchClearBtn) {
    searchInput.addEventListener("input", (e) => {
      let rawKeyword = e.target.value.trim().toLowerCase();
      rawKeyword = rawKeyword.replace(/^https?:\/\/?/i, '').replace(/^www\./i, '');
      const cleanKeyword = rawKeyword.replace(/\s+/g, '');

      const cards = Array.from(friendsGrid.querySelectorAll(".friend-card:not(.friend-card-placeholder)"));
      let matchScores = [];
      let isSearching = false;

      if (cleanKeyword === '' || cleanKeyword === '.' || cleanKeyword === '/') {
        cards.forEach(card => {
          matchScores.push({ card, isMatch: true, rank: parseInt(card.dataset.index) });
        });
      } else {
        isSearching = true;
        
        // 1. 提取结构化数据，并动态生成拼音缓冲索引
        const fuseData = cards.map(card => {
          const name = card.dataset.name || "";
          const desc = card.dataset.desc || "";
          const url = card.dataset.url || "";
          
          let namePinyin = "", namePinyinFirst = "";
          let descPinyin = "", descPinyinFirst = "";
          
          // 若 pinyin-pro 加载成功，则生成无音调全拼及首字母
          if (window.pinyinPro) {
            const { pinyin } = window.pinyinPro;
            namePinyin = pinyin(name, { toneType: 'none', type: 'string' }).replace(/\s/g, '');
            namePinyinFirst = pinyin(name, { pattern: 'first', toneType: 'none', type: 'string' }).replace(/\s/g, '');
            
            descPinyin = pinyin(desc, { toneType: 'none', type: 'string' }).replace(/\s/g, '');
            descPinyinFirst = pinyin(desc, { pattern: 'first', toneType: 'none', type: 'string' }).replace(/\s/g, '');
          }

          return {
            card: card,
            name: name,
            namePinyin: namePinyin,
            namePinyinFirst: namePinyinFirst,
            desc: desc,
            descPinyin: descPinyin,
            descPinyinFirst: descPinyinFirst,
            url: url,
            index: parseInt(card.dataset.index)
          };
        });

        // 2. Fuse 引擎配置参数（严格控制权重层级）
        const fuseOptions = {
          includeScore: true,
          threshold: 0.35,       // 收紧容错率，防止拼音短字符串误杀
          ignoreLocation: true, 
          keys: [
            { name: 'name', weight: 5 },                // 原文昵称：绝对优先
            { name: 'namePinyin', weight: 4 },          // 昵称全拼：极高权重
            { name: 'namePinyinFirst', weight: 3.5 },   // 昵称首字母：高权重
            { name: 'desc', weight: 2 },                // 原文简介：中等权重
            { name: 'descPinyin', weight: 1.5 },        // 简介全拼：低权重
            { name: 'descPinyinFirst', weight: 1 },     // 简介首字母：极低权重
            { name: 'url', weight: 0.5 }                // URL：垫底权重
          ]
        };

        const fuse = new Fuse(fuseData, fuseOptions);
        const fuseResults = fuse.search(cleanKeyword);

        // 3. 重组为渲染流需要的结构
        const matchedCards = new Set();
        fuseResults.forEach((result, idx) => {
          matchedCards.add(result.item.card);
          matchScores.push({
            card: result.item.card,
            score: result.score,
            isMatch: true,
            index: result.item.index,
            rank: idx + 1 // 依从 Fuse 权重计算出的严谨名次
          });
        });

        // 补全未命中的卡片供动画引擎执行消失动效
        cards.forEach(card => {
          if (!matchedCards.has(card)) {
            matchScores.push({
              card: card,
              score: 1, 
              isMatch: false,
              index: parseInt(card.dataset.index)
            });
          }
        });
      }

      // 生成状态签名，避免无效重排
      const visibleMatches = matchScores.filter(m => m.isMatch).sort((a, b) => a.rank - b.rank);
      const currentSignature = isSearching ? visibleMatches.map(m => m.card.dataset.index).join(',') : 'ALL';
      
      if (currentSignature === lastResultSignature) return;
      lastResultSignature = currentSignature;

      // 执行 FLIP 平滑动画重排
      applySmoothLayout(cards, matchScores, isSearching, () => {
        if (isSearching) {
          cards.forEach(card => {
            const match = matchScores.find(m => m.card === card);
            if (match.isMatch) {
              card.style.display = "";
              card.style.order = match.rank;
            } else {
              card.style.display = "none";
            }
          });
          if (applyBox) applyBox.style.display = "none";
        } else {
          cards.forEach(card => {
            card.style.display = "";
            card.style.order = parseInt(card.dataset.index) + 1; 
          });
          if (applyBox) {
            applyBox.style.display = "";
            applyBox.style.order = -1;
          }
        }
      });

      // 更新顶部计数器状态
      if (!isSearching) {
        searchClearBtn.classList.remove("show");
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          changeTextWithBlur(`${totalFriendsCount} 个朋友，排名不分先后`);
        }, 150);
      } else {
        searchClearBtn.classList.add("show");
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          changeTextWithBlur(`找到了 ${visibleMatches.length} 个朋友的友链`);
        }, 150);
      }
    });

    searchClearBtn.addEventListener("click", () => {
      searchInput.value = "";
      searchInput.dispatchEvent(new Event("input")); 
      searchInput.focus(); 
    });
  }


  // 初始化加载友链列表
  loadFriends();
})();
