/**
 * 增强版 Markdown 解析封装模块 (完美兼容最新版 Marked + Mermaid 11.x)
 */

// 辅助函数：安全转义 HTML 实体，防止 Mermaid 代码中的 < > & 破坏 DOM 结构
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// 1. 全局事件监听 (仅绑定一次，使用事件代理支持动态渲染的内容)
if (typeof window !== 'undefined' && !window.__markdownBound) {
    window.__markdownBound = true;
    
    document.addEventListener("click", async (e) => {
        // 处理代码预览/运行逻辑
        const runBtn = e.target.closest(".run-btn");
        if (runBtn) {
            const wrapper = runBtn.closest(".code-block-wrapper");
            const codeBlock = wrapper.querySelector("pre code");
            const previewContainer = wrapper.querySelector(".preview-content");
            const preContainer = wrapper.querySelector(".pre-container");
            const toggleBtn = wrapper.querySelector(".code-toggle-btn");
            
            const runIcon = runBtn.querySelector(".icon-run");
            const pauseIcon = runBtn.querySelector(".icon-pause");
            
            if (!codeBlock || !previewContainer) return;

            const isShowingPreview = wrapper.classList.contains("showing-preview");

            if (!isShowingPreview) {
                const code = codeBlock.innerText;
                const lang = wrapper.getAttribute("data-lang");

                previewContainer.innerHTML = '';
                if (lang === 'html' || lang === 'svg') {
                    previewContainer.innerHTML = code;
                }
                
                preContainer.style.display = 'none';
                if (toggleBtn) toggleBtn.style.display = 'none'; 
                previewContainer.style.display = 'block';
                wrapper.classList.add("showing-preview");
                
                if (runIcon) runIcon.style.display = 'none';
                if (pauseIcon) pauseIcon.style.display = 'block';
            } else {
                previewContainer.style.display = 'none';
                preContainer.style.display = 'flex'; 
                if (toggleBtn) toggleBtn.style.display = 'flex';
                wrapper.classList.remove("showing-preview");
                
                if (runIcon) runIcon.style.display = 'block';
                if (pauseIcon) pauseIcon.style.display = 'none';
            }
            return;
        }

        // 处理折叠动画
        const toggleBtn = e.target.closest(".code-toggle-btn");
        if (toggleBtn) {
            const wrapper = toggleBtn.closest(".code-block-wrapper");
            if (wrapper.classList.contains("showing-preview")) return;

            const preContainer = toggleBtn.previousElementSibling;
            const isCollapsed = preContainer.classList.contains("collapsed");
            const textSpan = toggleBtn.querySelector(".toggle-text");
            
            if (isCollapsed) {
                const startHeight = preContainer.getBoundingClientRect().height;
                preContainer.classList.remove("collapsed");
                const targetHeight = preContainer.scrollHeight;
                
                preContainer.style.maxHeight = `${startHeight}px`;
                requestAnimationFrame(() => {
                    preContainer.style.maxHeight = `${targetHeight}px`;
                });
                textSpan.textContent = "收起代码";
            } else {
                preContainer.style.maxHeight = `${preContainer.scrollHeight}px`;
                void preContainer.offsetHeight; 
                preContainer.classList.add("collapsed");
                preContainer.style.maxHeight = null;
                textSpan.textContent = "展开代码";
            }
            return; 
        }

        // 处理复制按钮
        const copyBtn = e.target.closest(".copy-btn");
        if (copyBtn) {
            const codeBlock = copyBtn.closest(".code-block-wrapper")?.querySelector("pre code");
            if (!codeBlock) return;
            
            try {
                await navigator.clipboard.writeText(codeBlock.innerText);
                copyBtn.classList.add("copied");
                setTimeout(() => {
                    copyBtn.classList.remove("copied");
                }, 2000);
            } catch (err) {
                console.error("复制失败:", err);
            }
            return;
        }
    });
}

// 2. 模块级状态变量
let isMarkedInitialized = false;
let currentToc = [];
let slugSeen = {}; 

function generateSlug(text) {
    let slug = text
        .replace(/<[^>]+>/g, '') 
        .toLowerCase()
        .replace(/[\s]+/g, '-')  
        .replace(/[^\w\u4e00-\u9fa5\-]+/g, '') 
        .replace(/--+/g, '-')    
        .replace(/^-+|-+$/g, ''); 
        
    if (!slug) slug = 'section';

    if (slugSeen[slug] !== undefined) {
        slugSeen[slug]++;
        slug = `${slug}-${slugSeen[slug]}`;
    } else {
        slugSeen[slug] = 0;
    }
    return slug;
}

