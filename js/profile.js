(function () {

    const reviewRow = document.querySelector('.review-row');
    if (reviewRow) {
        reviewRow.addEventListener('click', function (e) {
            e.stopPropagation();
            this.classList.toggle('active-tooltip');
        });
        document.addEventListener('click', function (e) {
            if (!reviewRow.contains(e.target)) {
                reviewRow.classList.remove('active-tooltip');
            }
        });
    }

    // 选中页面上所有的可展开卡片
const moreBoxes = document.querySelectorAll('.more-box');

if (moreBoxes.length > 0) {
    moreBoxes.forEach(box => {
        box.addEventListener('click', function (e) {
            // 如果点击的是内部的超链接，不执行展开/收起，直接跳转
            if (e.target.tagName.toLowerCase() === 'a') return;

            // 如果当前已经展开，则收起
            if (this.classList.contains('expanded')) {
                this.classList.remove('expanded');
            } else {
                // 可选功能：如果你希望点开一个时，自动收起其他所有卡片，取消下面这段注释：
                /*
                moreBoxes.forEach(otherBox => {
                    if (otherBox !== this && otherBox.classList.contains('expanded')) {
                        otherBox.classList.remove('expanded');
                    }
                });
                */

                // 核心：动态获取内容的真实高度
                const backContent = this.querySelector('.more-back');
                if (backContent) {
                    // scrollHeight 能获取到子元素被隐藏的实际整体高度
                    // +2 是为了补偿容器 border 上下各 1px 的高度差
                    const contentHeight = backContent.scrollHeight + 16; 
                    
                    // 将计算好的高度写入这个卡片的独立 CSS 变量中
                    this.style.setProperty('--dynamic-height', `${contentHeight}px`);
                }
                
                // 添加类名，触发 CSS transition 动画
                this.classList.add('expanded');
            }
        });
    });

    // 全局点击监听：点击卡片外部时，收起所有展开的卡片
    document.addEventListener('click', function (event) {
        moreBoxes.forEach(box => {
            // 判断点击目标是否在当前卡片外部 且 卡片处于展开状态
            if (!box.contains(event.target) && box.classList.contains('expanded')) {
                box.classList.remove('expanded');
            }
        });
    });
}

})();
