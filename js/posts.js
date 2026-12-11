import { renderMarkdown, renderMermaidDiagrams } from "./marked.js";


// 后端 API 根地址
const API_BASE = "https://api.geuo.org";
let allPosts = [];
let catalogPromise = null; // 用于消除目录加载的竞态条件

// ================= 网络请求与自动重试辅助函数 =================

/**
 * 带自动重试与指数退避的 fetch 封装
 */
async function fetchWithRetry(url, options = {}, retries = 3, delay = 1000) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) {
        // 如果是 4xx 客户端错误（除了 408/429 外），通常重试无效，直接抛错
        if (
          res.status >= 400 &&
          res.status < 500 &&
          res.status !== 408 &&
          res.status !== 429
        ) {
          throw new Error(`请求失败，状态码: ${res.status}`);
        }
        throw new Error(`服务器响应异常: ${res.status}`);
      }
      return res;
    } catch (err) {
      const isLastAttempt = i === retries - 1;
      if (isLastAttempt) throw err;
      console.warn(
        `[网络重试] 请求 ${url} 失败 (${err.message})，${delay}ms 后进行第 ${i + 1} 次重试...`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 1.5; // 指数退避增长
    }
  }
}

const postApiService = {
  // 1. 获取文章列表（带重试）
  async fetchPostCatalog() {
    const res = await fetchWithRetry(`${API_BASE}/article/list`, {}, 3, 800);
    const result = await res.json();
    return result.data || [];
  },
  // 2. 根据 id 获取文章纯 Markdown 正文（带重试）
  async fetchPostContent(id) {
    const res = await fetchWithRetry(
      `${API_BASE}/article/post/${id}`,
      {},
      3,
      1000,
    );
    const result = await res.json();
    return result.data;
  },
};

/**
 * 确保目录数据优先加载完成，防止直链/前进后退时 allPosts 为空
 */
function ensureCatalogLoaded() {
  if (!catalogPromise) {
    catalogPromise = postApiService
      .fetchPostCatalog()
      .then((data) => {
        allPosts = data;
        return allPosts;
      })
      .catch((err) => {
        catalogPromise = null; // 重置以允许下一次点击/刷新时重试
        throw err;
      });
  }
  return catalogPromise;
}

let isClickingTOC = false;
let tocClickTimeout = null;
let currentActivePostId = null;
let tocHeadings = [];
const MINI_RING_RADIUS = 8.5;
const MINI_CIRCUMFERENCE = 2 * Math.PI * MINI_RING_RADIUS;

// ================= 路由与匹配辅助工具函数 =================

function getPostIdentifierFromPath() {
  const pathParts = window.location.pathname.split("/").filter(Boolean);

  if (
    pathParts.length >= 2 &&
    ["posts", "post", "article"].includes(pathParts[0])
  ) {
    return decodeURIComponent(pathParts[1]);
  }

  if (
    pathParts.length === 1 &&
    ["posts", "post", "article"].includes(pathParts[0])
  ) {
    return null;
  }

  const params = new URLSearchParams(window.location.search);
  const queryId = params.get("id") || params.get("name");
  if (queryId) return queryId;

  if (pathParts.length === 1) {
    return decodeURIComponent(pathParts[0]);
  }

  return null;
}

function findPostByIdentifier(identifier, postsList = allPosts) {
  if (!identifier || !postsList.length) return null;

  const target = String(identifier).trim().toLowerCase();

  // 1. 优先级一：严格匹配 ID
  const matchById = postsList.find(
    (p) => String(p.id).toLowerCase() === target
  );
  if (matchById) return matchById;

  // 2. 优先级二：匹配 标题 (title)
  const matchByTitle = postsList.find(
    (p) => p.title && String(p.title).toLowerCase() === target
  );
  if (matchByTitle) return matchByTitle;

  // 3. 优先级三：匹配 文件名 (filename)
  // 兼容逻辑：同时判断带后缀和去后缀的情况
  const matchByFilename = postsList.find((p) => {
    if (!p.filename) return false;
    const filename = String(p.filename).toLowerCase();
    return filename === target || filename.replace(/\.md$/, '') === target;
  });
  if (matchByFilename) return matchByFilename;

  // 4. 兜底兼容：保留原有逻辑对 slug 和 name 的匹配
  const matchByOther = postsList.find((p) => {
    const slug = p.slug ? String(p.slug).toLowerCase() : "";
    const name = p.name ? String(p.name).toLowerCase() : "";
    return slug === target || name === target;
  });

  return matchByOther || null;
}

function updatePostUrl(identifier) {
  const newPath = identifier
    ? `/posts/${encodeURIComponent(identifier)}`
    : "/posts/";
  if (window.location.pathname !== newPath) {
    history.pushState({ postIdentifier: identifier }, "", newPath);
  }
}

function resetToListView() {
  currentActivePostId = null;
  const blogLayout = document.getElementById("blogLayout");
  const listPanel = document.getElementById("listPanel");

  if (blogLayout) {
    blogLayout.classList.remove("has-active");
  }

  if (listPanel) {
    const cards = listPanel.querySelectorAll(".post-card");
    cards.forEach((c) => c.classList.remove("active"));
  }

  const mobileFloatMenu = document.getElementById("mobileFloatMenu");
  if (mobileFloatMenu) {
    mobileFloatMenu.classList.remove("is-visible");
  }
}

// ================= 页面初始化与事件监听 =================

document.addEventListener("DOMContentLoaded", () => {
  initPostsApp();
  initWidgetListeners();
  initDynamicLayout();
  initMobileFloatMenu();

  window.addEventListener("popstate", async () => {
    const currentIdentifier = getPostIdentifierFromPath();

    if (!currentIdentifier) {
      resetToListView();
      document.getElementById("backToListBtn")?.click();
    } else {
      await openPost(currentIdentifier);
    }
  });
});

async function openPost(identifier) {
  if (!identifier) {
    resetToListView();
    return;
  }

  try {
    const posts = await ensureCatalogLoaded();
    const post = findPostByIdentifier(identifier, posts);
    if (!post) {
      console.warn("找不到文章:", identifier);
      resetToListView();
      return;
    }

    const blogLayout = document.getElementById("blogLayout");
    const listPanel = document.getElementById("listPanel");
    if (!blogLayout || !listPanel) return;

    const cards = Array.from(listPanel.querySelectorAll(".post-card"));
    const card = cards.find((c) => String(c.dataset.id) === String(post.id));

    handlePostSelect(post, card, blogLayout, listPanel);
  } catch (err) {
    console.error("加载目录失败，无法打开文章:", err);
  }
}

function initDynamicLayout() {
  const blogLayout = document.getElementById("blogLayout");
  const contentPanel = document.getElementById("contentPanel");
  const listPanel = document.getElementById("listPanel");
  const widgetPanel = document.getElementById("widgetPanel");
  if (!blogLayout || !listPanel) return;

  function measureAndApply() {
    const layoutRect = blogLayout.getBoundingClientRect();
    const availableHeight = layoutRect.height;

    listPanel.style.maxHeight = availableHeight + "px";

    const hasActive = blogLayout.classList.contains("has-active");
    if (hasActive && contentPanel && widgetPanel) {
      contentPanel.style.maxHeight = availableHeight + "px";
      widgetPanel.style.maxHeight = availableHeight + "px";
      const tocList = document.getElementById("tocList");
      if (tocList) {
        const tocHeader = document.querySelector(".toc-header");
        const headerHeight = tocHeader
          ? tocHeader.getBoundingClientRect().height + 12
          : 40;
        const widgetCard = document.querySelector(".widget-card");
        const cardPadding = widgetCard ? 40 : 0;
        const tocAvailable = availableHeight - headerHeight - cardPadding;
        tocList.style.maxHeight = Math.max(60, tocAvailable) + "px";
      }
    }
  }

  measureAndApply();
  const observer = new MutationObserver(() => {
    requestAnimationFrame(measureAndApply);
  });
  observer.observe(blogLayout, {
    attributes: true,
    attributeFilter: ["class"],
  });
  window.addEventListener("resize", () => {
    requestAnimationFrame(measureAndApply);
  });
  if (contentPanel) {
    const contentPanelObserver = new ResizeObserver(() => {
      requestAnimationFrame(measureAndApply);
    });
    contentPanelObserver.observe(contentPanel);
  }
}

