(function () {
    // ==================== 1. 状态条更新函数 ====================
    window.updateStatus = function (type, currentVal, maxVal, textStr) {
        const valEl = document.querySelector('.' + type + '-value');
        const barEl = document.querySelector('.' + type + '-bar');
        
        if (valEl && textStr) {
            valEl.innerHTML = textStr;
            valEl.classList.remove('placeholder');
        }
        
        if (barEl) {
            if (barEl.classList.contains('placeholder-bar')) {
                barEl.style.width = '0%';
                barEl.classList.remove('placeholder-bar');
            }
            void barEl.offsetWidth; // 触发重绘
            barEl.style.transition = 'width 0.5s cubic-bezier(0.25, 1, 0.3, 1)';
            barEl.style.width = maxVal > 0 ? Math.min(100, Math.max(0, (currentVal / maxVal) * 100)) + '%' : '0%';
        }
    };

    // ==================== 2. Kuma 监控看板配置与渲染 ====================
    const MAX_BEATS = 24;
    // 预设默认名称，应对后端剔除 name 后的降级显示
    const defaultMonitorNames = {
        "0": "服务器",
        "1": "API",
        "2": "代理"
    };

    const monitorsState = {
        "0": { name: "服务器", queue: Array(MAX_BEATS).fill(-1), lastPing: '--', isUp: false },
        "1": { name: "API", queue: Array(MAX_BEATS).fill(-1), lastPing: '--', isUp: false },
        "2": { name: "代理", queue: Array(MAX_BEATS).fill(-1), lastPing: '--', isUp: false }
    };
    let firstDataReceived = false;

    // 原地更新 DOM 函数（保留悬停状态）
    function renderAllMonitors(isFirstAnim = false) {
        const container = document.getElementById('kuma-monitors-container');
        if (!container) return;
        
        Object.keys(monitorsState).forEach(id => {
            const monitor = monitorsState[id];
            const name = monitor.name || `设备 (${id})`;
            
            // 24h 可用率计算
            let uptimePercent = '--';
            if (firstDataReceived) {
                const upCount = monitor.queue.filter(s => s === 0 || s === 1 || s === 2).length;
                uptimePercent = ((upCount / MAX_BEATS) * 100).toFixed(1) + '%';
            }
            
            const statusText = firstDataReceived ? (monitor.isUp ? '正常' : '断开') : '未知';
            const statusClass = firstDataReceived ? (monitor.isUp ? 'status-up' : 'status-down') : 'status-unknown';
            
            // 查找是否已存在卡片 DOM
            let cardEl = container.querySelector(`.kuma-monitor[data-id="${id}"]`);
            if (!cardEl) {
                // 首次加载：构建基础 DOM 结构
                cardEl = document.createElement('div');
                cardEl.className = 'kuma-monitor';
                cardEl.setAttribute('data-id', id);
                
                let beatsHtml = monitor.queue.map((status, index) => {
                    return `<span class="kuma-beat state-empty" data-index="${index}"></span>`;
                }).join('');
                
                cardEl.innerHTML = `
                    <div class="kuma-header">
                        <span class="kuma-name">${name}</span>
                        <span class="kuma-status ${statusClass}">${statusText}</span>
                    </div>
                    <div class="kuma-beats">${beatsHtml}</div>
                    <div class="kuma-footer">
                        <span class="kuma-hint kuma-uptime">24h 可用率: ${uptimePercent}</span>
                        <span class="kuma-hint kuma-ping">当前延迟: ${firstDataReceived ? monitor.lastPing : '--'}</span>
                    </div>
                `;
                container.appendChild(cardEl);
            }
            
            // 仅更新 DOM 节点文本，避免刷新破环 :hover
            const statusEl = cardEl.querySelector('.kuma-status');
            if (statusEl) {
                statusEl.className = `kuma-status ${statusClass} ${isFirstAnim ? 'status-blur-anim' : ''}`;
                statusEl.textContent = statusText;
            }
            const uptimeEl = cardEl.querySelector('.kuma-uptime');
            if (uptimeEl) uptimeEl.textContent = `24h 可用率: ${uptimePercent}`;
            const pingEl = cardEl.querySelector('.kuma-ping');
            if (pingEl) pingEl.textContent = `当前延迟: ${firstDataReceived ? monitor.lastPing : '--'}`;
            
            // 更新 24 个方块状态
            const beatEls = cardEl.querySelectorAll('.kuma-beat');
            monitor.queue.forEach((status, index) => {
                const beat = beatEls[index];
                if (beat) {
                    let stateClass = status === -1 ? 'state-empty' : `state-${status}`;
                    beat.className = `kuma-beat ${stateClass} visible`;
                    const hoursAgo = MAX_BEATS - 1 - index;
                    const timeText = hoursAgo === 0 ? '当前' : `${hoursAgo}小时前`;
                    const levelTexts = {
                        '-1': '暂无数据',
                        '0': '正常 (<=500ms)',
                        '1': '较高延迟 (>500ms)',
                        '2': '高延迟 (>700ms)',
                        '3': '断开 / 超时'
                    };
                    beat.setAttribute('title', `${timeText}: ${levelTexts[status] || '未知'}`);
                }
            });
        });

        // 追加“查看更多”卡片
        let moreCard = container.querySelector('.kuma-more-card');
        if (!moreCard) {
            moreCard = document.createElement('a');
            moreCard.className = 'kuma-monitor kuma-more-card';
            moreCard.href = 'https://status.geuo.org/status/e';
            moreCard.target = '_blank';
            moreCard.style.cssText = 'text-decoration: none; color: inherit; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; cursor: pointer;';
            moreCard.innerHTML = `
                <div class="kuma-header" style="justify-content: flex-start; width: 100%; border: none;">
                    <span class="kuma-name" style="font-weight: 600;">查看更多状态 &rarr;</span>
                </div>
                <div class="kuma-footer" style="justify-content: flex-start; margin-top: 6px; width: 100%;">
                    <span class="kuma-hint">点击前往：https://status.geuo.org/status/e</span>
                </div>
            `;
            container.appendChild(moreCard);
        } else if (container.lastElementChild !== moreCard) {
            container.appendChild(moreCard);
        }
    }

    // 处理后端 stt 节点列表
    function handleIncomingTargetPing(pingData) {
        const id = String(pingData.id);
        if (id === 'pc') return; // 屏蔽 Geuo_PC
        
        if (!monitorsState[id]) {
            monitorsState[id] = { 
                name: defaultMonitorNames[id] || `设备 (${id})`, 
                queue: Array(MAX_BEATS).fill(-1), 
                lastPing: '--', 
                isUp: false 
            };
        }
        
        monitorsState[id].isUp = pingData.status === 1;
        monitorsState[id].lastPing = typeof pingData.ms === 'number' ? `${pingData.ms.toFixed(1)} ms` : '--';
        
        if (Array.isArray(pingData.history) && pingData.history.length > 0) {
            monitorsState[id].queue = pingData.history;
        }
    }

    // 初始化渲染 DOM 结构
    renderAllMonitors();

    // ==================== 3. 注册全局 WebSocket 数据监听 ====================
    window.wsListeners = [function (data) {
        if (!data) return;

        // 收到断线广播时，触发断网显示
        if (data.type === '_ws_disconnect') {
            Object.keys(monitorsState).forEach(id => {
                monitorsState[id].isUp = false;
                monitorsState[id].lastPing = '--';
            });
            renderAllMonitors();
            return; 
        }

        // 1. CPU（纯数字，如 1.5）
        if (typeof data.cpu === 'number') {
            updateStatus('cpu', data.cpu, 100, `${data.cpu.toFixed(1)}%`);
        }
        
        // 2. 内存（纯数字已用 GB，如 2.5）
        if (typeof data.mem === 'number') {
            updateStatus('mem', data.mem, 32.0, `${data.mem.toFixed(1)} GB / 32.0 GB`);
        }
        
        // 3. 网络（纯数字 Mbps，自动转换 Kbps/Mbps 显示）
        if (data.net && typeof data.net.up === 'number' && typeof data.net.down === 'number') {
            let up = data.net.up, down = data.net.down;
            let upText = up < 1.0 ? `${(up * 1024).toFixed(0)} Kbps` : `${up.toFixed(1)} Mbps`;
            let downText = down < 1.0 ? `${(down * 1024).toFixed(0)} Kbps` : `${down.toFixed(1)} Mbps`;
            updateStatus('net', up + down, 100.0, `↑ ${upText} | ↓ ${downText}`);
        }
        
        // 4. 在线人数
        if (typeof data.onl === 'number') {
            updateStatus('sys', data.onl, 100, `${data.onl} 人`);
        }
        
        // 5. 运行时间（纯秒数，前端计算天/时/分）
        if (typeof data.upt === 'number') {
            const uptimeEl = document.querySelector('.uptime-value');
            if (uptimeEl) {
                let days = Math.floor(data.upt / 86400);
                let hours = String(Math.floor((data.upt % 86400) / 3600)).padStart(2, '0');
                let mins = String(Math.floor((data.upt % 3600) / 60)).padStart(2, '0');
                uptimeEl.innerText = `${days}天 ${hours}时 ${mins}分`;
                uptimeEl.classList.remove('placeholder');
            }
        }
        
        // 6. 服务探测列表 (对应后端的 stt 数组)
        if (Array.isArray(data.stt)) {
            let isFirst = !firstDataReceived;
            firstDataReceived = true;
            data.stt.forEach(handleIncomingTargetPing);
            renderAllMonitors(isFirst);
        }
    }];

})();
