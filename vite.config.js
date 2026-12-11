import { defineConfig } from 'vite'; 
import { resolve, join } from 'path'; 
import fs from 'fs'; 
import { execSync } from 'child_process'; 
import cssnano from 'cssnano'; 
import viteCompression from 'vite-plugin-compression'; 
import Sitemap from 'vite-plugin-sitemap'; 

// 总步骤数（根据构建流程划分为 6 步）
const TOTAL_STEPS = 6;

/**
 * 单行日志刷新工具
 * \r: 光标回到行首 | \x1b[K: 清除当前光标到行尾的内容
 */
function logProgress(step, text) {
    process.stdout.write(`\r\x1b[K[${step}/${TOTAL_STEPS}] ${text}`);
}

function logDone(text) {
    process.stdout.write(`\r\x1b[K${text}\n`);
}

// 动态生成版权 Banner
function getCopyrightBanner() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const buildTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const year = now.getFullYear();

    return `
   _____
  / ____| ___  _   _   ___
 | |  __ / _ \\| | | | / _ \\
 | |__| |  __/| |_| || (_) |
  \\_____|\\___| \\____| \\___/
  
  Build: ${buildTime}
  Copyright (c) ${year} Geuo. All rights reserved.
`.replace(/^\r?\n|\r?\n$/g, '');
}

// 动态拉取文章列表并提取 ID 组装成路由 
async function getPostRoutes() { 
    try { 
        const response = await fetch('https://api.geuo.org/article/list'); 
        const result = await response.json(); 

        if (result.code === 200 && Array.isArray(result.data)) { 
            return result.data.map((item) => `/post/${item.id}`); 
        } 
    } catch (error) { 
        process.stdout.write(`\n[Sitemap 错误] 获取动态文章路由失败\n`); 
    } 
    return []; 
} 

// 后置处理：给 dist 目录下 JS/CSS 注入版权头
function injectBannerToDist(dir, bannerContent) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
            injectBannerToDist(fullPath, bannerContent);
        } else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.css'))) {
            let content = fs.readFileSync(fullPath, 'utf-8');
            content = content.replace(/^(\/\*![\s\S]*?\*\/\s*)+/, '');
            const finalBanner = `/*!\n${bannerContent}\n*/\n`;
            fs.writeFileSync(fullPath, finalBanner + content, 'utf-8');
        }
    }
}

// 遍历 dist 目录合并计算压缩率
function getCompressionSummary(distDir) {
    if (!fs.existsSync(distDir)) return '未找到构建目录';
    let origTotal = 0;
    let gzTotal = 0;
    let count = 0;

    function walk(dir) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(fullPath);
            } else if (entry.isFile() && entry.name.endsWith('.gz')) {
                const gzSize = fs.statSync(fullPath).size;
                const origPath = fullPath.slice(0, -3);
                if (fs.existsSync(origPath)) {
                    const origSize = fs.statSync(origPath).size;
                    origTotal += origSize;
                    gzTotal += gzSize;
                    count++;
                }
            }
        }
    }

    walk(distDir);

    if (count > 0) {
        const toKB = (b) => (b / 1024).toFixed(2);
        const ratio = origTotal > 0 ? ((1 - gzTotal / origTotal) * 100).toFixed(1) : '0.0';
        return `预压缩 ${count} 个文件 | ${toKB(origTotal)} KB -> ${toKB(gzTotal)} KB (↓ ${ratio}%)`;
    }
    return '未生成压缩文件';
}