// =========================================================
// 修改点 1：使用 JS 驱动高度平滑过渡的 initPostsApp
// =========================================================
async function initPostsApp() {
  const blogLayout = document.getElementById("blogLayout");
  const listPanel = document.getElementById("listPanel");

  const oldCards = listPanel.querySelectorAll(".post-card:not(#statsCard)");
  oldCards.forEach((c) => c.remove());

  const statsCard = document.getElementById("statsCard");
  const statsInner = document.getElementById("statsInner");
  if (statsInner) {
    statsInner.innerHTML = `
            <div class="stats-loading">
                <span class="stats-loading-text">正在加载文章...</span>
                <div class="material-progress-bar"><div class="progress-indicator"></div></div>
            </div>
        `;
    statsInner.classList.remove("blur-out", "blur-in");
  }

  try {
    const posts = await ensureCatalogLoaded();

    if (!posts || posts.length === 0) {
      statsInner.innerHTML = '<span class="stats-loading-text">暂无文章</span>';
      return;
    }

    const latestPost = posts.reduce((latest, p) => {
      if (!p.date) return latest;
      const pDate = new Date(p.date.replace(/-/g, "/"));
      if (isNaN(pDate.getTime())) return latest;
      return pDate > new Date((latest.date || "").replace(/-/g, "/"))
        ? p
        : latest;
    }, posts[0] || {});
    const daysAgoText = calculateDaysAgo(latestPost.date) || "未知时间";

    // 准备新的 HTML，加入了 id="statsCount" 和 id="searchAction"
    const newHTML = `
            <div class="stats-header">
                <div class="stats-count" id="statsCount">已发布 <b>${posts.length}</b> 篇文章</div>
                <div class="stats-time">最近发布于 ${daysAgoText}</div>
            </div>
            <div class="search-box">
                <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                <input type="text" id="searchInput" placeholder="搜索文章或标签..." autocomplete="off"/>
                <div class="search-action" id="searchAction">
                    <span class="search-shortcut">Ctrl K</span>
                </div>
            </div>
        `;

    // 核心修改：等待 JS 驱动的自适应高度动画完成
    if (statsCard && statsInner) {
      await smoothUpdateStatsCard(statsCard, statsInner, newHTML);
    }

    setupSearchLogic(posts, blogLayout, listPanel);
    renderPostList(posts, blogLayout, listPanel, "");

    const urlIdentifier = getPostIdentifierFromPath();
    const targetPost = findPostByIdentifier(urlIdentifier, posts);
    if (targetPost) {
      requestAnimationFrame(() => {
        const targetCard = listPanel.querySelector(
          `.post-card[data-id="${targetPost.id}"]`,
        );
        handlePostSelect(targetPost, targetCard, blogLayout, listPanel);
      });
    }
  } catch (error) {
    console.error("初始化文章页面失败:", error);
    statsInner.innerHTML = `
      <div class="stats-error-container">
        <p style="color: var(--text-secondary); font-size: 0.9rem; margin: 0;">加载目录失败，请检查网络</p>
        <button class="retry-btn" id="retryCatalogBtn">点击重试</button>
      </div>
    `;

    // 绑定重试点击事件
    document.getElementById("retryCatalogBtn")?.addEventListener("click", () => {
      initPostsApp();
    });
  }


}

// =========================================================
// 修改点 2：严格遵守目录挂载时序的切换逻辑
// =========================================================
// =========================================================
// 修改点 3：让文章正文加载也使用高斯模糊卡片过渡
// =========================================================
async function handlePostSelect(post, cardElement, layoutContainer, listPanel) { 
    if (currentActivePostId !== null && String(currentActivePostId) === String(post.id)) { 
        return; 
    } 

    const isSwitching = currentActivePostId !== null && String(currentActivePostId) !== String(post.id); 
    
    // 【修改点】：记录当前是否处于未展开的状态
    const wasActive = layoutContainer.classList.contains('has-active');

    currentActivePostId = post.id; 
    
    // 立即切断旧文章标题与滚动监听的关联 
    tocHeadings = []; 
    
    if (listPanel) { 
        const allCards = listPanel.querySelectorAll('.post-card'); 
        allCards.forEach((c) => c.classList.remove('active')); 
    } 
    if (cardElement) { 
        cardElement.classList.add('active'); 
    } 
    
    // 【修改点】：如果是首次进入详情，触发 JS 高度缩减动画
    if (!wasActive) {
        layoutContainer.classList.add('has-active'); 
        // 传入 true 表示触发“收缩并隐藏概览”动画，时长设为 500 毫秒（匹配 CSS 宽度缩收时间）
        animateCardsHeightJs(listPanel, true, 500); 
    }

    const contentPanel = document.getElementById('contentPanel');
    let contentWrapper = document.getElementById('contentWrapper');
    if (!contentWrapper) {
        contentWrapper = document.createElement('div');
        contentWrapper.id = 'contentWrapper';
        contentWrapper.className = 'content-wrapper';
        contentPanel.appendChild(contentWrapper);
    }
    
    const tocList = document.getElementById('tocList');
    const floatTocList = document.getElementById('floatTocList');

    // 处理旧文章与旧目录的退场
    if (isSwitching) {
        contentWrapper.classList.add('content-out-up');
        if (tocList) tocList.classList.add('toc-out-up');
        if (floatTocList) floatTocList.classList.add('toc-out-up');
        
        await new Promise((resolve) => setTimeout(resolve, 350));
        
        contentWrapper.classList.remove('content-out-up');
        if (tocList) { tocList.classList.remove('toc-out-up'); tocList.innerHTML = ''; }
        if (floatTocList) { floatTocList.classList.remove('toc-out-up'); floatTocList.innerHTML = ''; }
    } else {
        if (tocList) { tocList.classList.remove('toc-in-bottom'); tocList.innerHTML = ''; }
        if (floatTocList) { floatTocList.classList.remove('toc-in-bottom'); floatTocList.innerHTML = ''; }
    }
    
    // 【核心视觉升级】：生成居中的加载卡片与包裹器
    contentWrapper.innerHTML = `
        <div id="articleTransitionWrap" style="transition: filter 0.4s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.4s cubic-bezier(0.4, 0, 0.2, 1); min-height: 60vh; display: flex; align-items: center; justify-content: center;">
   
                <div class="stats-loading">
                    <span class="stats-loading-text" style="margin-bottom: 20px; font-size: 0.95rem; color: var(--text-primary);">正在加载：${post.title}</span>
                    <div class="material-progress-bar"><div class="progress-indicator"></div></div>
                </div>
          
        </div>
    `;

    const mobileFloatMenu = document.getElementById('mobileFloatMenu');
    if (mobileFloatMenu && typeof mobileFloatMenu.showFully === 'function') {
        mobileFloatMenu.showFully();
    } else if (mobileFloatMenu) {
        mobileFloatMenu.classList.add('is-visible');
    }

    // 让加载卡片滑入屏幕
    contentWrapper.classList.add('content-in-bottom');
    const finishHandler = () => {
        contentWrapper.classList.remove('content-in-bottom');
        contentWrapper.removeEventListener('animationend', finishHandler);
    };
    contentWrapper.addEventListener('animationend', finishHandler);

    try {
        const rawMarkdown = await postApiService.fetchPostContent(post.id);
        const parsedHtml = renderMarkdown(rawMarkdown);
        
        const transitionWrap = document.getElementById('articleTransitionWrap');
        
        if (transitionWrap) {
            // 【动画阶段 1】：数据准备好后，卡片高斯模糊淡出
            transitionWrap.classList.add('blur-out');
            await new Promise(resolve => setTimeout(resolve, 300));
            
            // 恢复普通块级布局（取消 Flex 居中），插入真正的 Markdown 正文
            transitionWrap.style.display = 'block';
            transitionWrap.style.minHeight = '';
            transitionWrap.innerHTML = `
                <article class="markdown-body">
                    ${parsedHtml}
                </article>
            `;
            
// =================【核心新增点】=================
            // DOM 节点挂载完成后，立即对容器内的 Mermaid 图表进行扫描渲染
            if (typeof renderMermaidDiagrams === 'function') {
                renderMermaidDiagrams(transitionWrap);
            } else if (window.mermaid) {
                window.mermaid.run({
                    nodes: transitionWrap.querySelectorAll('.mermaid:not([data-processed="true"])')
                });
            }
            // ===============================================


            // 视口归零并生成目录
            contentPanel.scrollTop = 0;
            window.scrollTo({top: 0}); 
            generateTOC(contentWrapper);
            updateMiniRing();
            
            // 【动画阶段 2】：正文高斯模糊淡入
            transitionWrap.classList.remove('blur-out');
            transitionWrap.classList.add('blur-in');
            
            // 同步触发侧边栏/悬浮目录的上浮入场动画
            if (tocList) {
                tocList.classList.remove('toc-out-up');
                tocList.classList.add('toc-in-bottom');
            }
            if (floatTocList) {
                floatTocList.classList.remove('toc-out-up');
                floatTocList.classList.add('toc-in-bottom');
            }

            const finishTocHandler = () => {
                if (tocList) tocList.classList.remove('toc-in-bottom');
                if (floatTocList) floatTocList.classList.remove('toc-in-bottom');
                if (tocList) tocList.removeEventListener('animationend', finishTocHandler);
            };
            if (tocList) tocList.addEventListener('animationend', finishTocHandler);

            // 清理过渡 class
            setTimeout(() => {
                transitionWrap.classList.remove('blur-in');
            }, 400);
            
            requestAnimationFrame(() => {
                initDynamicLayout();
            });
        }
    } catch (err) {
        console.error('无法加载 Markdown 正文:', err);
        contentWrapper.classList.remove('content-out-up', 'content-in-bottom');
        contentWrapper.style.minHeight = '';
        
        currentActivePostId = null; 
        contentWrapper.innerHTML = `
            <div class="empty-state-tip">
                <p>文章内容加载失败，请检查网络后重试。</p>
                <button class="retry-btn" id="retryPostBtn">重新加载</button>
            </div>
        `;
        document.getElementById('retryPostBtn')?.addEventListener('click', () => {
            handlePostSelect(post, cardElement, layoutContainer, listPanel);
        });
    }
}


