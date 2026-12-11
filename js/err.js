document.addEventListener("DOMContentLoaded", () => {
    
    // --- 1. SVG 严格顺序书写动画与精准防闪烁 ---
    const svgContainer = document.getElementById('errorSvgContainer');
    const paths = document.querySelectorAll('.draw-path');
    const svgEl = document.querySelector('.error-svg');
    
    // 智能将 5 条路径划分为 3 个独立数字，用于后期的独立视差计算
    const digits = [];
    if (paths.length === 5) {
        digits.push([paths[0], paths[1]]); // Digit 1 (左侧 4)
        digits.push([paths[2]]);           // Digit 2 (中间 0)
        digits.push([paths[3], paths[4]]); // Digit 3 (右侧 4)
    }

    if (svgContainer && paths.length > 0) {

        // 严格的时间线排布
        const animationSpecs = [
            { delay: 100, duration: 350 },   // 左侧 4：第一笔
            { delay: 450, duration: 250 },   // 左侧 4：第二笔
            { delay: 800, duration: 600 },   // 中间 0
            { delay: 1500, duration: 350 },  // 右侧 4：第一笔
            { delay: 1850, duration: 250 }   // 右侧 4：第二笔
        ];

        function easeInOutSine(x) {
            return -(Math.cos(Math.PI * x) - 1) / 2;
        }

        paths.forEach((path, index) => {
            const length = path.getTotalLength();
            path.style.strokeDasharray = length;
            path.style.strokeDashoffset = length;
            
            const spec = animationSpecs[index];
            let start = null;

            function drawStep(timestamp) {
                if (!start) {
                    start = timestamp;
                    // 在帧动画真正启动时才赋予透明度，完美解决任何可能出现的闪烁
                    path.style.opacity = '1';
                }
                const progress = timestamp - start;
                let ratio = progress / spec.duration;
                
                if (ratio > 1) ratio = 1;

                const easedRatio = easeInOutSine(ratio);
                path.style.strokeDashoffset = length * (1 - easedRatio);

                if (ratio < 1) {
                    requestAnimationFrame(drawStep);
                }
            }

            setTimeout(() => {
                requestAnimationFrame(drawStep);
            }, spec.delay);
        });

        // 动画书写完成后添加整体的温柔漂浮感
        setTimeout(() => {
            svgEl.classList.add('floating');
        }, 2200);
        
        // --- 2. 桌面端鼠标：三位数字独立智能视差（增强差异与丝滑回中） ---
        if (window.matchMedia("(hover: hover)").matches && digits.length === 3) {
            
            document.addEventListener('mousemove', (e) => {
                const mouseX = e.clientX;
                const mouseY = e.clientY;
                
                // 调整基础位移放大系数
                const baseTx = (mouseX / window.innerWidth - 0.5) * 40;
                const baseTy = (mouseY / window.innerHeight - 0.5) * 40;

                digits.forEach((digitPaths) => {
                    if (!digitPaths[0]) return;
                    
                    const rect = digitPaths[0].getBoundingClientRect();
                    const centerX = rect.left + rect.width / 2;
                    const centerY = rect.top + rect.height / 2;
                    
                    const dx = mouseX - centerX;
                    const dy = mouseY - centerY;
                    const distance = Math.sqrt(dx*dx + dy*dy);
                    
                    // 收缩感应半径，并使用指数曲线 (Math.pow) 暴力拉开位移差距
                    // 靠近鼠标的数字活跃度被大幅度放大，远离鼠标的数字几乎不移动
                    const distFactor = Math.max(0, 1 - distance / 500); 
                    const weight = Math.pow(distFactor, 1.6) * 3.5; 
                    
                    // 0.02 为兜底极微弱位移，突出空间深度反差
                    const tx = baseTx * (0.02 + weight);
                    const ty = baseTy * (0.02 + weight);
                    
                    digitPaths.forEach(p => {
                        // 跟随时采用极短的 ease-out 保证零延迟跟手感
                        p.style.transition = 'transform 0.15s ease-out';
                        p.style.transform = `translate(${tx}px, ${ty}px)`;
                    });
                });
            });

            // 监听鼠标离开窗口，实现弹性丝滑回中
            document.addEventListener('mouseleave', () => {
                digits.forEach((digitPaths) => {
                    digitPaths.forEach(p => {
                        // 动态切换为长周期的 cubic-bezier 曲线，释放位移时产生丝滑的缓冲回弹感
                        p.style.transition = 'transform 0.8s cubic-bezier(0.2, 0.8, 0.2, 1)';
                        p.style.transform = 'translate(0px, 0px)';
                    });
                });
            });
        }
    }

    // --- 3. 倒计时平滑滚动逻辑 ---
    const wrapper = document.getElementById('countdownWrapper');
    if (!wrapper) return;

    let seconds = 30;

    // 匹配严格顺序绘制延后的全套 CSS 动画时长
    setTimeout(() => {
        const timer = setInterval(() => {
            seconds--;
            if (seconds <= 0) {
                clearInterval(timer);
                window.location.href = '/';
                return;
            }

            const currentEl = wrapper.querySelector('.current');
            const newEl = document.createElement('span');
            newEl.className = 'countdown-num slide-in-start';
            newEl.textContent = seconds;

            wrapper.appendChild(newEl);
            void newEl.offsetWidth; 

            if (currentEl) {
                currentEl.classList.remove('current');
                currentEl.classList.add('slide-out');

                setTimeout(() => {
                    if (currentEl.parentNode) {
                        currentEl.parentNode.removeChild(currentEl);
                    }
                }, 500);
            }

            newEl.classList.remove('slide-in-start');
            newEl.classList.add('current');

        }, 1000);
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

            // 全局放大比例
            // 全局放大比例
      const scale = 1.35;

      // ==================== E ====================
      const ex = -385, ey = 0;
      // 竖线
      for (let i = 0; i <= 30; i++) addPoint(ex, ey + (-60 + i * 4) * scale);
      // 上横线
      for (let i = 0; i <= 20; i++) addPoint(ex + i * 4.5 * scale, ey + 60 * scale);
      // 中横线
      for (let i = 0; i <= 15; i++) addPoint(ex + i * 4.5 * scale, ey);
      // 下横线
      for (let i = 0; i <= 20; i++) addPoint(ex + i * 4.5 * scale, ey - 60 * scale);

      // ==================== R (x3: 分别位于 -200, -55, 255) ====================
      [-200, -55, 255].forEach(rx => {
        // 竖线
        for (let i = 0; i <= 30; i++) addPoint(rx, (-60 + i * 4) * scale);
        // 上半圆弧
        for (let i = 0; i <= 25; i++) {
          const t = -Math.PI / 2 + (Math.PI * i) / 25;
          addPoint(
            rx + Math.cos(t) * 55 * scale, 
            (30 + Math.sin(t) * 30) * scale
          );
        }
        // 右下斜线
        for (let i = 0; i <= 20; i++) {
          const t = i / 20;
          addPoint(rx + (5 + t * 50) * scale, (-t * 60) * scale);
        }
      });

      // ==================== O ====================
      const ox = 135, oy = 0;
      for (let i = 0; i < 40; i++) {
        const angle = Math.PI * 2 * (i / 40);
        addPoint(
          ox + Math.cos(angle) * 35 * scale, 
          oy + Math.sin(angle) * 60 * scale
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

      const upwardShift = 60; // 根据需要调整上移的距离，数值越大移得越高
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
            ? 0.5
            : 0.9;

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
