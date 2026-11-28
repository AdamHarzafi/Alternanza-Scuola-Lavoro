(function () {
    'use strict';
    const scroll = document.getElementById('message-scroll'), list = document.getElementById('message-list');
    if (!scroll || !list) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const colors = new WeakMap(), motions = new Map(), observedRows = new Set(), visibleRows = new Set();
    let frame = 0, disposed = false, rowsDirty = true;
    const clamp = value => Math.max(0, Math.min(1, value));
    function rgb(value, fallback) {
        const hex = /^#([a-f\d]{6})$/i.exec(value.trim());
        if (hex) return [0,2,4].map(index => parseInt(hex[1].slice(index,index+2),16));
        const match = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(value);
        return match ? match.slice(1,4).map(Number) : fallback;
    }
    function update() {
        frame = 0;
        if (disposed || document.hidden || !scroll.getClientRects().length) return;
        if (rowsDirty) {
            rowsDirty = false;
            const live = new Set(list.querySelectorAll('.message-row.own'));
            for (const row of observedRows) if (!live.has(row)) {intersections.unobserve(row);observedRows.delete(row);visibleRows.delete(row);}
            for (const row of live) if (!observedRows.has(row)) {observedRows.add(row);intersections.observe(row);}
        }
        const bounds = scroll.getBoundingClientRect(), visual = window.visualViewport;
        const visibleTop = Math.max(bounds.top, visual?.offsetTop || 0);
        const visibleBottom = Math.min(bounds.bottom, (visual?.offsetTop || 0) + (visual?.height || window.innerHeight));
        if (visibleBottom <= visibleTop) return;
        const style = getComputedStyle(scroll);
        const top = rgb(style.getPropertyValue('--message-blue-top'),[29,152,232]);
        const bottom = rgb(style.getPropertyValue('--message-blue-bottom'),[0,138,255]);
        const pending = [];
        for (const row of visibleRows) {
            if (!row.isConnected) continue;
            for (const bubble of row.querySelectorAll('.message-bubble')) {
                if (bubble.querySelector(':scope > .message-image,:scope > .message-video,:scope > .message-document,:scope > .message-audio')) continue;
                const box = bubble.getBoundingClientRect();
                const ratio = clamp((box.top + box.height / 2 - visibleTop) / (visibleBottom - visibleTop));
                const color = 'rgb(' + top.map((channel,index) => Math.round(channel + (bottom[index] - channel) * ratio)).join(',') + ')';
                if (colors.get(bubble) !== color) pending.push([bubble,color]);
            }
        }
        // Geometry reads finish before any style writes; idle chats schedule no frames.
        for (const [bubble,color] of pending) {
            bubble.style.setProperty('--message-own-blue',color);
            colors.set(bubble,color);
        }
    }
    function refresh() {
        if (!disposed && !frame && !document.hidden) frame = requestAnimationFrame(update);
    }
    async function animatePanel(element, entering = true, anchor) {
        const previous = motions.get(element); previous?.cancel(); motions.delete(element);
        if (!element?.isConnected || reduced.matches || !element.animate) return true;
        const target = element.getBoundingClientRect(), origin = anchor?.getBoundingClientRect();
        if (!target.width || !target.height) return true;
        const dx = origin ? origin.left + origin.width / 2 - target.left - target.width / 2 : 0;
        const dy = origin ? origin.top + origin.height / 2 - target.top - target.height / 2 : -10;
        const sx = origin ? Math.max(.1,Math.min(1,origin.width / target.width)) : .96;
        const sy = origin ? Math.max(.1,Math.min(1,origin.height / target.height)) : .96;
        const frames = [
            {opacity:0,transformOrigin:'50% 50%',transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`,filter:'blur(2px)',borderRadius:'40px'},
            {opacity:1,transformOrigin:'50% 50%',transform:'translate(0,0) scale(1,1)',filter:'blur(0)',borderRadius:'28px'}
        ];
        const animation = element.animate(entering ? frames : [...frames].reverse(),{
            duration:entering ? 330 : 230,
            easing:entering ? 'cubic-bezier(.2,.8,.2,1)' : 'cubic-bezier(.4,0,.2,1)'
        });
        motions.set(element,animation);
        let completed = true;
        await animation.finished.catch(() => {completed=false;});
        if (motions.get(element) === animation) motions.delete(element);
        return completed;
    }
    const intersections = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting) visibleRows.add(entry.target);
            else visibleRows.delete(entry.target);
        }
        refresh();
    },{root:scroll,rootMargin:'80px'});
    const observer = new MutationObserver(() => {rowsDirty=true;refresh();});
    observer.observe(list,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
    const resize = new ResizeObserver(refresh);
    resize.observe(scroll); resize.observe(list);
    scroll.addEventListener('scroll',refresh,{passive:true});
    window.addEventListener('resize',refresh);
    window.visualViewport?.addEventListener('resize',refresh);
    window.visualViewport?.addEventListener('scroll',refresh);
    const visibility = () => {
        if (document.hidden) { cancelAnimationFrame(frame); frame=0; }
        else refresh();
    };
    const motionPreference = () => {if(reduced.matches){for(const animation of motions.values())animation.cancel();motions.clear();}};
    document.addEventListener('visibilitychange',visibility);
    reduced.addEventListener('change',motionPreference);
    function destroy() {
        disposed=true;cancelAnimationFrame(frame);frame=0;
        observer.disconnect();resize.disconnect();intersections.disconnect();observedRows.clear();visibleRows.clear();
        scroll.removeEventListener('scroll',refresh);window.removeEventListener('resize',refresh);
        window.visualViewport?.removeEventListener('resize',refresh);window.visualViewport?.removeEventListener('scroll',refresh);
        document.removeEventListener('visibilitychange',visibility);reduced.removeEventListener('change',motionPreference);
        for(const animation of motions.values())animation.cancel();motions.clear();
    }
    window.HarzafiMessageGlass = {refresh,animatePanel,destroy};
    refresh();
})();