// =========================================================
// 新增的辅助函数（放在 handlePostSelect 之后即可）
// =========================================================

// 1. 渲染文章列表及高亮 (处理交错动画与标签)
function renderPostList(
  postsToRender,
  blogLayout,
  listPanel,
  highlightText = "",
) {
  // 移除原有列表项（保留 statsCard）
  const existingCards = listPanel.querySelectorAll(
    ".post-card:not(#statsCard)",
  );
  existingCards.forEach((c) => c.remove());

  if (postsToRender.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.className = "card post-card";
    emptyMsg.style.textAlign = "center";
    emptyMsg.style.padding = "30px 20px";
    emptyMsg.style.color = "var(--text-secondary)";
    emptyMsg.innerHTML = "未搜索到相关文章";
    listPanel.appendChild(emptyMsg);
    return;
  }

  postsToRender.forEach((post, index) => {
    const card = document.createElement("div");
    // 添加入场动画类
    card.className = "card post-card list-item-enter";
    // 限制最大延迟，防止文章过多时后面的等待太久
    card.style.animationDelay = `${Math.min(index * 0.05, 1.2)}s`;
    card.dataset.id = post.id;

    if (
      currentActivePostId !== null &&
      String(currentActivePostId) === String(post.id)
    ) {
      card.classList.add("active");
    }

    // 解析并渲染标签
    let tagsHtml = "";
    if (post.tags && Array.isArray(post.tags) && post.tags.length > 0) {
      tagsHtml =
        '<div class="post-tags">' +
        post.tags
          .map(
            (t) =>
              `<span class="tag-item">${highlightTextStr(t, highlightText)}</span>`,
          )
          .join("") +
        "</div>";
    }

    card.innerHTML = `
            <h3 class="post-title">${highlightTextStr(post.title, highlightText)}</h3>
            <div class="post-meta">
                <span>${post.date}</span>
            </div>
            ${tagsHtml}
            ${post.snippet ? `<div class="post-snippet">${highlightTextStr(post.snippet, highlightText)}</div>` : ""}
        `;

    card.addEventListener("click", () => {
      const urlParam = post.slug || post.name || post.id;
      updatePostUrl(urlParam);
      handlePostSelect(post, card, blogLayout, listPanel);
    });

    listPanel.appendChild(card);
  });
}