export default defineConfig(async () => { 
    // 步骤 1/6: 获取动态路由
    logProgress(1, '获取动态路由...');
    const copyrightBanner = getCopyrightBanner();
    const postRoutes = await getPostRoutes(); 
    logProgress(1, `完成，数量为 ${postRoutes.length} `);

    const rawRoutes = [ 
        '/', 
        '/profile', 
        '/echo', 
        '/status', 
        '/space', 
        ...postRoutes 
    ]; 
    
    const uniqueRoutes = Array.from( 
        new Set(rawRoutes.map(route => route.length > 1 ? route.replace(/\/+$/, '') : route)) 
    ); 

    let navInjectCount = 0;

    return { 
        css: { 
            postcss: { 
                plugins: [ 
                    cssnano({ 
                        preset: ['default', { 
                            zindex: false, 
                            mergeIdents: false, 
                            reduceIdents: false, 
                            discardUnused: false, 
                            convertValues: false, 
                            discardDuplicates: false, 
                        }] 
                    }) 
                ] 
            } 
        }, 

        plugins: [ 
            { 
                name: 'mpa-route-rewriter', 
                configureServer(server) { 
                    server.middlewares.use((req, res, next) => { 
                        const url = req.url ? req.url.split('?')[0] : ''; 
                        if (url && !url.includes('.') && !url.startsWith('/@')) { 
                            req.url = url.endsWith('/') 
                                ? url + 'index.html' 
                                : url + '/index.html'; 
                        } 
                        next(); 
                    }); 
                } 
            }, 

            // 步骤 2/6: 注入 nav.html 插件 
            { 
                name: 'vite-plugin-inject-nav', 
                enforce: 'pre', 
                transformIndexHtml(html) { 
                    const navPath = resolve(__dirname, 'nav.html'); 
                    if (fs.existsSync(navPath)) { 
                        const navContent = fs.readFileSync(navPath, 'utf-8'); 
                        if (html.includes('<!-- INJECT_NAV -->')) { 
                            navInjectCount++;
                            logProgress(2, `注入组件 (已处理 ${navInjectCount} 个页面)`);
                            return html.replace(/<!--\s*INJECT_NAV\s*-->/g, navContent); 
                        } 
                    } 
                    return html; 
                } 
            }, 

            // 拦截并移除外链 nav.js 
            { 
                name: 'vite-plugin-dev-only-nav', 
                enforce: 'pre', 
                transformIndexHtml(html, ctx) { 
                    if (ctx.bundle || process.env.NODE_ENV === 'production') { 
                        return html.replace(/<script[^>]*src=["'][^"']*nav\.js["'][^>]*><\/script>\s*/gi, ''); 
                    } 
                    return html; 
                } 
            },     

            // 步骤 3/6: 站点地图 sitemap.xml 
            Sitemap({ 
                hostname: 'https://geuo.org', 
                dynamicRoutes: uniqueRoutes, 
                trailingSlash: false, 
                exclude: [ 
                    '/nav', '/footer', '/404', 
                    '/**/nav', '/**/footer', '/**/404', 
                    '/space/haogandu/index11', '/*.html', '/**/*.html' 
                ] 
            }), 

            // 步骤 4/6 & 5/6: 代码混淆与 Banner 注入
            { 
                name: 'post-build-inject-banner', 
                closeBundle() { 
                    logProgress(3, 'Sitemap 站点地图生成完成');

                    logProgress(4, '执行代码混淆 (build.js)...'); 
                    execSync('node build.js', { stdio: 'ignore' }); 
                    logProgress(4, '完成！'); 
                    
                    logProgress(5, '写入注释内容...'); 
                    const distDir = resolve(__dirname, 'dist'); 
                    injectBannerToDist(distDir, copyrightBanner); 
                    logProgress(5, '完成！'); 
                } 
            }, 

            // 步骤 6/6: Gzip 预压缩
            viteCompression({ 
                verbose: false, 
                disable: false, 
                threshold: 1024, 
                algorithm: 'gzip', 
                ext: '.gz', 
                compressionOptions: { level: 9 }, 
                deleteOriginFile: false 
            }),

            // 合并压缩统计输出（显式加入 enforce: 'post'，排在 viteCompression 之后触发）
            {
                name: 'post-build-compression-summary',
                enforce: 'post',
                closeBundle() {
                    logProgress(6, '正在统计预压缩数据...');
                    const distDir = resolve(__dirname, 'dist');
                    const summaryMsg = getCompressionSummary(distDir);
                    logDone(`[6/6] 构建完成！${summaryMsg}`);
                }
            }
        ], 

        build: { 
            emptyOutDir: true, 
            sourcemap: false, 
            cssMinify: false, 
            minify: 'terser', 

            terserOptions: { 
                compress: { 
                    drop_console: true, 
                    drop_debugger: true, 
                    passes: 2 
                }, 
                mangle: { 
                    toplevel: true, 
                    keep_classnames: false, 
                    keep_fnames: false 
                }, 
                format: { 
                    comments: false 
                } 
            }, 

            rollupOptions: { 
                input: { 
                    main: resolve(__dirname, 'index.html'), 
                    status: resolve(__dirname, 'status/index.html'), 
                    profile: resolve(__dirname, 'profile/index.html'), 
                    posts: resolve(__dirname, 'posts/index.html'), 
                    echo: resolve(__dirname, 'echo/index.html'), 
                    circle: resolve(__dirname, 'circle/index.html'), 
                    extra: resolve(__dirname, 'space/index.html'), 
                    hgd: resolve(__dirname, 'space/haogandu/index11.html'), 
                    webgl: resolve(__dirname, 'space/webgl/index.html'), 
                    webgl2: resolve(__dirname, 'space/webgl2/index.html'), 
                    kipfel: resolve(__dirname, 'space/kipfel/index.html'), 
                    page404: resolve(__dirname, 'err/404.html'),
                    page403: resolve(__dirname, 'err/403.html'),
                    page500: resolve(__dirname, 'err/500.html'),
                },
                output: {
                    entryFileNames: 'assets/[name]-[hash].js',
                    chunkFileNames: 'assets/[name]-[hash].js',
                    assetFileNames: 'assets/[name]-[hash].[ext]'
                }
            } 
        } 
    }; 
});
