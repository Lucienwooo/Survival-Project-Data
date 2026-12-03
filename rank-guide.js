const guide = document.querySelector("#rank-guide");
const close = guide.querySelector(".rank-guide-close");
const icons = guide.querySelector(".rank-guide-icons");
const list = guide.querySelector(".rank-guide-list");
const rows = new Map([...list.querySelectorAll("tr[data-rank]")].map((row) => [row.dataset.rank, row]));
let selected;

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