// 2. 搜索文本高亮工具
function highlightTextStr(text, keyword) {
  if (!keyword || !text) return text;
  // 防注入和正则转义
  const safeKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${safeKeyword})`, "gi");
  return text.replace(regex, '<mark class="search-highlight">$1</mark>');
}

// 3. 计算最近发布天数 (健壮日期解析)
function calculateDaysAgo(dateString) {
  if (!dateString) return null;
  const target = new Date(dateString.replace(/-/g, "/"));
  if (isNaN(target.getTime())) return null;
  const now = new Date();
  // 抹平时间差异，只比较天数
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  const diffTime = now - target;
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return "今天";
  if (diffDays === 1) return "1 天前";
  return `${diffDays} 天前`;
}

// ========================================================= 
// 修改点 2：动态文本替换、清空按钮逻辑与支持拼音的降级模糊搜索 
// ========================================================= 
function setupSearchLogic(allPostsData, blogLayout, listPanel) { 
  const searchInput = document.getElementById("searchInput"); 
  const searchAction = document.getElementById("searchAction"); 
  const statsCount = document.getElementById("statsCount"); 
  if (!searchInput || !searchAction || !statsCount) return; 

  // 预定义原始文本与组件 
  const originalCountHTML = `已发布 <b>${allPostsData.length}</b> 篇文章`; 
  const shortcutHTML = `<span class="search-shortcut">Ctrl K</span>`; 
  const clearSvgHTML = `<svg class="clear-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`; 

  // ==================== 初始化与降级检测 ====================
  let fuse = null;
  // 检测外部依赖是否加载成功
  const isAdvancedSearchReady = typeof window.Fuse === 'function';
  let searchData = allPostsData;

  if (isAdvancedSearchReady) {
    // 如果 pinyin-pro 也加载成功，为数据预先注入拼音字段
    if (typeof window.pinyinPro !== 'undefined') {
      const { pinyin } = window.pinyinPro;
      
      searchData = allPostsData.map(post => {
        const augmentedPost = { ...post };
        
        if (post.title) {
          // 注入全拼 (无声调并去除空格，例如: "测试" -> "ceshi")
          augmentedPost._py_title = pinyin(post.title, { toneType: 'none' }).replace(/\s+/g, '');
          // 注入首字母 (例如: "测试" -> "cs")
          augmentedPost._py_title_first = pinyin(post.title, { pattern: 'first', toneType: 'none' }).replace(/\s+/g, '');
        }
        
        if (post.tags && Array.isArray(post.tags)) {
          augmentedPost._py_tags = post.tags.map(t => pinyin(t, { toneType: 'none' }).replace(/\s+/g, ''));
        }
        
        return augmentedPost;
      });
    }

    // 配置 Fuse.js (加入拼音权重)
    const fuseOptions = {
      isCaseSensitive: false,
      includeScore: false,
      threshold: 0.4,
      ignoreLocation: true,
      keys: [
        { name: "title", weight: 0.7 },
        { name: "_py_title", weight: 0.6 },       // 全拼权重稍低于原标题
        { name: "_py_title_first", weight: 0.5 }, // 首字母缩写权重
        { name: "tags", weight: 0.2 },
        { name: "_py_tags", weight: 0.15 },       // 标签拼音权重
        { name: "snippet", weight: 0.1 }
      ]
    };
    
    fuse = new window.Fuse(searchData, fuseOptions);
  }
  // ==========================================================

  const performSearch = (keyword) => { 
    if (!keyword) { 
      // 搜索框为空：恢复 Ctrl K 提示和原始文章数量 
      searchAction.innerHTML = shortcutHTML; 
      statsCount.innerHTML = originalCountHTML; 
      renderPostList(allPostsData, blogLayout, listPanel, ""); 
      return; 
    } 

    // 搜索框有内容：变为叉号并更新数量统计 
    searchAction.innerHTML = clearSvgHTML; 

    let filtered = [];

    if (isAdvancedSearchReady && fuse) {
      // 外部库加载成功：执行 Fuse.js 模糊及拼音搜索
      const fuseResults = fuse.search(keyword); 
      filtered = fuseResults.map(result => result.item);
    } else {
      // 外部库未加载：降级为原生字符串过滤搜索
      const lowerKeyword = keyword.toLowerCase(); 
      filtered = allPostsData.filter((p) => { 
        const matchTitle = p.title && p.title.toLowerCase().includes(lowerKeyword); 
        const matchSnippet = p.snippet && p.snippet.toLowerCase().includes(lowerKeyword); 
        const matchTags = p.tags && Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase().includes(lowerKeyword)); 
        return matchTitle || matchSnippet || matchTags; 
      }); 
    }

    // 更新顶部的统计文案 
    statsCount.innerHTML = `共找到 <b style="color:var(--text-muted)">${filtered.length}</b> 篇文章`; 
    renderPostList(filtered, blogLayout, listPanel, keyword); 
  }; 

  let debounceTimer; 
  searchInput.addEventListener("input", (e) => { 
    clearTimeout(debounceTimer); 
    debounceTimer = setTimeout(() => { 
      performSearch(e.target.value.trim()); 
    }, 200); 
  }); 

  // 监听叉号点击事件 (利用事件委托) 
  searchAction.addEventListener("click", (e) => { 
    if (searchAction.querySelector(".clear-icon")) { 
      searchInput.value = ""; 
      performSearch(""); 
      searchInput.focus(); 
    } 
  }); 

  // 全局快捷键 
  document.addEventListener("keydown", (e) => { 
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { 
      e.preventDefault(); 
      searchInput.focus(); 
    } 
  }); 
} 

// =========================================================
// 新增：核心 JS 驱动的 DOM 高度平滑形变函数
// (放在 js 文件最底部的辅助函数区域)
// =========================================================
async function smoothUpdateStatsCard(cardElement, innerElement, newHTML) {
  // 1. 获取变形前的高度并锁定
  const startHeight = cardElement.offsetHeight;
  cardElement.style.height = startHeight + "px";
  cardElement.style.overflow = "hidden"; // 防止内容在变形期间溢出

  // 2. 触发内容的高斯模糊淡出
  innerElement.classList.add("blur-out");

  // 3. 等待淡出动画走一小半
  await new Promise((resolve) => setTimeout(resolve, 300));

  // 4. 悄悄替换内部 HTML
  innerElement.innerHTML = newHTML;

  // 5. 瞬间测量新内容需要多高（取消固定高度 -> 测量 -> 恢复旧高度）
  cardElement.style.height = "auto";
  const targetHeight = cardElement.offsetHeight;
  cardElement.style.height = startHeight + "px";

  // 强制浏览器触发回流 (Reflow)，让浏览器记住当前的起始高度
  cardElement.offsetHeight;

  // 6. 开启 CSS 过渡，并将高度设定为刚才测量出的目标高度
  cardElement.style.transition = "height 0.4s cubic-bezier(0.4, 0, 0.2, 1)";
  cardElement.style.height = targetHeight + "px";

  // 7. 解除模糊，新内容淡入
  innerElement.classList.remove("blur-out");
  innerElement.classList.add("blur-in");

  // 8. 动画完成后打扫战场，清除行内样式
  await new Promise((resolve) => setTimeout(resolve, 400));
  cardElement.style.transition = "";
  cardElement.style.height = "";
  cardElement.style.overflow = "";
  innerElement.classList.remove("blur-in");
}

