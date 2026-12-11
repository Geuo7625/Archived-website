(function () {
  const elasticBezier =
    "left 0.5s cubic-bezier(0.34, 1.3, 0.64, 1), width 0.5s cubic-bezier(0.34, 1.3, 0.64, 1)";

  const navMenuConfig = [
    {
      id: "",
      defaultTitle: "首页",
      path: "/",
      children: [{ title: "首页", path: "/" }],
    },
    {
      id: "records",
      defaultTitle: "记录",
      path: "/posts",
      children: [
        { title: "说说", path: "/moments" },
        { title: "文章", path: "/posts" },
      ],
    },
    {
      id: "interact",
      defaultTitle: "往来",
      path: "/circle",
      children: [
        { title: "友链", path: "/circle" },
        { title: "留言", path: "/echo" },
      ],
    },
    {
      id: "about",
      defaultTitle: "更多",
      path: "/profile",
      children: [
        { title: "关于", path: "/profile" },
        { title: "跃迁↗", path: "https://travel.moe/go" },
      ],
    },
    {
      id: "status",
      defaultTitle: "状态",
      path: "/status",
      children: [
        { title: "状态", path: "/status" },
        { title: "详细↗", path: "https://status.geuo.org/status/e" },
      ],
    },
  ];

  // 判断当前设备是否为手机/移动设备
  function isMobileDevice() {
    return (
      window.innerWidth <= 768 || window.matchMedia("(pointer: coarse)").matches
    );
  }

  // 判断当前页面加载是否来源于浏览器的“前进/后退”
  function isBackForwardNav() {
    const navEntries =
      performance.getEntriesByType &&
      performance.getEntriesByType("navigation");
    if (navEntries && navEntries.length > 0) {
      return navEntries[0].type === "back_forward";
    }
    if (window.performance && window.performance.navigation) {
      return window.performance.navigation.type === 2; // TYPE_BACK_FORWARD
    }
    return false;
  }

  // 全局共享的状态 API
  let indicatorAPI = {
    moveTo: () => {},
    lock: () => {},
    isLocked: () => false,
    getActiveLink: () => null,
    cancelLeave: () => {},
    syncParent: () => {},
    resetLastHovered: () => {},
  };

  // 禁用加载延迟，非阻塞自执行轮询
  const boot = () => {
    if (document.body) {
      initNavSystem();
    } else {
      requestAnimationFrame(boot);
    }
  };
  boot();

  function initNavSystem() {
    buildNavDOM();
    initIndicatorLogic(); // 一级菜单滑块动画计算
    initScrollBehavior(); // 上下滚动隐藏/显示逻辑
    initSubMenuEngine(); // 二级菜单定位与展开动画计算
  }

  function buildNavDOM() {
    const currentPath = window.location.pathname;
    const targetContainer =
      document.getElementById("navContainer") || document.body;

    let htmlStr = `<div class="nav-shell"><div class="nav-content">`;

    navMenuConfig.forEach((item, index) => {
      let displayTitle = item.title || item.defaultTitle;
      let isActiveParent = false;

      if (
        item.path === currentPath ||
        (item.path !== "/" && currentPath.startsWith(item.path))
      ) {
        isActiveParent = true;
      }
      if (item.children) {
        const activeChild = item.children.find(
          (c) =>
            c.path === currentPath ||
            (c.path !== "/" && currentPath.startsWith(c.path)),
        );
        if (activeChild) {
          displayTitle = activeChild.title;
          isActiveParent = true;
        }
      }

      const activeClass = isActiveParent ? "active" : "";
      const childData = item.children ? `data-id="${item.id}"` : "";

      const isExternal =
        item.target === "_blank" ||
        item.external ||
        /^https?:\/\//i.test(item.path || "");
      const targetAttr = isExternal
        ? ' target="_blank" rel="noopener noreferrer"'
        : "";

      htmlStr += `<a href="${item.path || "#"}" class="nav-link ${activeClass}" ${childData} data-idx="${index}"${targetAttr}>${displayTitle}</a>`;
    });

    htmlStr += `<div class="nav-indicator"></div></div></div>`;

    if (
      targetContainer === document.body &&
      !document.getElementById("navContainer")
    ) {
      const wrapper = document.createElement("div");
      wrapper.id = "navContainer";
      wrapper.innerHTML = htmlStr;
      document.body.prepend(wrapper);
    } else {
      targetContainer.innerHTML = htmlStr;
    }

    if (!document.querySelector(".sub-nav-shell")) {
      const subShell = document.createElement("div");
      subShell.className = "sub-nav-shell";
      subShell.innerHTML = `<div class="sub-nav-content"></div>`;
      document.body.appendChild(subShell);

      const measureNode = document.createElement("div");
      measureNode.className = "sub-nav-measure";
      document.body.appendChild(measureNode);
    }
  }

  function initIndicatorLogic() {
    const navLinks = document.querySelectorAll(".nav-link");
    const navIndicator = document.querySelector(".nav-indicator");
    const subShell = document.querySelector(".sub-nav-shell");
    const navShell = document.querySelector(".nav-shell");
    let currentIndex = -1,
      activeLink = null;
    let isLocked = false;
    let leaveTimer = null; // 离场防抖定时器
    let lastHoveredLink = null; // 记忆最后一次悬浮的主菜单，处理按钮缝隙滑动
    let hasPlayedTransition = false; // 防重标记

    navLinks.forEach((link, index) => {
      if (link.classList.contains("active")) {
        currentIndex = index;
        activeLink = link;
      }
    });

    indicatorAPI.getActiveLink = () => activeLink;
    indicatorAPI.isLocked = () => isLocked;
    indicatorAPI.lock = () => {
      isLocked = true;
    };
    indicatorAPI.cancelLeave = () => {
      clearTimeout(leaveTimer);
    };
    indicatorAPI.resetLastHovered = () => {
      lastHoveredLink = null;
    };

    indicatorAPI.moveTo = (link, animate = true) => {
      if (!link || !navIndicator) return;

      // 使用 offsetLeft / offsetWidth 替代 getBoundingClientRect()
      // 不受导航栏 transform / translateY 动画的影响，彻底解决恢复显示时偏移的问题
      const left = link.offsetLeft;
      const width = link.offsetWidth;

      navIndicator.style.transition = animate ? elasticBezier : "none";
      navIndicator.style.left = `${left}px`;
      navIndicator.style.width = `${width}px`;
      if (navIndicator.dataset.ready === "true") {
        navIndicator.style.opacity = "1";
      }
    };

    // 动态计算目标：优先显式悬浮项 > 二级菜单对应的父级 > 缝隙记忆项 > 活动页
    function getHoverOrActiveTarget(hoveredLink) {
      if (hoveredLink) return hoveredLink;
      if (subShell && subShell.classList.contains("is-active")) {
        const parentId = subShell.getAttribute("data-active-parent");
        if (parentId) {
          const parentLink = document.querySelector(
            `.nav-link[data-id="${parentId}"]`,
          );
          if (parentLink) return parentLink;
        }
      }
      return lastHoveredLink || activeLink;
    }

    indicatorAPI.syncParent = () => {
      if (isLocked) return;
      clearTimeout(leaveTimer);
      const target = getHoverOrActiveTarget(null);
      if (target) indicatorAPI.moveTo(target, true);
    };

    // 统一处理鼠标彻底离开导航系统的逻辑
    function triggerResetToActive() {
      if (isLocked) return;
      clearTimeout(leaveTimer);
      // 若二级菜单处于激活展开状态，暂不归位，交由二级菜单关闭回调统一处理
      if (subShell && subShell.classList.contains("is-active")) return;

      leaveTimer = setTimeout(() => {
        lastHoveredLink = null;
        if (activeLink) indicatorAPI.moveTo(activeLink, true);
      }, 100);
    }

    // 一级菜单点击和悬浮事件
    navLinks.forEach((link, index) => {
      link.addEventListener("click", function (e) {
        setTimeout(() => {
          if (!e.defaultPrevented && link.getAttribute("href") !== "#") {
            indicatorAPI.lock();
            // 手机：只记录点击，跳转后再滑动
            // 电脑：常规点击先滑动，跳转后直接精确定位
            if (!isMobileDevice()) {
              indicatorAPI.moveTo(link, true);
            }
          }
        }, 0);
      });

      link.addEventListener("pointerenter", (e) => {
        if (isLocked) return;
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          clearTimeout(leaveTimer);
          lastHoveredLink = link;
          indicatorAPI.moveTo(link, true);
        }
      });
    });

    // 鼠标在导航框架内移动：缝隙处依然保持吸附，防抖抖动
    if (navShell) {
      navShell.addEventListener("pointermove", (e) => {
        if (isLocked) return;
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          clearTimeout(leaveTimer);
          const hoveredLink = e.target.closest(".nav-link");
          if (hoveredLink) {
            lastHoveredLink = hoveredLink;
            indicatorAPI.moveTo(hoveredLink, true);
          } else {
            const target = getHoverOrActiveTarget(null);
            if (target) indicatorAPI.moveTo(target, true);
          }
        }
      });

      navShell.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          if (!e.relatedTarget || !e.relatedTarget.closest(".sub-nav-shell")) {
            triggerResetToActive();
          }
        }
      });
    }

    // 二级菜单鼠标事件与点击处理
    if (subShell) {
      subShell.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          indicatorAPI.cancelLeave();
          indicatorAPI.syncParent();
        }
      });

      subShell.addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          indicatorAPI.cancelLeave();
          indicatorAPI.syncParent();
        }
      });

      subShell.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          if (!e.relatedTarget || !e.relatedTarget.closest(".nav-shell")) {
            triggerResetToActive();
          }
        }
      });

      // 修改后：增加 !isMobileDevice() 判断
      subShell.addEventListener("click", (e) => {
        const subLink = e.target.closest(".sub-nav-link");
        if (subLink) {
          setTimeout(() => {
            if (!e.defaultPrevented && subLink.getAttribute("href") !== "#") {
              indicatorAPI.lock();
              const parentId = subShell.getAttribute("data-active-parent");
              if (parentId) {
                const parentLink = document.querySelector(
                  `.nav-link[data-id="${parentId}"]`,
                );
                // 仅电脑端在跳转前移动滑块，手机端不移动（留到页面加载后统一滑动）
                if (parentLink && !isMobileDevice()) {
                  indicatorAPI.moveTo(parentLink, true);
                }
              }
            }
          }, 0);
        }
      });
    }

    // 统一处理页面载入/切页后的滑块动画逻辑
    function playPageTransitionIfNeeded(isPersisted = false) {
      if (hasPlayedTransition && !isPersisted) return;
      hasPlayedTransition = true;
      navIndicator.dataset.ready = "true";

      const prevIndexStr = sessionStorage.getItem("lastMenuIndex");
      const prevIndex = prevIndexStr !== null ? parseInt(prevIndexStr, 10) : -1;
      const hasValidPrev =
        !isNaN(prevIndex) && prevIndex !== currentIndex && navLinks[prevIndex];

      // 是否来源于浏览器的“前进/后退”
      const isBackForward = isPersisted || isBackForwardNav();

      // 手机端常规切页 OR 任何设备（含电脑）的前进/后退：先跳转后滑动
      if ((isMobileDevice() || isBackForward) && hasValidPrev && activeLink) {
        const prevItem = navLinks[prevIndex];
        safeMeasure(prevItem, (measuredPrev) => {
          safeMeasure(activeLink, (measuredActive) => {
            // 移动端/后退动画：隐藏滑块，准备旧位置
            navIndicator.style.opacity = "0";

            // 设置旧位置（无动画）
            indicatorAPI.moveTo(measuredPrev, false);

            // 强制浏览器完成布局计算
            void navIndicator.offsetWidth;

            requestAnimationFrame(() => {
              // 再下一帧开始动画
              requestAnimationFrame(() => {
                // 显示并移动到目标位置
                navIndicator.style.opacity = "1";
                indicatorAPI.moveTo(measuredActive, true);
              });
            });
          });
        });
      } else if (activeLink) {
        // 电脑版常规点击：上一页离开前已完成滑动，本页直接精确定位，不重复动画
        safeMeasure(activeLink, (measuredActive) => {
          indicatorAPI.moveTo(measuredActive, false);
        });
      }

      // 评估完成后，实时保存当前页面的菜单索引供下次跳转/后退对比
      if (currentIndex !== -1) {
        sessionStorage.setItem("lastMenuIndex", currentIndex.toString());
      }
    }

    // 页面初始化完成后触发一次
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        playPageTransitionIfNeeded(false);
      });
    });

    // 兼容 BFCache 恢复页面（浏览器后退/前进缓存时触发）
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) {
        playPageTransitionIfNeeded(true);
      }
    });

    // 容器尺寸监听
    const navContainer =
      document.querySelector(".nav-content") ||
      document.querySelector(".nav-shell");
    if (navContainer && window.ResizeObserver) {
      new ResizeObserver(() => {
        if (
          activeLink &&
          !isLocked &&
          !subShell?.classList.contains("is-active")
        ) {
          indicatorAPI.moveTo(activeLink, false);
        }
      }).observe(navContainer);
    }
  }

  function safeMeasure(element, callback) {
    if (!element) return;
    if (element.offsetWidth > 0) {
      callback(element);
      return;
    }
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth > 0) {
        callback(element);
        observer.disconnect();
      }
    });
    observer.observe(element);
  }

  function initSubMenuEngine() {
    const subShell = document.querySelector(".sub-nav-shell");
    const subContent = document.querySelector(".sub-nav-content");
    const measureNode = document.querySelector(".sub-nav-measure");
    const parentLinks = document.querySelectorAll(".nav-link[data-id]");

    let hoverTimer = null;
    let currentActiveId = null;

    function switchSubMenu(linkElement, childrenData) {
      clearTimeout(hoverTimer);
      const parentId = linkElement.getAttribute("data-id");

      if (subShell) subShell.setAttribute("data-active-parent", parentId);

      const newInnerHtml = childrenData
        .map((child) => {
          const currentPath = window.location.pathname.replace(/\/$/, "");

          const isActive =
            currentPath === child.path.replace(/\/$/, "") ? "active" : "";
          const isExternal =
            child.target === "_blank" ||
            child.external ||
            /^https?:\/\//i.test(child.path || "");
          const targetAttr = isExternal
            ? ' target="_blank" rel="noopener noreferrer"'
            : "";

          return `<a href="${child.path}" class="sub-nav-link ${isActive}"${targetAttr}>${child.title}</a>`;
        })
        .join("");

      measureNode.innerHTML = newInnerHtml;
      const targetWidth = measureNode.getBoundingClientRect().width;

      const linkRect = linkElement.getBoundingClientRect();
      let targetLeft = linkRect.left + linkRect.width / 2 - targetWidth / 2;

      const maxLeft = window.innerWidth - targetWidth - 12;
      targetLeft = Math.max(12, Math.min(targetLeft, maxLeft));

      const targetTop = linkRect.bottom + 10;

      if (currentActiveId !== parentId) {
        currentActiveId = parentId;
        subContent.style.opacity = "0";

        document.documentElement.style.setProperty(
          "--sub-width",
          `${targetWidth}px`,
        );
        document.documentElement.style.setProperty(
          "--sub-left",
          `${targetLeft}px`,
        );
        document.documentElement.style.setProperty(
          "--sub-top",
          `${targetTop}px`,
        );

        setTimeout(() => {
          subContent.innerHTML = newInnerHtml;
          subContent.style.opacity = "1";
        }, 90);
      } else {
        document.documentElement.style.setProperty(
          "--sub-width",
          `${targetWidth}px`,
        );
        document.documentElement.style.setProperty(
          "--sub-left",
          `${targetLeft}px`,
        );
        document.documentElement.style.setProperty(
          "--sub-top",
          `${targetTop}px`,
        );
      }

      subShell.classList.add("is-active");
    }

    // 新增：点击二级菜单项后立即收起二级菜单
    subShell.addEventListener("click", (e) => {
      const subLink = e.target.closest(".sub-nav-link");
      if (subLink) {
        hideSubMenu(true);
      }
    });

    function hideSubMenu(immediately = false) {
      clearTimeout(hoverTimer);
      const doHide = () => {
        subShell.classList.remove("is-active");
        currentActiveId = null;
        indicatorAPI.resetLastHovered();
        // 二级菜单关闭后，如果滑块未锁定，平滑回归当前活动项
        if (!indicatorAPI.isLocked() && indicatorAPI.getActiveLink()) {
          indicatorAPI.moveTo(indicatorAPI.getActiveLink(), true);
        }
      };

      if (immediately) {
        doHide();
      } else {
        hoverTimer = setTimeout(doHide, 280);
      }
    }

    parentLinks.forEach((link) => {
      const id = link.getAttribute("data-id");
      const config = navMenuConfig.find((c) => c.id === id);
      if (!config || !config.children) return;

      link.addEventListener("pointerenter", function (e) {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          switchSubMenu(this, config.children);
        }
      });

      link.addEventListener("pointerleave", function (e) {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          hideSubMenu(false);
        }
      });

      link.addEventListener("click", function (e) {
        if (
          currentActiveId === id &&
          subShell.classList.contains("is-active")
        ) {
          hideSubMenu(true);
        } else {
          e.preventDefault();
          e.stopPropagation();
          switchSubMenu(this, config.children);
        }
      });
    });

    document.querySelectorAll(".nav-link:not([data-id])").forEach((link) => {
      link.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          hideSubMenu(true);
        }
      });
    });

    subShell.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse" || e.pointerType === "pen")
        clearTimeout(hoverTimer);
    });
    subShell.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse" || e.pointerType === "pen")
        hideSubMenu(false);
    });

    document.addEventListener("click", (e) => {
      const isNavClick =
        e.target.closest(".nav-shell") || e.target.closest(".sub-nav-shell");
      if (!isNavClick) hideSubMenu(true);
    });

    window.addEventListener("resize", () => hideSubMenu(true), {
      passive: true,
    });
  }

  function getMainContainer() {
    return (
      document.getElementById("mainContainer") ||
      document.querySelector(".main-container")
    );
  }

  function getGlobalScrollTop() {
    const mainContainer = getMainContainer();
    if (mainContainer) {
      const style = window.getComputedStyle(mainContainer);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        return mainContainer.scrollTop;
      }
    }
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  function initScrollBehavior() {
    const navShell = document.querySelector(".nav-shell");
    const subShell = document.querySelector(".sub-nav-shell");
    const mainContainer = getMainContainer();
    if (!navShell) return;

    let lastScrollY = getGlobalScrollTop();
    let ticking = false;

    const delta = 4;

    function onScrollUpdate() {
      const currentScrollY = getGlobalScrollTop();

      if (currentScrollY <= 10) {
        navShell.classList.remove("is-scrolled");
        navShell.classList.remove("is-hidden");
        if (subShell) subShell.classList.remove("is-hidden");
      } else {
        navShell.classList.add("is-scrolled");
      }

      const scrollDiff = currentScrollY - lastScrollY;

      if (Math.abs(scrollDiff) > delta) {
        if (scrollDiff > 0 && currentScrollY > 40) {
          navShell.classList.add("is-hidden");
          if (subShell) subShell.classList.add("is-hidden");
        } else if (scrollDiff < 0) {
          const wasHidden = navShell.classList.contains("is-hidden");
          navShell.classList.remove("is-hidden");
          if (subShell) subShell.classList.remove("is-hidden");

          // 重新显示时，若滑块未锁定，校准一次位置
          if (wasHidden) {
            requestAnimationFrame(() => {
              indicatorAPI.syncParent();
            });
          }
        }

        lastScrollY = currentScrollY;
      }

      ticking = false;
    }

    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(onScrollUpdate);
        ticking = true;
      }
    };

    if (mainContainer)
      mainContainer.addEventListener("scroll", handleScroll, {
        passive: true,
      });
    window.addEventListener("scroll", handleScroll, { passive: true });
  }
})();