// 3. 初始化 Marked
function initMarked() {
    if (!window.marked || isMarkedInitialized) return;

    const renderer = new window.marked.Renderer();

    // KaTeX 数学公式扩展
    const katexExtension = {
        name: 'math',
        level: 'inline',
        start(src) { return src.indexOf('$'); },
        tokenizer(src) {
            const blockMatch = /^\$\$\n?([\s\S]+?)\n?\$\$/.exec(src);
            if (blockMatch) return { type: 'math', raw: blockMatch[0], text: blockMatch[1].trim(), displayMode: true };
            const inlineMatch = /^\$([^\$\n]+?)\$/.exec(src);
            if (inlineMatch) return { type: 'math', raw: inlineMatch[0], text: inlineMatch[1].trim(), displayMode: false };
        },
        renderer(token) {
            if (window.katex) {
                try { return window.katex.renderToString(token.text, { displayMode: token.displayMode, throwOnError: false }); } 
                catch (err) { return token.raw; }
            }
            return token.raw;
        }
    };

    // 按键扩展
    const kbdExtension = {
        name: 'kbd', level: 'inline',
        start(src) { return src.indexOf('[['); },
        tokenizer(src) {
            const match = /^\[\[(.*?)\]\]/.exec(src);
            if (match) return { type: 'kbd', raw: match[0], text: match[1] };
        },
        renderer(token) { return `<kbd>${token.text}</kbd>`; }
    };

    // 上标与下标扩展
    const supSubExtension = {
        name: 'supsub',
        level: 'inline',
        start(src) { return src.match(/[\^~]/)?.index; },
        tokenizer(src) {
            const supMatch = /^\^([^\^]+)\^/.exec(src);
            if (supMatch) return { type: 'supsub', raw: supMatch[0], tag: 'sup', text: supMatch[1] };
            
            const subMatch = /^~([^~]+)~/.exec(src);
            if (subMatch) return { type: 'supsub', raw: subMatch[0], tag: 'sub', text: subMatch[1] };
        },
        renderer(token) { 
            return `<${token.tag}>${token.text}</${token.tag}>`; 
        }
    };

    // 自定义块级容器扩展
    const containerExtension = {
        name: 'container',
        level: 'block',
        start(src) { 
            const match = src.match(/^:::\s*(details|tip|info|warning|danger|note)/m);
            return match ? match.index : -1; 
        },
        tokenizer(src) {
            const rule = /^:::\s*(details|tip|info|warning|danger|note)[ \t]*(.*?)\r?\n([\s\S]*?)\r?\n:::[ \t]*(?:\n|$)/;
            const match = rule.exec(src);
            if (match) {
                const token = {
                    type: 'container',
                    raw: match[0],
                    cType: match[1].toLowerCase(),
                    title: match[2].trim() || match[1].toUpperCase(),
                    text: match[3],
                    tokens: []
                };
                if (this.lexer && typeof this.lexer.blockTokens === 'function') {
                    this.lexer.blockTokens(token.text, token.tokens);
                } else if (window.marked.lexer) {
                    token.tokens = window.marked.lexer(token.text);
                }
                return token;
            }
        },
        renderer(token) {
            let html = '';
            if (this.parser && typeof this.parser.parse === 'function' && token.tokens && token.tokens.length > 0) {
                html = this.parser.parse(token.tokens);
            } else {
                html = window.marked.parse(token.text);
            }
            if (token.cType === 'details') {
                return `<details class="md-details"><summary>${token.title}</summary><div class="details-content">${html}</div></details>`;
            }
            return `<div class="admonition admonition-${token.cType}"><div class="admonition-title">${token.title}</div><div class="admonition-content">${html}</div></div>`;
        }
    };

    // Emoji 扩展
    const emojiExtension = {
        name: 'emoji',
        level: 'inline',
        start(src) { return src.indexOf(':'); },
        tokenizer(src) {
            const match = /^:([a-zA-Z0-9_\-]+):/.exec(src);
            if (match) return { type: 'emoji', raw: match[0], text: match[1] };
        },
        renderer(token) { return `<span class="emoji" data-emoji="${token.text}">&#x2728;</span>`; }
    };
    
    // 代码块自定义渲染逻辑
    renderer.code = function(...args) {
        const token = typeof args[0] === 'object' ? args[0] : null;
        let code = (token ? token.text : args[0]) || '';
        let lang = token ? token.lang : args[1];
        lang = (lang || '').trim().split(/\s+/)[0] || 'text';

        // 拦截 Mermaid 代码块：安全转义并输出标准 pre.mermaid 节点
        if (lang === 'mermaid') {
            return `<pre class="mermaid">${escapeHtml(code.trim())}</pre>\n`;
        }

        code = code.replace(/\n+$/, '');
        const previewableLangs = ['html', 'svg'];
        const canPreview = previewableLangs.includes(lang);

        let highlightedCode = escapeHtml(code);
        if (window.hljs) {
            try {
                highlightedCode = window.hljs.getLanguage(lang) 
                    ? window.hljs.highlight(code, { language: lang }).value 
                    : window.hljs.highlightAuto(code).value;
            } catch (err) {
                console.warn('代码高亮异常:', err);
            }
        }

        const lines = code.split('\n');
        const isLong = lines.length > 10;
        const lineNumbersHTML = `<div class="line-numbers">${lines.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>`;

        return `
    <div class="code-block-wrapper" data-lang="${lang}">
        <div class="code-header">
            <span class="lang-name">${lang}</span>
            <div class="code-actions">
                ${canPreview ? `
                <button class="run-btn" aria-label="预览代码" title="预览/取消">
                    <svg class="icon-run" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M8 5v14l11-7z"></path>
                    </svg>
                    <svg class="icon-pause" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="display:none;">
                        <path d="M6 4h4v16H6zm8 0h4v16h-4z"></path>
                    </svg>
                </button>
                ` : ''}
                <button class="copy-btn" aria-label="复制代码">
                    <svg class="icon-copy" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                    </svg>
                    <svg class="icon-check" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="4 12 9 17 20 6"></polyline>
                    </svg>
                </button>
            </div>
        </div>
        <div class="preview-content" style="display:none;"></div>
        <div class="pre-container ${isLong ? 'collapsed' : ''}">
            ${lineNumbersHTML}
            <pre><code class="hljs language-${lang}">${highlightedCode}</code></pre>
            ${isLong ? '<div class="collapse-overlay"></div>' : ''}
        </div>
        ${isLong ? `
        <button class="code-toggle-btn">
            <span class="toggle-text">展开代码</span>
        </button>
        ` : ''}
    </div>`;
    };

    const originalTable = renderer.table;
    renderer.table = function(...args) {
        return `<div class="table-wrapper">${originalTable.apply(this, args)}</div>`;
    };

    renderer.image = function(...args) {
        const token = typeof args[0] === 'object' ? args[0] : null;
        const href = token ? token.href : args[0];
        const title = token ? token.title : args[1];
        const text = token ? token.text : args[2];
        
        let html = `<img src="${href}" alt="${text || ''}" class="md-image" loading="lazy"`;
        if (title) {
            html += ` title="${title}"`;
        }
        html += ` />`;
        return html;
    };

    renderer.paragraph = function(...args) {
        const token = typeof args[0] === 'object' ? args[0] : null;
        let innerHTML = '';
        
        if (token) {
            if (token.tokens && this.parser) {
                innerHTML = this.parser.parseInline(token.tokens);
            } else if (window.marked.parseInline) {
                innerHTML = window.marked.parseInline(token.text);
            } else {
                innerHTML = token.text;
            }
        } else {
            innerHTML = args[0];
        }

        const isBlockImage = /^\s*(?:(?:<a[^>]*>\s*)?<img[^>]+>(?:\s*<\/a>)?\s*)+$/.test(innerHTML);

        if (isBlockImage) {
            return `<p class="md-img-block">${innerHTML}</p>\n`;
        }
        return `<p>${innerHTML}</p>\n`;
    };

    renderer.heading = function(...args) {
        const token = typeof args[0] === 'object' ? args[0] : null;
        let innerHTML = '';
        let depth = 1;
        let rawStr = '';

        if (token) {
            depth = token.depth;
            rawStr = token.raw || token.text;
            if (token.tokens && this.parser) {
                innerHTML = this.parser.parseInline(token.tokens);
            } else if (window.marked.parseInline) {
                innerHTML = window.marked.parseInline(token.text);
            } else {
                innerHTML = token.text;
            }
        } else {
            innerHTML = args[0];
            depth = args[1];
            rawStr = args[2] || innerHTML;
        }

        const id = generateSlug(rawStr);
        const pureText = innerHTML.replace(/<[^>]+>/g, ''); 
        currentToc.push({ level: depth, id, text: pureText });

        return `<h${depth} id="${id}" class="md-heading"><a class="header-anchor" href="#${id}">#</a> ${innerHTML}</h${depth}>`;
    };

    renderer.blockquote = function(...args) {
        const token = typeof args[0] === 'object' ? args[0] : null;
        if (!token) return `<blockquote>${args[0]}</blockquote>`;

        const match = /^\[!(NOTE|TIP|INFO|WARNING|DANGER|IMPORTANT|CAUTION|DETAILS)\]\s*?\n([\s\S]*)/i.exec(token.text);
        
        if (match) {
            const type = match[1].toLowerCase();
            const contentText = match[2];
            const html = window.marked.parse(contentText);
            
            if (type === 'details') {
                return `<details class="md-details"><summary>${type.toUpperCase()}</summary><div class="details-content">${html}</div></details>`;
            }
            return `<div class="admonition admonition-${type}"><div class="admonition-title">${type.toUpperCase()}</div><div class="admonition-content">${html}</div></div>`;
        }
        
        const innerHTML = this.parser ? this.parser.parse(token.tokens) : window.marked.parse(token.text);
        return `<blockquote>\n${innerHTML}\n</blockquote>\n`;
    };

    window.marked.use({
        renderer,
        extensions: [katexExtension, kbdExtension, supSubExtension, containerExtension, emojiExtension]
    });

    window.marked.setOptions({ breaks: true });
    
    isMarkedInitialized = true;
}