function getScrollContainer() {
  const contentPanel = document.getElementById("contentPanel");
  if (!contentPanel) return window;

  const style = window.getComputedStyle(contentPanel);
  if (
    contentPanel.scrollHeight - contentPanel.clientHeight > 10 &&
    style.overflowY !== "visible" &&
    style.overflowY !== "hidden"
  ) {
    return contentPanel;
  }

  let parent = contentPanel.parentElement;
  while (
    parent &&
    parent !== document.body &&
    parent !== document.documentElement
  ) {
    const pStyle = window.getComputedStyle(parent);
    if (
      (pStyle.overflowY === "auto" || pStyle.overflowY === "scroll") &&
      parent.scrollHeight - parent.clientHeight > 10
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }

  return window;
}

function getScrollData() {
  const container = getScrollContainer();
  let scrollTop, scrollHeight, clientHeight;

  if (container === window) {
    scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    scrollHeight =
      document.documentElement.scrollHeight || document.body.scrollHeight;
    clientHeight = window.innerHeight;
  } else {
    scrollTop = container.scrollTop;
    scrollHeight = container.scrollHeight;
    clientHeight = container.clientHeight;
  }

  const maxScroll = Math.max(1, scrollHeight - clientHeight);
  const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 15;

  return {
    container,
    scrollTop,
    scrollHeight,
    clientHeight,
    maxScroll,
    isAtBottom,
  };
}

function scrollToHeading(heading) {
  const container = getScrollContainer();
  if (container === window) {
    const rect = heading.getBoundingClientRect();
    const targetY =
      (window.scrollY || document.documentElement.scrollTop) + rect.top - 80;
    window.scrollTo({ top: targetY, behavior: "smooth" });
  } else {
    const containerRect = container.getBoundingClientRect();
    const headingRect = heading.getBoundingClientRect();
    const targetY =
      container.scrollTop + (headingRect.top - containerRect.top) - 20;
    container.scrollTo({ top: targetY, behavior: "smooth" });
  }
}

function handleTocClick(heading) {
  isClickingTOC = true;
  scrollToHeading(heading);
  setActiveTOCItem(heading.id);

  if (tocClickTimeout) clearTimeout(tocClickTimeout);
  tocClickTimeout = setTimeout(() => {
    isClickingTOC = false;
    updateActiveTOC();
  }, 1200);
}

function generateTOC(container) {
  const tocList = document.getElementById("tocList");
  const floatTocList = document.getElementById("floatTocList");
  if (!tocList) return;

  const headings = container.querySelectorAll("h1, h2, h3");
  tocHeadings = Array.from(headings);

  if (headings.length === 0) {
    tocList.innerHTML = '<div class="toc-empty">本文暂无目录</div>';
    if (floatTocList)
      floatTocList.innerHTML = '<div class="toc-empty">本文暂无目录</div>';
    return;
  }

  tocList.innerHTML = '<div class="toc-active-indicator"></div>';
  if (floatTocList)
    floatTocList.innerHTML = '<div class="toc-active-indicator"></div>';

    headings.forEach((heading, index) => { 
    if (!heading.id) heading.id = `heading-${index}`; 

    // 新增：克隆节点并移除内部的锚点元素，获取纯净文本
    const tempNode = heading.cloneNode(true);
    const anchor = tempNode.querySelector('.header-anchor');
    if (anchor) anchor.remove();
    const cleanText = tempNode.textContent.trim();

    const item = document.createElement("div"); 
    item.className = `toc-item toc-${heading.tagName.toLowerCase()}`; 
    
    // 使用剔除锚点后的纯净文本
    item.textContent = cleanText; 
    item.title = cleanText; 
    item.dataset.targetId = heading.id; 

    item.addEventListener("click", () => handleTocClick(heading)); 
    tocList.appendChild(item); 

    if (floatTocList) { 
      const floatItem = item.cloneNode(true); 
      floatItem.addEventListener("click", () => handleTocClick(heading)); 
      floatTocList.appendChild(floatItem); 
    } 
  }); 


  requestAnimationFrame(updateActiveTOC);
}

function setActiveTOCItem(targetId) {
  ["tocList", "floatTocList"].forEach((listId) => {
    const list = document.getElementById(listId);
    if (!list) return;

    const allItems = list.querySelectorAll(".toc-item");
    const activeItem = list.querySelector(`[data-target-id="${targetId}"]`);
    const indicator = list.querySelector(".toc-active-indicator");

    allItems.forEach((item) => item.classList.remove("active-toc"));

    if (activeItem) {
      activeItem.classList.add("active-toc");
      syncTocScroll(list, activeItem);

      if (indicator) {
        const topPos = activeItem.offsetTop;
        const centerOffset = topPos + activeItem.offsetHeight / 2 - 7;
        indicator.style.transform = `translateY(${centerOffset}px)`;
        indicator.style.opacity = "1";
      }
    } else if (indicator) {
      indicator.style.opacity = "0";
    }
  });
}

function updateActiveTOC() {
  if (isClickingTOC) return;
  if (tocHeadings.length === 0) return;

  const { isAtBottom } = getScrollData();
  let currentActive = null;

  const threshold = 160;
  for (let i = 0; i < tocHeadings.length; i++) {
    const heading = tocHeadings[i];
    const rect = heading.getBoundingClientRect();
    if (rect.top <= threshold) {
      currentActive = heading.id;
    } else {
      break;
    }
  }

  if (isAtBottom) {
    currentActive = tocHeadings[tocHeadings.length - 1].id;
  } else if (!currentActive && tocHeadings.length > 0) {
    currentActive = tocHeadings[0].id;
  }

  if (currentActive) {
    setActiveTOCItem(currentActive);
  }
}

function initWidgetListeners() {
  const contentPanel = document.getElementById("contentPanel");
  const backToListBtn = document.getElementById("backToListBtn");

  ["wheel", "touchmove"].forEach((eventType) => {
    window.addEventListener(
      eventType,
      (e) => {
        const isInsideTOC =
          e.target.closest("#tocList") || e.target.closest("#floatTocList");
        if (!isInsideTOC) {
          isClickingTOC = false;
        }
      },
      { passive: true },
    );
  });

  window.addEventListener(
    "keydown",
    () => {
      isClickingTOC = false;
    },
    { passive: true },
  );

  const fills = document.querySelectorAll(".mini-ring-fill, #miniRingFill");
  fills.forEach((fill) => {
    fill.style.strokeDasharray = `${MINI_CIRCUMFERENCE} ${MINI_CIRCUMFERENCE}`;
    fill.style.strokeDashoffset = MINI_CIRCUMFERENCE;
  });

  const handleScrollAndResize = () => {
    updateMiniRing();
    updateActiveTOC();
  };

  if (contentPanel)
    contentPanel.addEventListener("scroll", handleScrollAndResize, {
      passive: true,
    });
  window.addEventListener("scroll", handleScrollAndResize, { passive: true });
  document.addEventListener("scroll", handleScrollAndResize, { passive: true });
  window.addEventListener("resize", () =>
    requestAnimationFrame(handleScrollAndResize),
  );

  const backToTopBtns = document.querySelectorAll(
    ".mini-ring-wrap, #backToTopBtn, #mobileBackToTopBtn",
  );
  backToTopBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const floatMenu = document.getElementById("mobileFloatMenu");
      const isMobileRing =
        btn.id === "mobileBackToTopBtn" ||
        btn.classList.contains("float-ring-shared");

      if (
        isMobileRing &&
        floatMenu &&
        !floatMenu.classList.contains("is-expanded")
      ) {
        return;
      }

      e.stopPropagation();
      const container = getScrollContainer();
      if (container === window) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        container.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  });

  if (backToListBtn) {
    backToListBtn.addEventListener("click", async () => {
      const blogLayout = document.getElementById("blogLayout");
      const contentWrapper = document.getElementById("contentWrapper");
      const floatMenu = document.getElementById("mobileFloatMenu");

      if (contentWrapper) contentWrapper.classList.add("content-out-down");

      if (floatMenu && typeof floatMenu.hideFully === "function") {
        floatMenu.hideFully();
      } else if (floatMenu) {
        floatMenu.classList.remove("is-visible");
      }

      await new Promise((resolve) => setTimeout(resolve, 350));

      blogLayout.classList.remove("has-active");
      const allCards = document.querySelectorAll(".post-card");
      allCards.forEach((c) => c.classList.remove("active"));

      currentActivePostId = null;
      updatePostUrl(null);

      if (contentWrapper) {
        contentWrapper.classList.remove("content-out-down");
        contentWrapper.innerHTML = "";
      }
    });
  }
}

function syncTocScroll(list, activeItem) {
  if (!list || !activeItem) return;

  const itemTop = activeItem.offsetTop;
  const itemHeight = activeItem.offsetHeight;
  const listHeight = list.clientHeight;
  const scrollTop = list.scrollTop;

  if (itemTop < scrollTop) {
    list.scrollTo({ top: itemTop - 20, behavior: "smooth" });
  } else if (itemTop + itemHeight > scrollTop + listHeight) {
    list.scrollTo({
      top: itemTop - listHeight + itemHeight + 20,
      behavior: "smooth",
    });
  }
}

function updateMiniRing() {
  const fills = document.querySelectorAll(".mini-ring-fill, #miniRingFill");
  if (!fills.length) return;

  const { scrollTop, maxScroll } = getScrollData();
  const progress =
    maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 1;
  const offset = MINI_CIRCUMFERENCE - progress * MINI_CIRCUMFERENCE;

  fills.forEach((fill) => {
    fill.style.strokeDashoffset = offset;
  });
}

/*============================================================ */
/*菜单 */
/*============================================================ */

