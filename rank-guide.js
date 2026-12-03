const guide = document.querySelector("#rank-guide");
const close = guide.querySelector(".rank-guide-close");
const icons = guide.querySelector(".rank-guide-icons");
const list = guide.querySelector(".rank-guide-list");
const rows = new Map([...list.querySelectorAll("tr[data-rank]")].map((row) => [row.dataset.rank, row]));
let selected;
let mouseDrag;
let skipClick = false;

function updateOverflow() {
    icons.toggleAttribute("data-scrollable", icons.scrollWidth > icons.clientWidth);
}

new ResizeObserver(updateOverflow).observe(icons);
updateOverflow();

icons.addEventListener("pointerdown", (event) => {
    skipClick = false;
    if (event.pointerType !== "mouse" || event.button !== 0 || !icons.hasAttribute("data-scrollable")) return;
    mouseDrag = { id: event.pointerId, x: event.clientX, left: icons.scrollLeft };
});

window.addEventListener("pointermove", (event) => {
    if (!mouseDrag || event.pointerId !== mouseDrag.id) return;
    const shift = event.clientX - mouseDrag.x;
    if (!skipClick && Math.abs(shift) < 5) return;
    if (!skipClick) {
        skipClick = true;
        icons.setPointerCapture(event.pointerId);
        icons.setAttribute("data-dragging", "");
    }
    icons.scrollLeft = mouseDrag.left - shift;
});

function endDrag(event) {
    if (!mouseDrag || event.pointerId !== mouseDrag.id) return;
    mouseDrag = undefined;
    icons.removeAttribute("data-dragging");
}

window.addEventListener("pointerup", endDrag);
window.addEventListener("pointercancel", endDrag);
icons.addEventListener("lostpointercapture", endDrag);

function setOpen(open) {
    list.hidden = !open;
    close.hidden = !open;
}

function closeList() {
    setOpen(false);
    selected?.button.focus({ preventScroll: true });
}

close.addEventListener("click", closeList);
guide.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !list.hidden) {
        event.preventDefault();
        closeList();
    }
});

icons.addEventListener("click", (event) => {
    if (skipClick && event.detail > 0) {
        event.preventDefault();
        return;
    }
    const button = event.target.closest("button[data-rank]");
    const row = button && rows.get(button.dataset.rank);
    if (!row) return;

    if (selected) {
        selected.button.setAttribute("aria-pressed", "false");
        selected.row.removeAttribute("aria-current");
    }
    selected = { button, row };
    button.setAttribute("aria-pressed", "true");
    row.setAttribute("aria-current", "true");
    setOpen(true);

    // Scroll the results panel only, keeping the icon strip and page in place.
    const panelTop = list.getBoundingClientRect().top;
    const rowTop = row.getBoundingClientRect().top;
    const headingHeight = list.querySelector("thead").offsetHeight;
    const visibleHeight = list.clientHeight - headingHeight;
    list.scrollTop += rowTop - panelTop - headingHeight - (visibleHeight - row.offsetHeight) / 2;
});