// 4. 独立导出的 Mermaid 渲染函数 (供 DOM 挂载完成后在生命周期钩子中显式调用)
export async function renderMermaidDiagrams(container = document) {
    if (typeof window === 'undefined' || !window.mermaid) return;

    try {
        if (!window.__mermaidInitialized) {
            window.mermaid.initialize({
                startOnLoad: false,
                theme: 'default',
                securityLevel: 'loose'
            });
            window.__mermaidInitialized = true;
        }

        const targets = Array.from(container.querySelectorAll('.mermaid:not([data-processed="true"])'));
        if (targets.length > 0) {
            await window.mermaid.run({ nodes: targets });
        }
    } catch (mermaidErr) {
        console.error("Mermaid 图表渲染异常:", mermaidErr);
    }
}

// 5. 对外导出的 Markdown 解析函数
export function renderMarkdown(markdownText) {
    if (!markdownText) return "";
    if (typeof window === 'undefined' || !window.marked) {
        return "<p>环境未就绪或 Marked 库未加载</p>";
    }

    try {
        if (!isMarkedInitialized) initMarked();

        slugSeen = {}; 
        currentToc = []; 

        let noteIndex = 1;
        const footNotesList = [];
        let processedText = markdownText.replace(/\[\^([^\]]+)\](?!\:)/g, (match, id) => {
            const curIndex = noteIndex++;
            return `<sup class="footnote-ref"><a href="#fn-${id}">[${curIndex}]</a></sup>`;
        });
        processedText = processedText.replace(/^\[\^([^\]]+)\]\:\s*(.+)$/gm, (match, id, text) => {
            footNotesList.push(`<li id="fn-${id}">${text} <a href="#fn-${id}">↩</a></li>`);
            return '';
        });

        // 核心渲染 HTML
        let html = window.marked.parse(processedText);

        if (footNotesList.length > 0) {
            html += `<div class="footnotes"><hr><ol>${footNotesList.join('\n')}</ol></div>`;
        }

        if (html.includes('[TOC]')) {
            let tocHTML = '<div class="md-toc"><div class="toc-title">目录</div><ul>';
            currentToc.forEach(item => {
                tocHTML += `<li class="toc-level-${item.level}"><a href="#${item.id}">${item.text}</a></li>`;
            });
            tocHTML += '</ul></div>';
            html = html.replace(/<p>\[TOC\]<\/p>/ig, tocHTML); 
        }

        // 兜底渲染逻辑
        if (typeof window !== 'undefined' && window.mermaid) {
            setTimeout(() => {
                renderMermaidDiagrams();
            }, 50);
        }

        return html;

    } catch (err) {
        console.error("Markdown 解析引擎运行时崩溃:", err);
        return `<p style="color:red;">渲染文章时发生内部错误: ${err.message}</p>`;
    }
}