function initMobileFloatMenu() {
  const ANIM_SPEED = 14.974; // 保持原有展开/收起速率不变
  const DRAG_SPEED = 35; // 拖拽与缩放的跟随速率（数值越大，防抖缓动越弱，跟手度越高）
  const floatMenu = document.getElementById("mobileFloatMenu");
  if (!floatMenu) return;

  let isExpanded = false;
  let isDragging = false;
  let isResizing = false;
  let isAnimating = false;

  const COLLAPSED_SIZE = 48;
  let savedMenuW = 280;
  let savedMenuH = 400;
  const aspect = savedMenuH / savedMenuW;

  let currentX = window.innerWidth - 68;
  let currentY = window.innerHeight - 140;
  let drawW = COLLAPSED_SIZE;
  let drawH = COLLAPSED_SIZE;

  let drawRotX = 0;
  let drawRotY = 0;

  let targetX = currentX;
  let targetY = currentY;
  let targetW = drawW;
  let targetH = drawH;
  let targetRotX = 0;
  let targetRotY = 0;

  let rAF_ID = null;
  let lastTime = 0;

  const updateTransform = (x, y, rx = 0, ry = 0) => {
    const progress = Math.min(1, Math.max(0, (drawW - COLLAPSED_SIZE) / 40));
    const safeScale = progress * progress * (3 - 2 * progress);

    const finalRx = rx * safeScale;
    const finalRy = ry * safeScale;

    floatMenu.style.transform = `perspective(800px) translate3d(${x}px, ${y}px, 0) rotateX(${finalRx}deg) rotateY(${finalRy}deg)`;
  };

  floatMenu.style.width = drawW + "px";
  floatMenu.style.height = drawH + "px";
  updateTransform(currentX, currentY);

  const physicsLoop = (timestamp) => {
    if (!timestamp) timestamp = performance.now();
    if (!lastTime) lastTime = timestamp;

    const dt = Math.min((timestamp - lastTime) / 1000, 0.1);
    lastTime = timestamp;

    if (isDragging || isResizing || isAnimating) {
      // 根据状态选取不同速率：拖拽/缩放使用 DRAG_SPEED，展开/收起使用 ANIM_SPEED
      const currentSpeed = isDragging || isResizing ? DRAG_SPEED : ANIM_SPEED;
      const lerpFactor = 1 - Math.exp(-currentSpeed * dt);

      currentX += (targetX - currentX) * lerpFactor;
      currentY += (targetY - currentY) * lerpFactor;
      drawW += (targetW - drawW) * lerpFactor;
      drawH += (targetH - drawH) * lerpFactor;
      drawRotX += (targetRotX - drawRotX) * lerpFactor;
      drawRotY += (targetRotY - drawRotY) * lerpFactor;

      // --- 新增：渲染宽度小于 230px 时隐藏小横条（数值可按需微调） ---
            floatMenu.classList.toggle('is-condensed', drawW < 200);

      floatMenu.style.width = drawW + "px";
      floatMenu.style.height = drawH + "px";
      updateTransform(currentX, currentY, drawRotX, drawRotY);

      if (isAnimating && !isDragging && !isResizing) {
        const dist =
          Math.abs(targetX - currentX) +
          Math.abs(targetY - currentY) +
          Math.abs(targetW - drawW) +
          Math.abs(targetH - drawH) +
          Math.abs(targetRotX - drawRotX) * 5 +
          Math.abs(targetRotY - drawRotY) * 5;

        if (dist < 0.5) {
          currentX = targetX;
          currentY = targetY;
          drawW = targetW;
          drawH = targetH;
          drawRotX = 0;
          drawRotY = 0;

          floatMenu.style.width = drawW + "px";
          floatMenu.style.height = drawH + "px";
          updateTransform(currentX, currentY, 0, 0);

          isAnimating = false;
          floatMenu.classList.remove("is-interacting");
          floatMenu.classList.remove("is-animating-size");
          lastTime = 0;
          return;
        }
      }
      rAF_ID = requestAnimationFrame(physicsLoop);
    } else {
      lastTime = 0;
    }
  };

  const startPhysicsLoop = () => {
    cancelAnimationFrame(rAF_ID);
    lastTime = 0;
    rAF_ID = requestAnimationFrame(physicsLoop);
  };

  const applySpringResistance = (val, min, max) => {
    if (val < min) return min - Math.pow(min - val, 0.5) * 1.8;
    if (val > max) return max + Math.pow(val - max, 0.5) * 1.8;
    return val;
  };

  const getBoundedPos = (x, y, w, h) => {
    const minX = 12,
      maxX = window.innerWidth - w - 12;
    const minY = 60,
      maxY = window.innerHeight - h - 12;
    let resX = x,
      resY = y;
    if (resX < minX) resX = minX;
    if (resX > maxX) resX = maxX;
    if (resY < minY) resY = minY;
    if (resY > maxY) resY = maxY;
    return { x: resX, y: resY };
  };

  const getSnappedEdge = (x, y) => {
    const maxX = window.innerWidth - COLLAPSED_SIZE - 12;
    let resX = x;
    if (x + COLLAPSED_SIZE / 2 < window.innerWidth / 2) resX = 12;
    else resX = maxX;
    const minY = 60,
      maxY = window.innerHeight - COLLAPSED_SIZE - 12;
    let resY = y;
    if (resY < minY) resY = minY;
    if (resY > maxY) resY = maxY;
    return { x: resX, y: resY };
  };

  const toggleMenu = (expand) => {
    if (isDragging || isResizing) return;
    isExpanded = expand;
    isAnimating = true;

    floatMenu.classList.add("is-interacting");
    floatMenu.classList.add("is-animating-size");

    const cx = currentX + drawW / 2;
    const cy = currentY + drawH / 2;

    const isRight = cx > window.innerWidth / 2;
    const isBottom = cy > window.innerHeight * 0.7; 

    const originXStr = isRight ? "right" : "left";
    const originYStr = isBottom ? "bottom" : "top";
    floatMenu.style.transformOrigin = `${originXStr} ${originYStr}`;

    const nx = cx / window.innerWidth;
    const ny = cy / window.innerHeight;
    const dx = Math.abs(nx - 0.5) * 2;
    const dy = Math.abs(ny - 0.5) * 2;
    const intensity = 5 + 10 * ((dx + dy) / 2);

    const maxRotX = isBottom ? -intensity : intensity;
    const maxRotY = isRight ? -intensity : intensity;

    if (expand) {
      floatMenu.classList.add("is-expanded");
      targetW = savedMenuW;
      targetH = savedMenuH;

      if (isRight) targetX = currentX - (targetW - drawW);
      else targetX = currentX;

      if (isBottom) targetY = currentY - (targetH - drawH);
      else targetY = currentY;

      const bounded = getBoundedPos(targetX, targetY, targetW, targetH);
      targetX = bounded.x;
      targetY = bounded.y;

      drawRotX = maxRotX;
      drawRotY = maxRotY;
      targetRotX = 0;
      targetRotY = 0;

      setTimeout(() => {
        const tocList = document.getElementById("floatTocList");
        if (!tocList) return;

        const activeToc = tocList.querySelector(".active-toc");
        if (activeToc) {
          const containerRect = tocList.getBoundingClientRect();
          const itemRect = activeToc.getBoundingClientRect();

          const buffer = 8;
          const isVisible =
            itemRect.top >= containerRect.top + buffer &&
            itemRect.bottom <= containerRect.bottom - buffer;

          if (isVisible) return;

          const targetScrollTop =
            activeToc.offsetTop -
            tocList.clientHeight / 2 +
            activeToc.offsetHeight / 2;
          const maxScroll = tocList.scrollHeight - tocList.clientHeight;
          const safeScrollTop = Math.max(
            0,
            Math.min(targetScrollTop, maxScroll),
          );

          tocList.scrollTo({
            top: safeScrollTop,
            behavior: "smooth",
          });
        }
      }, 400);
    } else {
      floatMenu.classList.remove("is-expanded");
      targetW = COLLAPSED_SIZE;
      targetH = COLLAPSED_SIZE;

      if (isRight) targetX = currentX + (drawW - targetW);
      else targetX = currentX;

      if (isBottom) targetY = currentY + (drawH - targetH);
      else targetY = currentY;

      const snapped = getSnappedEdge(targetX, targetY);
      targetX = snapped.x;
      targetY = snapped.y;

      drawRotX = maxRotX;
      drawRotY = maxRotY;
      targetRotX = 0;
      targetRotY = 0;
    }

    startPhysicsLoop();
  };

  let startTouchX, startTouchY, initialX, initialY, initialW, resizeDir;
  let hasMoved = false;
  const getClientXY = (e) => (e.touches ? e.touches[0] : e);

  const startDrag = (e) => {
    if (isExpanded && !e.target.closest("#floatDragHandle")) return;
    if (
      e.target.closest(".resize-handle") ||
      e.target.closest("#floatCloseBtn")
    )
      return;

    const client = getClientXY(e);
    startTouchX = client.clientX;
    startTouchY = client.clientY;
    initialX = currentX;
    initialY = currentY;

    isDragging = true;
    hasMoved = false;
    isAnimating = true;
    targetRotX = 0;
    targetRotY = 0;

    floatMenu.classList.add("is-interacting");
    floatMenu.classList.remove("is-animating-size");

    startPhysicsLoop();
  };

  const startResize = (e, dir) => {
    e.preventDefault();
    e.stopPropagation();
    const client = getClientXY(e);
    startTouchX = client.clientX;
    initialW = drawW;
    initialX = currentX;
    resizeDir = dir;

    isResizing = true;
    isAnimating = true;
    targetRotX = 0;
    targetRotY = 0;

    document
      .getElementById("resize" + dir.toUpperCase())
      .classList.add("active");
    floatMenu.classList.add("is-interacting");
    floatMenu.classList.remove("is-animating-size");

    startPhysicsLoop();
  };

  const onMove = (e) => {
    if (!isDragging && !isResizing) return;
    if (e.cancelable) e.preventDefault();

    const client = getClientXY(e);
    const deltaX = client.clientX - startTouchX;
    const deltaY = client.clientY - startTouchY;

    if (isDragging) {
      if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) hasMoved = true;
      const minX = 12,
        maxX = window.innerWidth - targetW - 12;
      const minY = 60,
        maxY = window.innerHeight - targetH - 12;

      targetX = applySpringResistance(initialX + deltaX, minX, maxX);
      targetY = applySpringResistance(initialY + deltaY, minY, maxY);
    }

    if (isResizing) {
      let nextW = initialW;
      let nextX = initialX;

      if (resizeDir === "br") {
        nextW = initialW + deltaX;
      } else if (resizeDir === "bl") {
        nextW = initialW - deltaX;
        nextX = initialX + deltaX;
      }

      const minWLimit = 220;
      const maxWLimit = window.innerWidth - 30;

      if (nextW < minWLimit) {
        const over = minWLimit - nextW;
const resistance = Math.pow(over, 0.65) * 1.1; 
                nextW = minWLimit - resistance;
                if (resizeDir === 'bl') nextX = initialX + (initialW - nextW);
            } else if (nextW > maxWLimit) {
        const over = nextW - maxWLimit;
        const resistance = Math.pow(over, 0.45) * 1.5;
        nextW = maxWLimit + resistance;
        if (resizeDir === "bl") nextX = initialX + (initialW - nextW);
      }

      targetW = nextW;
      targetH = targetW * aspect;
      targetX = nextX;
    }
  };

  const onEnd = () => {
    if (!isDragging && !isResizing) return;

    const wasResizing = isResizing;
    const wasDragging = isDragging;

    isDragging = false;
    isResizing = false;

        if (wasResizing) {
            const minWLimit = 210;
            const collapseThreshold = 200; // 【收起临界点】可微调：比如170
            const maxWLimit = window.innerWidth - 30;

            // 1. 如果拉动挤压得非常深（小于 170px），松手直接触发收起动画
            if (targetW < collapseThreshold) {
                toggleMenu(false);
                return;
            }

            // 2. 如果只是轻微挤压（在 170px 到 220px 之间）， targetW 会被设回 220，
            // 物理循环 physicsLoop 会自动把当前渲染宽度弹回到 220px，实现明显的“压缩回弹”
            if (targetW < minWLimit) {
                targetW = minWLimit;
            } else if (targetW > maxWLimit) {
                targetW = maxWLimit;
            }
            targetH = targetW * aspect;

            if (resizeDir === 'bl') {
                targetX = initialX + (initialW - targetW);
            }

            savedMenuW = targetW;
            savedMenuH = targetH;
        }



    if (isExpanded) {
      const bounded = getBoundedPos(targetX, targetY, targetW, targetH);
      targetX = bounded.x;
      targetY = bounded.y;
    } else if (wasDragging) {
      const snapped = getSnappedEdge(targetX, targetY);
      targetX = snapped.x;
      targetY = snapped.y;
    }

    isAnimating = true;

    const bl = document.getElementById("resizeBL");
    const br = document.getElementById("resizeBR");
    if (bl) bl.classList.remove("active");
    if (br) br.classList.remove("active");

    startPhysicsLoop();

    if (hasMoved)
      setTimeout(() => {
        hasMoved = false;
      }, 50);
  };

  document
    .getElementById("floatCloseBtn")
    ?.addEventListener("click", () => toggleMenu(false));
  document
    .getElementById("floatBackToListBtn")
    ?.addEventListener("click", () => {
      const originalBackBtn = document.getElementById("backToListBtn");
      if (originalBackBtn) originalBackBtn.click();
    });

  document
    .getElementById("resizeBL")
    ?.addEventListener("mousedown", (e) => startResize(e, "bl"));
  document
    .getElementById("resizeBL")
    ?.addEventListener("touchstart", (e) => startResize(e, "bl"), {
      passive: false,
    });
  document
    .getElementById("resizeBR")
    ?.addEventListener("mousedown", (e) => startResize(e, "br"));
  document
    .getElementById("resizeBR")
    ?.addEventListener("touchstart", (e) => startResize(e, "br"), {
      passive: false,
    });

  floatMenu.addEventListener("mousedown", startDrag);
  floatMenu.addEventListener("touchstart", startDrag, { passive: false });

  window.addEventListener("mousemove", onMove);
  window.addEventListener("touchmove", onMove, { passive: false });

  window.addEventListener("mouseup", onEnd);
  window.addEventListener("touchend", onEnd);
  window.addEventListener("touchcancel", onEnd);

  window.addEventListener("resize", () => {
    if (!isExpanded) {
      const snapped = getSnappedEdge(currentX, currentY);
      targetX = snapped.x;
      targetY = snapped.y;
    } else {
      const bounded = getBoundedPos(currentX, currentY, targetW, targetH);
      targetX = bounded.x;
      targetY = bounded.y;
    }
    isAnimating = true;
    floatMenu.classList.add("is-interacting");
    startPhysicsLoop();
  });

  floatMenu.addEventListener("click", (e) => {
    if (hasMoved) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!isExpanded && !e.target.closest("#floatCloseBtn")) {
      toggleMenu(true);
    }
  });

  floatMenu.hideFully = () => floatMenu.classList.remove("is-visible");
  floatMenu.showFully = () => {
    floatMenu.classList.add("is-visible");
    updateTransform(currentX, currentY);
  };
}

