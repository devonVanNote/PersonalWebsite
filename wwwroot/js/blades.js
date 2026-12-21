// Mouse wheel moves between dashboard blades (desktop only).
//
// - Panel content fits: the wheel switches blades straight away.
// - Panel content scrolls: the wheel scrolls it. Reaching the top or bottom shows a tip,
//   and the next separate scroll gesture in that direction switches blades. Momentum from
//   the gesture that reached the edge doesn't count.
(function () {
    const desktop = window.matchMedia('(min-width: 901px)');
    const threshold = 40;    // accumulated delta needed, so trackpads don't fire on tiny moves
    const cooldown = 650;    // ms; one switch per gesture, roughly the blade slide time
    const gestureGap = 300;  // ms without wheel events that ends a gesture

    let accumulated = 0;
    let lockedUntil = 0;
    let lastWheel = 0;

    // Edge state for scrollable panels
    let armedDir = 0;        // +1 bottom, -1 top, 0 not armed
    let armedBody = null;
    let waitingForGap = false;
    let tip = null;

    function blades() {
        return Array.from(document.querySelectorAll('.blades .blade'));
    }

    function neighbour(dir) {
        const list = blades();
        const current = list.findIndex(b => b.classList.contains('active'));
        const next = current + dir;
        return current < 0 || next < 0 || next >= list.length ? null : list[next];
    }

    function switchBlade(dir) {
        const target = neighbour(dir);
        if (!target) return;
        lockedUntil = Date.now() + cooldown;
        disarm();
        target.click();   // Blazor intercepts the link and navigates in place
    }

    function scrollingBody(target) {
        const body = target instanceof Element ? target.closest('.panel-body') : null;
        return body !== null && body.scrollHeight > body.clientHeight + 1 ? body : null;
    }

    function atEdge(body, dir) {
        return dir > 0
            ? body.scrollTop + body.clientHeight >= body.scrollHeight - 1
            : body.scrollTop <= 0;
    }

    // ---- Tip ------------------------------------------------------------------

    function showTip(dir, label) {
        if (!tip) {
            tip = document.createElement('div');
            tip.className = 'blade-tip';
            tip.setAttribute('role', 'status');
            document.body.appendChild(tip);
        }

        tip.textContent = `Scroll ${dir > 0 ? 'down' : 'up'} again to switch to ${label}`;
        tip.dataset.dir = dir > 0 ? 'down' : 'up';

        // Sit just inside the panel, above the footer band or below the header band
        const panel = document.querySelector('.panel').getBoundingClientRect();
        tip.style.left = `${panel.left + panel.width / 2}px`;
        if (dir > 0) {
            const footer = document.querySelector('.panel-footer').getBoundingClientRect();
            tip.style.top = '';
            tip.style.bottom = `${window.innerHeight - footer.top + 14}px`;
        } else {
            const header = document.querySelector('.panel-header').getBoundingClientRect();
            tip.style.bottom = '';
            tip.style.top = `${header.bottom + 14}px`;
        }

        requestAnimationFrame(() => tip.classList.add('visible'));
    }

    function hideTip() {
        if (tip) tip.classList.remove('visible');
    }

    function arm(dir, body) {
        const target = neighbour(dir);
        if (!target) { disarm(); return; }
        armedDir = dir;
        armedBody = body;
        waitingForGap = true;
        accumulated = 0;
        showTip(dir, target.textContent.trim());
    }

    function disarm() {
        armedDir = 0;
        armedBody = null;
        waitingForGap = false;
        hideTip();
    }

    // ---- Wheel ----------------------------------------------------------------

    window.addEventListener('wheel', function (e) {
        if (!desktop.matches || e.ctrlKey) return;

        const now = Date.now();
        const gap = now - lastWheel;
        lastWheel = now;

        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta === 0) return;
        const dir = delta > 0 ? 1 : -1;

        if (now < lockedUntil) { accumulated = 0; return; }

        const body = scrollingBody(e.target);

        if (body) {
            if (!atEdge(body, dir)) { if (armedDir) disarm(); return; }

            if (armedDir !== dir || armedBody !== body) { arm(dir, body); return; }

            // Armed: ignore the rest of the gesture that reached the edge
            if (waitingForGap) {
                if (gap < gestureGap) return;
                waitingForGap = false;
                accumulated = 0;
            }

            accumulated += delta;
            if (Math.abs(accumulated) >= threshold) { accumulated = 0; switchBlade(dir); }
            return;
        }

        // Content fits (or pointer is over blades/background): switch directly
        if (armedDir) disarm();
        accumulated += delta;
        if (Math.abs(accumulated) < threshold) return;
        const d = accumulated > 0 ? 1 : -1;
        accumulated = 0;
        switchBlade(d);
    }, { passive: true });

    // Scrolling away from the edge by any means (scrollbar, keys) cancels the tip
    document.addEventListener('scroll', function (e) {
        if (armedDir && e.target === armedBody && !atEdge(armedBody, armedDir)) disarm();
    }, true);

    // Leaving the page another way cancels it too
    document.addEventListener('click', function (e) {
        if (armedDir && e.target instanceof Element && e.target.closest('a')) disarm();
    }, true);
    window.addEventListener('popstate', disarm);
    window.addEventListener('resize', disarm);
})();
