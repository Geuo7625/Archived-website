class ImagePreview {
  constructor() {
    this.lightbox = document.getElementById("imageLightbox");
    this.backdrop = document.getElementById("lightboxBackdrop");
    this.lightboxImg = document.getElementById("lightboxImg");

    if (!this.lightbox || !this.lightboxImg) return;

    // 状态变量
    this.activeImg = null;
    this.isOpen = false;
    this.isAnimating = false;
    // 【新增】记录拖拽前 EXIF 是否处于打开状态
this.wasExifOpenBeforeScrub = false;


    // 历史记录与返回键拦截状态
    this.hasPushedState = false;
    this.popstateHandler = null;

    // 原图样式记录 (圆角与阴影)
    this.originalStyle = {
      borderRadius: "16px",
      boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)",
    };

    // 放大后的样式目标
    this.expandedStyle = {
      borderRadius: "8px",
      boxShadow: "0 25px 60px rgba(0, 0, 0, 0.4)",
    };

    // 极限与阈值参数
    this.MIN_SCALE = 0.5;
    this.MAX_SCALE = 10;
    this.CLOSE_SCALE_THRESHOLD = 0.6;
    this.ELASTIC_MAX = 20;

    this.DOUBLE_TAP_DELAY = 180;

    // 变换参数
    this.scale = 1;
    this.targetScale = 1;
    this.translateX = 0;
    this.translateY = 0;
    this.targetX = 0;
    this.targetY = 0;

    this.targetRect = { top: 0, left: 0, width: 0, height: 0 };
    this.originRect = { top: 0, left: 0, width: 0, height: 0 };

    this.fitScale = 1;
    this.baseRect = { top: 0, left: 0, width: 0, height: 0 };

    this.lastPinchFocalX = 0;
    this.lastPinchFocalY = 0;

    this.isDragging = false;
    this.hasMoved = false;
    this.wasPinching = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.startTargetX = 0;
    this.startTargetY = 0;

    this.tapTimeout = null;
    this.lastTapTime = 0;

    this.activeTouches = new Map();
    this.initialPinchDist = 0;
    this.initialPinchScale = 1;

    this.rafId = null;
    this.animTimeout = null;
    this.lastFrameTime = performance.now();

    // 【新增】拖拽滑动缩放状态
    this.isScrubbingZoom = false;
    this.hasTriggeredScrub = false;
    this.scrubStartX = 0;
    this.scrubStartScale = 1;
    this.scrubThumbX = 0;
    this.targetScrubThumbX = 0;

    // 【新增】EXIF 状态变量
    this.isExifOpen = false;

    this.init();
  }


  /* Alpha 透明通道检测 */
  hasAlphaChannel(img) {
    try {
      const src = img.currentSrc || img.src || "";
      if (/\.(jpe?g)(\?.*)?$/i.test(src)) return false;

      const canvas = document.createElement("canvas");
      const w = Math.min(img.naturalWidth || 32, 32);
      const h = Math.min(img.naturalHeight || 32, 32);
      if (!w || !h) return false;

      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h).data;

      for (let i = 3; i < imgData.length; i += 4) {
        if (imgData[i] < 250) return true;
      }
      return false;
    } catch (e) {
      const src = img.currentSrc || img.src || "";
      return /\.(png|webp|svg|gif)(\?.*)?$/i.test(src);
    }
  }

  /* 初始化页面图片 Alpha 阴影检测 */
  initPageImages() {
    const imgs = document.querySelectorAll(
      "#contentPanel img, .main-container img, .markdown-body img",
    );
    imgs.forEach((img) => {
      if (img.classList.contains("no-preview") || img.dataset.alphaChecked)
        return;

      const applyAlphaShadow = () => {
        const isTransparent = this.hasAlphaChannel(img);
        img.dataset.hasAlpha = isTransparent ? "true" : "false";
        img.dataset.alphaChecked = "true";

        if (isTransparent) {
          img.style.boxShadow = "none";
        } else {
          if (!img.style.boxShadow || img.style.boxShadow === "none") {
            img.style.boxShadow = "0 4px 20px rgba(0, 0, 0, 0.15)";
          }
        }
      };

      if (img.complete && img.naturalWidth > 0) {
        applyAlphaShadow();
      } else {
        img.addEventListener("load", applyAlphaShadow, { once: true });
      }
    });
  }

  init() {
    this.initPageImages();
    this.createToolbar(); // 【新增】创建工具栏

    const observer = new MutationObserver(() => this.initPageImages());
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("click", (e) => {
      const img = e.target.closest(
        "#contentPanel img, .main-container img, .markdown-body img",
      );
      if (img && !this.isOpen && !this.isAnimating) {
        if (img.classList.contains("no-preview") || img.width < 50) return;
        this.open(img);
      }
    });

    this.bindEvents();
  }

    // 【修改】生成悬浮工具栏 DOM 与绑定事件（已移除缩放按钮，全区域支持拖动）
  createToolbar() {
    this.toolbar = document.createElement("div");
    this.toolbar.className = "lightbox-toolbar";

    // 重构 DOM：移除 btn-zoom-out 和 btn-zoom-in，保留并放大交互区域
    this.toolbar.innerHTML = `
      <div class="toolbar-main-row">
          <div class="zoom-interaction-area" title="按住左右拖动丝滑缩放">
              <div class="percent-wrapper">
                  <div class="scrub-thumb">
                      <span class="toolbar-percent">100%</span>
                  </div>
              </div>
          </div>
          
          <div class="toolbar-divider fade-on-scrub"></div>
          
          <button class="toolbar-btn btn-pixel fade-on-scrub" title="切换为像素清晰(无模糊)">
              <svg class="icon-smooth" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path>
              </svg>
              <svg class="icon-pixel" viewBox="0 0 9 8" fill="currentColor" shape-rendering="crispEdges" style="display: none;"><rect x="4" y="0" width="1" height="1" /><rect x="3" y="1" width="1" height="1" /><rect x="5" y="1" width="1" height="1" /><rect x="2" y="2" width="1" height="1" /><rect x="6" y="2" width="1" height="1" /><rect x="1" y="3" width="1" height="1" /><rect x="7" y="3" width="1" height="1" /><rect x="1" y="4" width="1" height="1" /><rect x="7" y="4" width="1" height="1" /><rect x="1" y="5" width="1" height="1" /><rect x="7" y="5" width="1" height="1" /><rect x="2" y="6" width="1" height="1" /><rect x="6" y="6" width="1" height="1" /><rect x="3" y="7" width="1" height="1" /><rect x="4" y="7" width="1" height="1" /><rect x="5" y="7" width="1" height="1" /></svg>
          </button>

          <div class="toolbar-divider fade-on-scrub"></div>

          <button class="toolbar-btn btn-download fade-on-scrub" title="保存图片">
              <svg class="icon-download" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
          </button>

          <div class="toolbar-divider fade-on-scrub"></div>

          <button class="toolbar-btn btn-exif fade-on-scrub" title="查看图片信息">
              <svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line>
              </svg>
          </button>
      </div>

      <div class="exif-container"> 
          <div class="exif-content"></div> 
      </div> 
    `;
    document.body.appendChild(this.toolbar);

    // 获取 DOM 引用
    this.percentEl = this.toolbar.querySelector(".toolbar-percent");
    this.scrubThumbEl = this.toolbar.querySelector(".scrub-thumb");
    this.zoomInteractionArea = this.toolbar.querySelector(".zoom-interaction-area");
    
    // 获取新增 DOM 引用
    this.exifContainer = this.toolbar.querySelector(".exif-container");
    this.exifContent = this.toolbar.querySelector(".exif-content");

    const btnDownload = this.toolbar.querySelector(".btn-download");
    const btnPixel = this.toolbar.querySelector(".btn-pixel");
    const btnExif = this.toolbar.querySelector(".btn-exif");

    this.iconSmooth = btnPixel.querySelector(".icon-smooth");
    this.iconPixel = btnPixel.querySelector(".icon-pixel");
    this.isPixelated = false;

    // 阻止指针事件冒泡至图片底层背景
    this.toolbar.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.toolbar.addEventListener("pointerup", (e) => e.stopPropagation());
    this.toolbar.addEventListener("pointercancel", (e) => e.stopPropagation());

    // 拦截触屏滑动和滚轮，防止穿透滚动底层列表或触发全局缩放
    const preventScrollThrough = (e) => {
        e.stopPropagation(); 
        const scrollable = e.target.closest('.exif-container');
        if (!scrollable || scrollable.scrollHeight <= scrollable.clientHeight) {
            e.preventDefault(); 
        }
    };
    
    this.toolbar.addEventListener("touchmove", preventScrollThrough, { passive: false });
    this.toolbar.addEventListener("wheel", preventScrollThrough, { passive: false });

    // 全局点击拦截，用于关闭EXIF
    this.toolbar.addEventListener("click", (e) => {
        e.stopPropagation();
        const btn = e.target.closest('.toolbar-btn');
        if (!btn) return;
        
        if (btn === btnExif) {
            this.toggleExif();
        } else if (this.isExifOpen) {
            this.closeExif(); 
        }
    });

    // 绑定其他按钮事件
    btnDownload.addEventListener("click", () =>
      this.handleDownload(btnDownload),
    );

    btnPixel.addEventListener("click", () => {
      this.isPixelated = !this.isPixelated;
      if (this.isPixelated) {
        this.lightboxImg.classList.add("is-pixelated");
        this.iconSmooth.style.display = "none";
        this.iconPixel.style.display = "block";
        btnPixel.title = "切换为平滑显示";
      } else {
        this.lightboxImg.classList.remove("is-pixelated");
        this.iconSmooth.style.display = "block";
        this.iconPixel.style.display = "none";
        btnPixel.title = "切换为像素清晰(无模糊)";
      }
    });

    // 绑定拖拽左右平滑缩放手势
    if (typeof this.bindZoomScrubEvents === "function") {
      this.bindZoomScrubEvents();
    }
  }


    // 【修改】EXIF 开启与信息读取逻辑（包含时间与兜底显示）
  async toggleExif() {
      if (this.isExifOpen) {
          this.closeExif();
          return;
      }

      this.isExifOpen = true;
      this.toolbar.classList.add('show-exif');
      this.exifContent.innerHTML = `<div class="exif-msg">参数读取中...</div>`;

      try {
          if (typeof exifr === 'undefined') {
              this.exifContent.innerHTML = `<div class="exif-msg" style="color:#ff6b6b">未检测到 exifr 库</div>`;
              return;
          }

          let data = null;
          try {
              data = await exifr.parse(this.lightboxImg.src);
          } catch(e) {
              // 忽略解析错误，继续执行无数据的兜底逻辑
          }

          // === 1. 尝试提取时间 ===
          let timeStr = "未知";
          if (data && (data.DateTimeOriginal || data.CreateDate || data.ModifyDate)) {
              const dateObj = data.DateTimeOriginal || data.CreateDate || data.ModifyDate;
              if (dateObj instanceof Date) {
                  const y = dateObj.getFullYear();
                  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
                  const d = String(dateObj.getDate()).padStart(2, '0');
                  const h = String(dateObj.getHours()).padStart(2, '0');
                  const min = String(dateObj.getMinutes()).padStart(2, '0');
                  const s = String(dateObj.getSeconds()).padStart(2, '0');
                  timeStr = `${y}-${m}-${d} ${h}:${min}:${s}`;
              } else {
                  timeStr = String(dateObj);
              }
          } 
          
          // 如果未获取到拍摄时间，尝试通过 HTTP 头获取文件的最后修改时间兜底
          if (timeStr === "未知") {
              try {
                  const res = await fetch(this.lightboxImg.src, { method: 'HEAD' });
                  const lastModified = res.headers.get('Last-Modified');
                  if (lastModified) {
                      const dateObj = new Date(lastModified);
                      const y = dateObj.getFullYear();
                      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
                      const d = String(dateObj.getDate()).padStart(2, '0');
                      const h = String(dateObj.getHours()).padStart(2, '0');
                      const min = String(dateObj.getMinutes()).padStart(2, '0');
                      const s = String(dateObj.getSeconds()).padStart(2, '0');
                      timeStr = `${y}-${m}-${d} ${h}:${min}:${s}`;
                  }
              } catch(e) {} // 忽略跨域等报错
          }

          // === 2. 构建固定的基础信息 (尺寸和时间) ===
          const defaultRes = `
              <div><span class="exif-label">尺寸</span><span class="exif-value">${this.lightboxImg.naturalWidth} × ${this.lightboxImg.naturalHeight}</span></div>
              <div><span class="exif-label">时间</span><span class="exif-value">${timeStr}</span></div>
          `;

          // === 3. 无 EXIF 信息时，只显示基础信息并提示 ===
          if (!data) {
              this.exifContent.innerHTML = `
                  <div class="exif-grid">${defaultRes}</div>
                  <div class="exif-msg" style="margin-top: 8px; opacity: 0.6; font-size: 12px;">未找到 EXIF 参数...</div>
              `;
              return;
          }

          // === 4. 正常拼接完整信息 ===
          let exposure = data.ExposureTime;
          if (exposure) {
              exposure = exposure >= 1 ? exposure + 's' : '1/' + Math.round(1 / exposure) + 's';
          }

          this.exifContent.innerHTML = `
              <div class="exif-grid">
                  <div class="exif-item-full"><span class="exif-label">设备</span><span class="exif-value">${data.Make || ''} ${data.Model || '未知设备'}</span></div>
                  ${data.FocalLength ? `<div><span class="exif-label">焦距</span><span class="exif-value">${data.FocalLength}mm</span></div>` : ''}
                  ${data.FNumber ? `<div><span class="exif-label">光圈</span><span class="exif-value">f/${data.FNumber}</span></div>` : ''}
                  ${exposure ? `<div><span class="exif-label">快门</span><span class="exif-value">${exposure}</span></div>` : ''}
                  ${data.ISO ? `<div><span class="exif-label">ISO</span><span class="exif-value">${data.ISO}</span></div>` : ''}
                  ${defaultRes}
              </div>
          `;
      } catch (err) {
          this.exifContent.innerHTML = `<div class="exif-msg" style="color:#ff6b6b">读取失败（受跨域或格式限制）</div>`;
      }
  }

  // 【修改】EXIF 面板关闭逻辑（加入内联样式清理）
  closeExif() {
      this.isExifOpen = false;
      this.toolbar.classList.remove('show-exif');
      // 清理因滑动强制隐藏可能遗留下来的内联样式
      if (this.exifContainer) {
          this.exifContainer.style.opacity = '';
          this.exifContainer.style.pointerEvents = '';
      }
  }



    bindZoomScrubEvents() {
  this.zoomInteractionArea.addEventListener("pointerdown", (e) => {
    if (!this.isOpen || this.isAnimating) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest(".toolbar-btn")) return;

    this.isScrubbingZoom = true;
    this.hasTriggeredScrub = false;
    this.scrubStartX = e.clientX;
    this.scrubStartScale = this.targetScale;
    this.targetScrubThumbX = 0;
    this.targetToolbarPushX = 0;

    // 记录按下前 EXIF 面板的打开状态
    this.wasExifOpenBeforeScrub = this.isExifOpen;

    // 【核心修复】：暂时阻断 CSS 动画，模拟拖拽收缩状态来计算准确的边界限位
    const oldTransition = this.toolbar.style.transition;
    this.toolbar.style.transition = "none"; // 临时禁用动画以防闪烁或触发错误过渡

    // 瞬间切换到目标收缩形态 (移除 EXIF 展开状态并添加拖动状态)
    if (this.isExifOpen) {
        this.toolbar.classList.remove('show-exif');
    }
    this.toolbar.classList.add('is-scrubbing');

    // 强制浏览器重排，获取收缩后极其精准的静态外框边界
    const toolbarRect = this.toolbar.getBoundingClientRect();
    const thumbRect = this.scrubThumbEl.getBoundingClientRect();

    // 数据获取完毕，瞬间恢复原始形态
    this.toolbar.classList.remove('is-scrubbing');
    if (this.wasExifOpenBeforeScrub) {
        this.toolbar.classList.add('show-exif');
    }

    // 通过读取 offsetHeight 强制渲染树确认恢复原状，随后再放开 CSS 动画拦截
    void this.toolbar.offsetHeight;
    this.toolbar.style.transition = oldTransition;

    // 使用最终目标形态的参数作为限位依据
    this.toolbarLeft = toolbarRect.left;
    this.toolbarRight = toolbarRect.right;
    this.baseThumbCenterX = thumbRect.left + thumbRect.width / 2;

    e.currentTarget.setPointerCapture(e.pointerId);
});


  this.zoomInteractionArea.addEventListener("pointermove", (e) => {
    if (!this.isScrubbingZoom) return;

    const deltaX = e.clientX - this.scrubStartX;

    if (!this.hasTriggeredScrub) {
      if (Math.abs(deltaX) > 5) {
        this.hasTriggeredScrub = true;
        this.toolbar.classList.add("is-scrubbing"); 
        
        // 【核心修改】判定开始拖拽滑动时，若 EXIF 处于打开状态，立即收起面板与背景
        if (this.isExifOpen) {
          this.closeExif();
        }
      } else {
        return;
      }
    }

      // 【核心修改：引入非对称缩放灵敏度】
      // 放大和缩小使用不同的基数，解决左侧行程短的问题
      const ZOOM_IN_FACTOR = 0.012;  // 向右放大的灵敏度 (原设定)
      const ZOOM_OUT_FACTOR = 0.03;  // 向左缩小的灵敏度 (调大此值，让向左缩小变得极其迅速)

      // 判断方向采用对应系数，利用 e 指数特性，在 0 点的过渡是绝对平滑无缝的
      const currentFactor = deltaX < 0 ? ZOOM_OUT_FACTOR : ZOOM_IN_FACTOR;
      
      const scaleMultiplier = Math.exp(deltaX * currentFactor); 
      let nextScale = this.scrubStartScale * scaleMultiplier;
      nextScale = Math.min(Math.max(nextScale, this.MIN_SCALE), this.MAX_SCALE);

      // --- 以下为原有的动态预测宽度与边缘回弹代码，保持不变 ---
      const percentText = Math.round(nextScale * 100) + "%";
      const expectedWidth = percentText.length * 9 + 20; 

      const dynamicMaxTravelLeft = Math.max(0, this.baseThumbCenterX - this.toolbarLeft - 25 - (expectedWidth / 2));
      const dynamicMaxTravelRight = Math.max(0, this.toolbarRight - this.baseThumbCenterX - 16 - (expectedWidth / 2));

      let visualDeltaX = deltaX * 1.0; 
      let menuPushX = 0; 

      const HARD_LIMIT = 12;      
      const MENU_HARD_LIMIT = 24; 
      const applyRubberBand = (over, limit) => limit * (1 - Math.exp(-over / 35));

      if (visualDeltaX > dynamicMaxTravelRight) {
        const over = visualDeltaX - dynamicMaxTravelRight;
        visualDeltaX = dynamicMaxTravelRight + applyRubberBand(over, HARD_LIMIT);
        menuPushX = applyRubberBand(over, MENU_HARD_LIMIT);
      } else if (visualDeltaX < -dynamicMaxTravelLeft) {
        const over = Math.abs(visualDeltaX) - dynamicMaxTravelLeft;
        visualDeltaX = -dynamicMaxTravelLeft - applyRubberBand(over, HARD_LIMIT);
        menuPushX = -applyRubberBand(over, MENU_HARD_LIMIT);
      }
      
      this.targetScrubThumbX = visualDeltaX; 
      this.targetToolbarPushX = menuPushX;

      this.zoomToPoint(nextScale, 0, 0); 
    });


 const endScrub = (e) => {
    if (this.isScrubbingZoom) {
      this.isScrubbingZoom = false;
      if (this.hasTriggeredScrub) {
        this.toolbar.classList.remove("is-scrubbing");
        this.targetScrubThumbX = 0; 
        
        this.targetToolbarPushX = 0;
        this.toolbarPushX = 0;
        this.toolbar.style.setProperty('--push-x', '0px');

        setTimeout(() => {
          this.hasTriggeredScrub = false;
        }, 0);

        // 若缩放比例低于关闭阈值 (0.6)，自动关闭预览
        if (this.targetScale < this.CLOSE_SCALE_THRESHOLD) {
          this.close();
          return;
        }

        // 【核心修改】拖拽手势结束时，如果拖拽前原本开启了 EXIF，重新无缝展开
        if (this.wasExifOpenBeforeScrub) {
          this.toggleExif();
          this.wasExifOpenBeforeScrub = false; // 重置状态
        }
      }
    }
  };

  this.zoomInteractionArea.addEventListener("pointerup", endScrub);
  this.zoomInteractionArea.addEventListener("pointercancel", endScrub);

  this.zoomInteractionArea.addEventListener(
    "click",
    (e) => {
      if (this.hasTriggeredScrub) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    { capture: true },
  );
}


  // 【新增】处理图片下载及动画流转
  async handleDownload(btn) {
    if (btn.classList.contains("is-working")) return;
    btn.classList.add("is-working");

    const originalSvg = btn.innerHTML; // 记录原下载图标

    // 切换为加载圆环
    btn.innerHTML = `
            <svg class="spin-icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
            </svg>`;

    try {
      // 通过 Fetch 获取 Blob 触发真实下载，避免同源/跨域时直接打开新标签页
      const response = await fetch(this.lightboxImg.src);
      if (!response.ok) throw new Error("Network response was not ok");
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = blobUrl;
      // 尝试获取文件名，或者回退为 image.jpg
      const fileName =
        this.lightboxImg.src.split("/").pop().split("?")[0] || "image.jpg";
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);

      // 下载成功，切换为打勾图标
      btn.innerHTML = `
    <svg class="check-icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 12l5 5L20 6"></path>
    </svg>`;

      // 2秒后恢复原状
      setTimeout(() => {
        btn.innerHTML = originalSvg;
        btn.classList.remove("is-working");
      }, 2000);
    } catch (error) {
      console.error("图片保存失败:", error);
      // 失败时直接恢复
      btn.innerHTML = originalSvg;
      btn.classList.remove("is-working");
    }
  }

  open(sourceImg) {
    this.isOpen = true;
    this.isAnimating = true;
    this.activeImg = sourceImg;

    this.clearTapState();
    if (this.animTimeout) clearTimeout(this.animTimeout);

    if (!this.hasPushedState) {
      history.pushState({ lightboxOpen: true }, "");
      this.hasPushedState = true;

      this.popstateHandler = () => {
        if (this.isOpen) {
          this.close(true);
        }
      };
      window.addEventListener("popstate", this.popstateHandler);
    }

    const computedStyle = window.getComputedStyle(sourceImg);
    this.originalStyle.borderRadius = computedStyle.borderRadius || "16px";

    const isTransparent =
      sourceImg.dataset.hasAlpha === "true" || this.hasAlphaChannel(sourceImg);
    if (isTransparent) {
      this.originalStyle.boxShadow = "none";
      this.expandedStyle.boxShadow = "none";
    } else {
      this.originalStyle.boxShadow =
        computedStyle.boxShadow && computedStyle.boxShadow !== "none"
          ? computedStyle.boxShadow
          : "0 4px 20px rgba(0, 0, 0, 0.15)";
      this.expandedStyle.boxShadow = "0 25px 60px rgba(0, 0, 0, 0.4)";
    }

    const rect = sourceImg.getBoundingClientRect();
    this.originRect = rect;
    sourceImg.style.opacity = "0";

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxW = vw * 0.92;
    const maxH = vh * 0.92;

    const imgAspect =
      (sourceImg.naturalWidth || rect.width) /
      (sourceImg.naturalHeight || rect.height);
    let targetW = maxW;
    let targetH = targetW / imgAspect;

    if (targetH > maxH) {
      targetH = maxH;
      targetW = targetH * imgAspect;
    }

    this.targetRect = {
      width: targetW,
      height: targetH,
      left: (vw - targetW) / 2,
      top: (vh - targetH) / 2,
    };

    this.baseRect = { ...this.targetRect };

    const startScale = rect.width / targetW;
    const startTx = rect.left + rect.width / 2 - vw / 2;
    const startTy = rect.top + rect.height / 2 - vh / 2;

    this.scale = 1;
    this.targetScale = 1;
    this.fitScale = 1;
    this.translateX = 0;
    this.translateY = 0;
    this.targetX = 0;
    this.targetY = 0;

    // 【修改】重置滑动灵动岛的记录状态，防止“遗留归位动画”
    this.targetScrubThumbX = 0;
    this.scrubThumbX = 0;
    this.currentThumbWidth = 56; 

    // 👇 新增：强制立即恢复 100% 的文字和滑块外观，防止看到上一张图的残留
    if (this.percentEl) {
      this.percentEl.textContent = "100%";
    }
    if (this.scrubThumbEl) {
      this.scrubThumbEl.style.width = `56px`;
      this.scrubThumbEl.style.transform = `translateX(0px)`;
    }
    
    // 👇 新增：重置菜单被推动的记录
    this.targetToolbarPushX = 0;
    this.toolbarPushX = 0;
    if (this.toolbar) {
        this.toolbar.style.setProperty('--push-x', '0px');
    }

    if (this.scrubThumbEl) {
      this.scrubThumbEl.style.transform = `translateX(0px)`;
    }

    let highResSrc =
      sourceImg.getAttribute("data-original") ||
      sourceImg.getAttribute("data-src") ||
      sourceImg.getAttribute("data-full-src") ||
      sourceImg.src;

    if (sourceImg.srcset) {
      const sources = sourceImg.srcset
        .split(",")
        .map((s) => s.trim().split(" "));
      const best = sources.sort(
        (a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0),
      )[0];
      if (best && best[0]) highResSrc = best[0];
    }

    this.lightboxImg.src = highResSrc;
    this.lightboxImg.classList.remove("animating");
    this.applyRect(this.targetRect);

    const origRadiusVal = parseFloat(this.originalStyle.borderRadius) || 16;
    const startRadiusCss = `${origRadiusVal / startScale}px`;

    this.lightboxImg.style.borderRadius = startRadiusCss;
    this.lightboxImg.style.boxShadow = this.originalStyle.boxShadow;
    this.lightboxImg.style.transform = `translate3d(${startTx}px, ${startTy}px, 0) scale(${startScale})`;

    this.lightbox.classList.add("active");

    const scrollBarWidth =
      window.innerWidth - document.documentElement.clientWidth;
    if (scrollBarWidth > 0) {
      document.body.style.paddingRight = `${scrollBarWidth}px`;
    }
    document.body.style.overflow = "hidden";

    void this.lightboxImg.offsetHeight;

    requestAnimationFrame(() => {
      this.lightbox.classList.add("show");
      this.toolbar.classList.add("show"); // 【新增】滑入显示工具栏
      this.lightboxImg.classList.add("animating");

      this.lightboxImg.style.transform = "translate3d(0px, 0px, 0) scale(1)";
      this.lightboxImg.style.borderRadius = this.expandedStyle.borderRadius;
      this.lightboxImg.style.boxShadow = this.expandedStyle.boxShadow;

      this.animTimeout = setTimeout(() => {
        this.lightboxImg.classList.remove("animating");
        this.isAnimating = false;
        this.startRenderLoop();
      }, 380);
    });
  }

  close(fromPopState = false) {
    if (!this.isOpen || this.isAnimating) return;
    
    // 【新增】关闭预览大图时，确保EXIF面板复位收起
    this.closeExif();

    this.isAnimating = true;

    this.stopRenderLoop();
    if (this.animTimeout) clearTimeout(this.animTimeout);
    
    // ...下方的其余代码完全保持不变...


    this.stopRenderLoop();
    if (this.animTimeout) clearTimeout(this.animTimeout);

    this.backdrop.style.backdropFilter = "blur(0px)";
    this.backdrop.style.webkitBackdropFilter = "blur(0px)";
    this.backdrop.style.backgroundColor = "rgba(0, 0, 0, 0)";

    if (this.hasPushedState) {
      const pushed = this.hasPushedState;
      this.hasPushedState = false;

      if (this.popstateHandler) {
        window.removeEventListener("popstate", this.popstateHandler);
        this.popstateHandler = null;
      }

      if (!fromPopState && pushed) {
        history.back();
      }
    }

    this.clearTapState();

    if (this.activeImg) {
      this.originRect = this.activeImg.getBoundingClientRect();
    }

    const curBaseW = this.targetRect.width;
    const curBaseH = this.targetRect.height;
    const curBaseLeft = this.targetRect.left;
    const curBaseTop = this.targetRect.top;

    const currentScale = this.scale;
    const startX = this.translateX;
    const startY = this.translateY;

    const endScale = this.originRect.width / curBaseW;
    const originCenterX = this.originRect.left + this.originRect.width / 2;
    const originCenterY = this.originRect.top + this.originRect.height / 2;
    const baseCenterX = curBaseLeft + curBaseW / 2;
    const baseCenterY = curBaseTop + curBaseH / 2;

    const endX = originCenterX - baseCenterX;
    const endY = originCenterY - baseCenterY;

    const origRadiusVal = parseFloat(this.originalStyle.borderRadius) || 16;
    const targetRadiusCss = `${origRadiusVal / endScale}px`;

    this.lightboxImg.classList.remove("animating");
    this.lightboxImg.style.transform = `translate3d(${startX}px, ${startY}px, 0) scale(${currentScale})`;

    requestAnimationFrame(() => {
      this.lightbox.classList.remove("show");
      this.toolbar.classList.remove("show"); // 【新增】滑出隐藏工具栏
      this.lightboxImg.classList.add("animating");

      this.lightboxImg.style.transform = `translate3d(${endX}px, ${endY}px, 0) scale(${endScale})`;
      this.lightboxImg.style.borderRadius = targetRadiusCss;
      this.lightboxImg.style.boxShadow = this.originalStyle.boxShadow;

      this.animTimeout = setTimeout(() => {
        this.lightbox.classList.remove("active");
        this.lightboxImg.classList.remove("animating");

        // 【新增】在关闭时重置像素显示状态，防止影响下一张普通照片
        if (this.isPixelated) {
          this.isPixelated = false;
          this.lightboxImg.classList.remove("is-pixelated");
          this.iconSmooth.style.display = "block";
          this.iconPixel.style.display = "none";
          this.toolbar.querySelector(".btn-pixel").title =
            "切换为像素清晰(无模糊)";
        }

        if (this.activeImg) {
          this.activeImg.style.opacity = "1";
        }

        if (this.activeImg) {
          this.activeImg.style.opacity = "1";
        }

        this.backdrop.style.backdropFilter = "";
        this.backdrop.style.webkitBackdropFilter = "";
        this.backdrop.style.backgroundColor = "";

        document.body.style.overflow = "";
        document.body.style.paddingRight = "";

        this.isOpen = false;
        this.isAnimating = false;

        this.fitScale = 1;
        this.scale = 1;
        this.targetScale = 1;
        this.translateX = 0;
        this.translateY = 0;
        this.targetX = 0;
        this.targetY = 0;
      }, 380);
    });
  }

  applyRect(rect) {
    this.lightboxImg.style.top = `${rect.top}px`;
    this.lightboxImg.style.left = `${rect.left}px`;
    this.lightboxImg.style.width = `${rect.width}px`;
    this.lightboxImg.style.height = `${rect.height}px`;
  }

  clearTapState() {
    if (this.tapTimeout) {
      clearTimeout(this.tapTimeout);
      this.tapTimeout = null;
    }
    this.lastTapTime = 0;
  }

  startRenderLoop() {
    const lerp = (a, b, f) => a + (b - a) * f;
    this.lastFrameTime = performance.now();

    const loop = (now) => {
      if (!this.isOpen) return;

      const dt = Math.min((now - this.lastFrameTime) / 1000, 0.1);
      this.lastFrameTime = now;

      // 统一使用的非线性ease缓动曲线
      const ease = 1 - Math.exp(-22 * dt);

      this.scale = lerp(this.scale, this.targetScale, ease);
      this.translateX = lerp(this.translateX, this.targetX, ease);
      this.translateY = lerp(this.translateY, this.targetY, ease);

      // ... 原有的 translate3d 缩放代码保持不变 ...
      this.lightboxImg.style.transform = `translate3d(${this.translateX}px, ${this.translateY}px, 0) scale(${this.scale})`;

      // 【更新】文字内容更新
      const percentText = Math.round(this.scale * 100) + "%";
      if (this.percentEl && this.percentEl.textContent !== percentText) {
        this.percentEl.textContent = percentText;
      }

      // 👇 新增：整个菜单推动的物理插值跟随
      if (this.isScrubbingZoom && this.toolbar) {
        this.toolbarPushX = lerp(this.toolbarPushX || 0, this.targetToolbarPushX || 0, ease);
        this.toolbar.style.setProperty('--push-x', `${this.toolbarPushX}px`);
      }

      // 【更新】滑块的动态宽度与位置由 JS 高频插值驱动
      if (this.scrubThumbEl) {
        // 根据数字的长度计算所需圆角矩形的理想宽度
        // 一个等宽字符约占 9px，加上左右各 10px 的内边距 (20px)
        const targetWidth = percentText.length * 9 + 20;

        // 给宽度也加上 lerp 缓冲，使其顺滑涨缩
        this.currentThumbWidth = lerp(
          this.currentThumbWidth || targetWidth,
          targetWidth,
          ease,
        );
        // X 轴位移跟手
        this.scrubThumbX = lerp(
          this.scrubThumbX || 0,
          this.targetScrubThumbX || 0,
          ease,
        );

        // 同时应用平滑的动态宽度和 X 轴居中位移
        this.scrubThumbEl.style.width = `${this.currentThumbWidth}px`;
        this.scrubThumbEl.style.transform = `translateX(${this.scrubThumbX}px)`;
      }

      // ... 下方的 isShrinking 模糊逻辑保持不变 ...

      // 下方的 isShrinking 逻辑保持不变...

      const isShrinking = this.targetScale < 1;
      const isPulling =
        this.targetScale <= 1 && Math.abs(this.targetY) > 0 && this.isDragging;

      if (isShrinking || isPulling) {
        let progress = 0;
        if (isShrinking) {
          progress = Math.min((1 - this.scale) / 0.35, 1);
        } else {
          progress = Math.min(Math.abs(this.translateY) / 300, 1);
        }

        const currentBlur = 12 * (1 - progress);
        const currentAlpha = 0.425 * (1 - progress);

        this.backdrop.style.backdropFilter = `blur(${currentBlur}px)`;
        this.backdrop.style.webkitBackdropFilter = `blur(${currentBlur}px)`;
        this.backdrop.style.backgroundColor = `rgba(0, 0, 0, ${currentAlpha})`;
      } else {
        this.backdrop.style.backdropFilter = "";
        this.backdrop.style.webkitBackdropFilter = "";
        this.backdrop.style.backgroundColor = "";
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stopRenderLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  bindEvents() {
    window.addEventListener(
      "wheel",
      (e) => {
        if (this.isOpen || this.isAnimating) {
          e.preventDefault();
        }

        if (!this.isOpen || this.isAnimating) return;

        const cursorX = e.clientX - window.innerWidth / 2;
        const cursorY = e.clientY - window.innerHeight / 2;
        const zoomFactor = e.deltaY < 0 ? 1.25 : 0.8;

        let nextScale = this.targetScale * zoomFactor;

        if (nextScale < 0.75) {
          this.close();
          return;
        }

        nextScale = Math.min(
          Math.max(nextScale, this.MIN_SCALE),
          this.MAX_SCALE,
        );
        this.zoomToPoint(nextScale, cursorX, cursorY);
      },
      { passive: false },
    );

    this.lightbox.addEventListener("pointerdown", (e) => {
      if (!this.isOpen || this.isAnimating) return;

      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activeTouches.size === 1) {
        this.isDragging = true;
        this.hasMoved = false;
        this.wasPinching = false;

        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.startTargetX = this.targetX;
        this.startTargetY = this.targetY;

        e.target.setPointerCapture(e.pointerId);
      } else if (this.activeTouches.size === 2) {
        this.isDragging = false;
        this.wasPinching = true;

        this.clearTapState();

        const points = Array.from(this.activeTouches.values());
        this.initialPinchDist = Math.hypot(
          points[0].x - points[1].x,
          points[0].y - points[1].y,
        );
        this.initialPinchScale = this.targetScale;
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (!this.isOpen || !this.activeTouches.has(e.pointerId)) return;

      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activeTouches.size === 1 && this.isDragging) {
        const deltaX = e.clientX - this.dragStartX;
        const deltaY = e.clientY - this.dragStartY;

        if (Math.hypot(deltaX, deltaY) > 8) {
          this.hasMoved = true;
          if (this.tapTimeout) {
            clearTimeout(this.tapTimeout);
            this.tapTimeout = null;
          }
        }

        if (this.targetScale > 1.05) {
          this.targetX = this.startTargetX + deltaX;
          this.targetY = this.startTargetY + deltaY;
        } else {
          this.targetY = this.startTargetY + deltaY;
          this.targetX = this.startTargetX + deltaX * 0.3;
        }
      } else if (this.activeTouches.size === 2) {
        const points = Array.from(this.activeTouches.values());
        const currentDist = Math.hypot(
          points[0].x - points[1].x,
          points[0].y - points[1].y,
        );

        if (this.initialPinchDist > 0) {
          const pinchFactor = currentDist / this.initialPinchDist;
          let nextScale = this.initialPinchScale * pinchFactor;

          if (nextScale > this.ELASTIC_MAX) nextScale = this.ELASTIC_MAX;
          if (nextScale < this.MIN_SCALE) nextScale = this.MIN_SCALE;

          const centerX =
            (points[0].x + points[1].x) / 2 - window.innerWidth / 2;
          const centerY =
            (points[0].y + points[1].y) / 2 - window.innerHeight / 2;

          this.lastPinchFocalX = centerX;
          this.lastPinchFocalY = centerY;

          this.zoomToPoint(nextScale, centerX, centerY);
        }
      }
    });

    const handlePointerEnd = (e) => {
      if (this.activeTouches.has(e.pointerId)) {
        this.activeTouches.delete(e.pointerId);
      }

      if (this.activeTouches.size < 2 && this.targetScale > this.MAX_SCALE) {
        this.zoomToPoint(
          this.MAX_SCALE,
          this.lastPinchFocalX,
          this.lastPinchFocalY,
        );
      }

      if (this.activeTouches.size === 0) {
        const dragDistance = Math.hypot(
          e.clientX - this.dragStartX,
          e.clientY - this.dragStartY,
        );

        if (this.targetScale < this.CLOSE_SCALE_THRESHOLD) {
          this.close();
          return;
        }

        if (this.targetScale < 1.0) {
          this.targetScale = 1.0;
          this.targetX = 0;
          this.targetY = 0;
        }

        if (!this.wasPinching && !this.hasMoved && dragDistance < 8) {
          const currentTime = Date.now();
          const tapInterval = currentTime - this.lastTapTime;

          if (tapInterval < this.DOUBLE_TAP_DELAY && tapInterval > 0) {
            if (this.tapTimeout) {
              clearTimeout(this.tapTimeout);
              this.tapTimeout = null;
            }
            this.lastTapTime = 0;

            const focalX = e.clientX - window.innerWidth / 2;
            const focalY = e.clientY - window.innerHeight / 2;
            this.handleDoubleTap(focalX, focalY);
          } else {
            this.lastTapTime = currentTime;
            this.tapTimeout = setTimeout(() => {
              this.tapTimeout = null;
              this.lastTapTime = 0;
              this.close();
            }, this.DOUBLE_TAP_DELAY);
          }

          this.isDragging = false;
          return;
        }

        if (this.isDragging) {
          this.isDragging = false;
          if (this.targetScale <= 1.05) {
            if (Math.abs(this.targetY) > 120) {
              this.close();
            } else {
              this.targetX = 0;
              this.targetY = 0;
            }
          }
        }
      }
    };

    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    window.addEventListener("blur", () => {
      this.activeTouches.clear();
      this.isDragging = false;
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) {
        this.close();
      }
    });
  }

  handleDoubleTap(focalX, focalY) {
    if (this.targetScale > 1.2) {
      this.targetScale = 1.0;
      this.targetX = 0;
      this.targetY = 0;
    } else {
      this.zoomToPoint(2.5, focalX, focalY);
    }
  }

  zoomToPoint(nextScale, focalX, focalY) {
    if (nextScale === this.targetScale) return;

    nextScale = Math.max(this.MIN_SCALE, nextScale);

    const scaleRatio = nextScale / this.targetScale;
    this.targetX = focalX - (focalX - this.targetX) * scaleRatio;
    this.targetY = focalY - (focalY - this.targetY) * scaleRatio;
    this.targetScale = nextScale;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new ImagePreview();
});