/* ========================================================================== 
   深浅色/系统切换按钮 & 高斯模糊动画
   ========================================================================== */
(function () {
  const modeTexts = { auto: "AUTO", light: "LIGHT", dark: "DARK" };
  const modeTitles = {
    auto: "当前：跟随系统",
    light: "当前：浅色模式",
    dark: "当前：深色模式",
  };

  const modeIcons = {
    auto: `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" xmlns="http://www.w3.org/2000/svg"><g stroke-width="3" stroke-linecap="round"><line x1="20" y1="1.5" x2="20" y2="4.5"/><line x1="6.9" y1="6.9" x2="9" y2="9"/><line x1="1.5" y1="20" x2="4.5" y2="20"/><line x1="6.9" y1="33.1" x2="9" y2="31"/><line x1="20" y1="38.5" x2="20" y2="35.5"/><line x1="38.5" y1="20" x2="35.5" y2="20"/><line x1="33.1" y1="6.9" x2="31" y2="9"/><path d="M29.4 18.4c-.9-5.2-5.8-8.7-10.9-7.8s-8.7 5.8-7.8 10.9 4.9 7.8 9.4 7.8"/></g><g stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23.6 33.8l4.7-11.5 4.7 11.5"/><line x1="25.4" y1="29.3" x2="31" y2="29.3"/></g></svg>`,

    light: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,

    dark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  };

  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function getSavedTheme() {
    return localStorage.getItem("theme") || "auto";
  }

  function renderIconWithCrossfade(containerEl, newSvg) {
    if (!containerEl) return;

    const existingLayers = Array.from(containerEl.children);
    if (existingLayers.length > 1) {
      for (let i = 0; i < existingLayers.length - 1; i++) {
        existingLayers[i].remove();
      }
      const activeLayer = existingLayers[existingLayers.length - 1];
      activeLayer.className = "icon-layer current";
    }

    const oldLayer = containerEl.querySelector(".icon-layer");

    if (!oldLayer) {
      containerEl.innerHTML = `<div class="icon-layer current">${newSvg}</div>`;
      return;
    }

    if (oldLayer.innerHTML.trim() === newSvg.trim()) {
      return;
    }

    const transId = (
      parseInt(containerEl.dataset.transId || "0") + 1
    ).toString();
    containerEl.dataset.transId = transId;

    const newLayer = document.createElement("div");
    newLayer.className = "icon-layer incoming-start";
    newLayer.innerHTML = newSvg;
    containerEl.appendChild(newLayer);

    oldLayer.className = "icon-layer outgoing";

    void newLayer.offsetWidth;

    newLayer.className = "icon-layer incoming-active";

    setTimeout(() => {
      if (containerEl.dataset.transId !== transId) return;

      if (oldLayer && oldLayer.parentNode === containerEl) {
        oldLayer.remove();
      }
      if (newLayer && newLayer.parentNode === containerEl) {
        newLayer.className = "icon-layer current";
      }
    }, 300);
  }

  function applyTheme(mode, animated = false) {
    let isDark = mode === "auto" ? mediaQuery.matches : mode === "dark";

    if (isDark) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }

    const footerTextEl = document.querySelector(".theme-btn-inner .theme-text");
    const footerIconEl = document.querySelector(".theme-btn-inner .theme-icon");
    if (footerTextEl) footerTextEl.textContent = modeTexts[mode];

    const floatIconWrap = document.getElementById("floatThemeIcon");
    const floatBtn = document.getElementById("floatThemeBtn");
    if (floatBtn) floatBtn.setAttribute("title", modeTitles[mode]);

    if (animated) {
      renderIconWithCrossfade(footerIconEl, modeIcons[mode]);
      renderIconWithCrossfade(floatIconWrap, modeIcons[mode]);
    } else {
      if (footerIconEl)
        footerIconEl.innerHTML = `<div class="icon-layer current">${modeIcons[mode]}</div>`;
      if (floatIconWrap)
        floatIconWrap.innerHTML = `<div class="icon-layer current">${modeIcons[mode]}</div>`;
    }
  }

  function toggleTheme() {
    const modes = ["auto", "light", "dark"];
    const currentMode = getSavedTheme();
    const nextMode = modes[(modes.indexOf(currentMode) + 1) % modes.length];

    localStorage.setItem("theme", nextMode);
    applyTheme(nextMode, true);
  }

  function initEvents() {
    const floatBtn = document.getElementById("floatThemeBtn");
    if (floatBtn) floatBtn.addEventListener("click", toggleTheme);

    const footerInner = document.querySelector(".theme-btn-inner");
    const footerBtn = footerInner
      ? footerInner.closest("button") || footerInner
      : null;
    if (footerBtn) footerBtn.addEventListener("click", toggleTheme);
  }

  mediaQuery.addEventListener("change", () => {
    if (getSavedTheme() === "auto") {
      applyTheme("auto", true);
    }
  });

  applyTheme(getSavedTheme(), false);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initEvents);
  } else {
    initEvents();
  }
})();


/**
 * 基于 JS 时间计算的卡片高度及概览渐隐动画
 * @param {HTMLElement} listPanel - 文章列表面板
 * @param {boolean} isShrinking - true: 收缩列表并隐藏概览 / false: 展开列表并显示概览
 * @param {number} duration - 动画时长 (ms)
 */
function animateCardsHeightJs(listPanel, isShrinking, duration = 450) {
    const cards = listPanel.querySelectorAll('.post-card');
    
    cards.forEach(card => {
        const snippet = card.querySelector('.post-snippet');
        if (!snippet) return;

        // 清理之前未执行完的帧，防止动画抖动冲突
        if (card.heightAnimId) {
            cancelAnimationFrame(card.heightAnimId);
        }

        // 1. 【修复闪白】：不要用 'none' 粗暴杀掉所有动画，保留背景、边框和阴影的平滑过渡，仅剔除 height 和 all
card.style.transition = 'background 0.5s ease, border-color 0.5s ease, box-shadow 0.5s ease, border-radius 0.5s ease, transform 0.5s ease, backdrop-filter 0.5s ease';


        // 2. 记录初始高度
        const startHeight = card.offsetHeight;

        // 3. 预判目标高度：瞬间应用目标样式让浏览器计算真实的高度
        if (isShrinking) {
            snippet.style.display = 'none';
        } else {
            snippet.style.display = '-webkit-box'; // 恢复原本的截断布局
        }
        card.style.height = 'auto';
        const targetHeight = card.offsetHeight;

        // 4. 恢复当前样式，准备开始逐帧动画
        if (isShrinking) {
            snippet.style.display = '-webkit-box';
            snippet.style.opacity = '1';
        } else {
            snippet.style.opacity = '0';
        }
        card.style.height = startHeight + 'px';
        card.style.overflow = 'hidden'; // 防止动画过程中文字外溢

        const startTime = performance.now();

        // 5. 定义动画的每一帧
        function step(currentTime) {
            const elapsed = currentTime - startTime;
            let progress = elapsed / duration;
            if (progress > 1) progress = 1;

            // easeOutQuart 缓动函数（前段极快，后段极度丝滑降速）
            const ease = 1 - Math.pow(1 - progress, 4);
            
            // 计算当前帧的精准像素高度
            const currentHeight = startHeight + (targetHeight - startHeight) * ease;
            card.style.height = currentHeight + 'px';

            // 同步处理正文概览的透明度
            if (isShrinking) {
                snippet.style.opacity = (1 - ease).toString();
            } else {
                snippet.style.opacity = ease.toString();
            }

            if (progress < 1) {
                card.heightAnimId = requestAnimationFrame(step);
            } else {
                // 动画结束，清理所有内联样式，交还给 CSS 接管
                card.style.height = 'auto'; 
                if (isShrinking) {
                    snippet.style.display = 'none';
                } else {
                    snippet.style.display = '-webkit-box';
                }
                snippet.style.opacity = '';
                // 恢复 CSS 的 transition 属性
                card.style.transition = ''; 
                card.heightAnimId = null;
            }
        }

        // 启动逐帧动画
        card.heightAnimId = requestAnimationFrame(step);
    });
}
