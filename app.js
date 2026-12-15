// 1989/06/04
import { bindPreviewTouch, createKB2Input } from "./character-preview-controls.js?v=9";
import { createPreviewBattle } from "./character-preview-battle.js?v=16";
import { attackTimeline, createPreviewSimulation } from "./character-preview-simulation.js?v=7";
import { canReceive, isSeal, lacksTarget, sealFor } from "./character-preview-skills.js?v=5";
import { MAGIC_DAMAGE_BASE, previewSpell } from "./character-preview-magic.js?v=1";
import { drawSkillEffects } from "./character-preview-skill-fx.js?v=3";
import { equipmentSkills, skillChanceLimit, skillVariantLabel, skillVariants } from "./equipment-skills.js?v=6";
import { commentLanguage, initializeLocalization, siteLanguage, sourceAttribute, sourceText, translate } from "./localization.js?v=18-touch";

const FUNCTIONAL_CARDS_URL = new URL("./data/functional-cards.json", import.meta.url);
const DATA_URL = new URL("./data/cards.json?v=20261213-03", import.meta.url);
const PET_CATALOG_URL = new URL("./data/pet-effects.json?v=20261213-03", import.meta.url);
const LOCAL_BACKUP_DATA_URL = new URL("./data/cards.local-backup.json", import.meta.url);
const ART_BASE_URL = new URL("./images/global_card_images/", import.meta.url);
const CHARACTER_ART_URL = new URL("./images/characters/", import.meta.url);
const DATA_REQUEST_TIMEOUT_MS = 12000;

async function fetchWithTimeout(resource, options = {}, timeoutMs = DATA_REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const externalSignal = options.signal;
    const abortFromCaller = () => controller.abort();
    if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener("abort", abortFromCaller, { once: true });
    }
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(resource, { ...options, signal: controller.signal });
    } finally {
        window.clearTimeout(timeoutId);
        externalSignal?.removeEventListener("abort", abortFromCaller);
    }
}
const CARD_HKD_PRICE_PER_10K = { water: 35, fire: 35, earth: 20, wind: 15 };
const DINGDANG_PRICE = 25;
const DINGDANG_UNIT = 10000000;
const SUPPORT_CONFIG = {
    paypalCheckoutUrl: "https://www.paypal.com/ncp/payment/EZ3B823665D82",
    minimumCents: 99,
    presetCents: [99, 299]
};
const EXCHANGE_RATE_URL = "https://open.er-api.com/v6/latest/TWD";
const EXCHANGE_RATE_CACHE_KEY = "sp-card-exchange-rates-twd";
const FALLBACK_EXCHANGE_RATES = { TWD: 1, HKD: 0.244163, CNY: 0.2094 };
const CURRENCIES = {
    TWD: { label: "台幣", symbol: "NT$" },
    HKD: { label: "港幣", symbol: "HK$" },
    CNY: { label: "人民幣", symbol: "¥" }
};
let exchangeRates = { ...FALLBACK_EXCHANGE_RATES };
let exchangeRateUpdatedAt = "";
let characterStatMaximumsCache = null;
const elementArtwork = [
    ["火", "fire"],
    ["水", "water"],
    ["土", "earth"],
    ["風", "wind"]
];
const effectLabels = {
    max_speed: ["增加最大速度", "減少最大速度"],
    attack_speed: ["增加攻擊速度", "減少攻擊速度"],
    attack_time: ["增加攻擊時間", "減少攻擊時間"],
    attack_wait: ["攻擊等待增加", "攻擊等待減少"],
    attack_damage: ["攻擊傷害增加", "攻擊傷害減少"],
    attack_delay: ["增加擊退幅度", "減少擊退幅度"],
    defense_time: ["增加防禦時間", "減少防禦時間"],
    evasion_time: ["增加閃避時間", "減少閃避時間"],
    mp_consumption: ["增加MP消耗", "減少MP消耗"],
    bp_consumption: ["增加BP消耗", "減少BP消耗"],
    hp_recovery: ["增加HP恢復", "減少HP恢復"],
    bp_recovery: ["增加BP恢復", "減少BP恢復"],
    mp_recovery: ["增加MP恢復", "減少MP恢復"],
    weapon_speed: ["增加武器速度", "減少武器速度"],
    vibration_rate: ["震動率增加", "震動率減少"],
    acceleration: ["增加加速度", "減少加速度"]
};
const effectLabelAliases = {
    "增加攻擊延遲": { key: "attack_delay", increase: true },
    "減少攻擊延遲": { key: "attack_delay", increase: false },
    "攻擊延遲減少": { key: "attack_delay", increase: false },
    "攻擊延遲增加": { key: "attack_delay", increase: true },
    "加速度增加": { key: "acceleration", increase: true },
    "BP消耗減少": { key: "bp_consumption", increase: false }
};

const skillOptionsByType = new Map(Object.entries(equipmentSkills).map(([type, slots]) => [type, slots.map(skillVariants)]));

const cardSkillSelections = new Map();
const characters = [
    { name: "Xyrho", element: "火", hp: 480, mp: 441, bp: 583, melee: [25, 28], ranged: [11, 12], meleeSpeed: 1.37, rangedSpeed: 2.47, turnSpeed: 4, maxSpeed: 3, acceleration: 2 },
    { name: "Shamoo", element: "火", hp: 432, mp: 717, bp: 518, melee: [25, 28], ranged: [27, 29], meleeSpeed: 1.5, rangedSpeed: 1.34, turnSpeed: 3, maxSpeed: 5, acceleration: 3 },
    { name: "Sven", element: "水", hp: 552, mp: 414, bp: 574, melee: [36, 40], ranged: [12, 13], meleeSpeed: 1.25, rangedSpeed: 1.49, turnSpeed: 2, maxSpeed: 1, acceleration: 1 },
    { name: "Cream", element: "水", hp: 456, mp: 552, bp: 453, melee: [24, 26], ranged: [24, 27], meleeSpeed: 1.25, rangedSpeed: 1.56, turnSpeed: 3, maxSpeed: 4, acceleration: 3 },
    { name: "Roland", element: "土", hp: 480, mp: 524, bp: 540, melee: [22, 24], ranged: [12, 12], meleeSpeed: 1.28, rangedSpeed: 1.46, turnSpeed: 1, maxSpeed: 2, acceleration: 2 },
    { name: "Aurelli", element: "風", hp: 456, mp: 414, bp: 496, melee: [22, 24], ranged: [17, 19], meleeSpeed: 2, rangedSpeed: 1.9, turnSpeed: 4, maxSpeed: 3, acceleration: 4 },
    { name: "Hawk", element: "風", hp: 504, mp: 414, bp: 540, melee: [20, 22], meleeHits: 2, ranged: [20, 22], meleeSpeed: 1.39, rangedSpeed: 2.02, turnSpeed: 3, maxSpeed: 3, acceleration: 2 },
    { name: "Hazel", element: "土", hp: 432, mp: 524, bp: 626, melee: [20, 22], ranged: [14, 16], meleeSpeed: 1.23, rangedSpeed: 2.67, turnSpeed: 3, maxSpeed: 4, acceleration: 4.5 },
    { name: "Cara", element: "火", hp: 408, mp: 386, bp: 432, melee: [30, 32], meleeRange: true, ranged: [6, 7], rangedRange: true, meleeSpeed: 1.37, rangedSpeed: 1.57, turnSpeed: 5, maxSpeed: 1, acceleration: 5 },
    { name: "Warren", element: "土", hp: 564, mp: 483, bp: 432, melee: [40, 43], ranged: [8, 9], meleeSpeed: 1.32, rangedSpeed: 2.48, turnSpeed: 1, maxSpeed: 2, acceleration: 1 },
    { name: "Lucy", element: "水", hp: 456, mp: 496, bp: 432, melee: [26, 28], ranged: [23, 25], meleeSpeed: 1.47, rangedSpeed: 1.57, turnSpeed: 3, maxSpeed: 2, acceleration: 4 },
    { name: "Will", element: "風", hp: 396, mp: 601, bp: 561, melee: [32, 35], ranged: [12, 15], meleeSpeed: 1.31, rangedSpeed: 2.43, turnSpeed: 2, maxSpeed: 3, acceleration: 3 }
].map((character, index) => ({ ...character, id: index + 1 }));
let previewPets = [
    ["slime_green", "綠史萊姆", "回復 HP 100，等待 26 秒、持續 4 秒，並回收場地精靈。"],
    ["slime_purple", "紫史萊姆", "回復 MP 88 與 HP 52，等待 25 秒、持續 4 秒，並回收場地精靈。"],
    ["slime_blue", "藍史萊姆", "回復 BP 108、HP 72 與 MP 30，等待 23 秒、持續 3 秒，並回收場地精靈。"],
    ["santa_pet", "聖誕老人", "跟隨主人，出現場地精靈卡時會自動回收。"],
    ["skull_mage", "骷髏法師"], ["goblin_shaman", "哥布林法師"], ["magma_golem", "地獄火魔"],
    ["stone_golem", "石魔"], ["dog", "米格魯"], ["fire_dragon", "火龍"], ["pig", "花豬"],
    ["penguin", "魔法企鵝", "魔法卡的特殊技能發動率增加 10 個百分點。"],
    ["snowman", "雪人"], ["leo", "里歐"], ["leo2", "裁判里歐"]
].map(([art, name, description]) => ({ art, name, description }));
const ROOM_ACTIVATION = {
    magic: { base: 50, max: 100 },
    weapon: { base: 70, max: 110 },
    armor: { base: 70, max: 110 }
};
const comparisonStates = [createComparisonState()];
let syncPrimaryPreviewCharacter;
let invalidatePreviewLoadout;
const searchInput = document.querySelector("#search-input");
const elementFilter = document.querySelector("#filter-element");
const categoryFilter = document.querySelector("#filter-category");
const equipmentLevel = document.querySelector("#equipment-level");
const equipmentFrame = document.querySelector("#equipment-frame");
const skillOneFilter = document.querySelector("#filter-skill-one");
const skillTwoFilter = document.querySelector("#filter-skill-two");
const effectFilters = document.querySelector("#effect-filters");
const effectFilterOptions = document.querySelector("#effect-filter-options");
const effectFilterNote = document.querySelector("#effect-filter-note");
const cardGrid = document.querySelector("#card-grid");
const emptyState = document.querySelector("#empty-state");
const loadStatus = document.querySelector("#load-status");
const visibleCount = document.querySelector("#visible-count");
const comparePanel = document.querySelector("#compare-panel");
const compareToggle = document.querySelector("#toggle-compare");
const simulatorToggle = document.querySelector("#toggle-enhancement-simulator");
const simulatorPanel = document.querySelector("#enhancement-simulator-panel");
const currencyToggle = document.querySelector("#toggle-currency");
const currencyPanel = document.querySelector("#currency-panel");
const catalogView = document.querySelector("#catalog-view");
const cardCatalogPanels = ["pet-cards", "functional-cards"].map((name) => {
    const toggle = document.querySelector("#toggle-" + name);
    return { toggle, panel: document.getElementById(toggle.getAttribute("aria-controls")) };
});
const exchangeRateStatus = document.querySelector("#exchange-rate-status");
const equipmentPickerDialog = document.querySelector("#equipment-picker-dialog");
const equipmentPickerGrid = equipmentPickerDialog.querySelector(".equipment-picker-grid");
const equipmentPickerTitle = document.querySelector("#equipment-picker-dialog-title");
let equipmentPickerAnchor = null;
const comparePanelActions = document.querySelector("#compare-panel-actions");
const addComparePanelButton = document.querySelector("#add-compare-panel");
const clearComparePanelButton = document.querySelector("#clear-compare-panels");
const editorToolbar = document.querySelector("#editor-toolbar");
const adminDialog = document.querySelector("#admin-dialog");
const adminPasswordInput = document.querySelector("#admin-password");
const commentsWidget = document.querySelector("#player-comments-widget");
const walineServer = commentsWidget.dataset.walineServer.trim();
const commentsStatus = document.querySelector("#player-comments-status");
const walineClient = "https://unpkg.com/@waline/client@3.16.2/dist";
const walinePath = "/Survival-Project-Data/player-comments";
const walineDarkSelector = 'html[data-theme="dark"]';
const themeToggle = document.querySelector("#theme-toggle");
const importCardFile = document.querySelector("#import-card-file");
const editorStatus = document.querySelector(".editor-status");
let commentsLoading = false;
let walineInstance;
let nextResourceSelectId = 1;
let editMode = false;
let cards = [];
let abilitySort = { key: "", direction: "asc" };

document.querySelector("#reset-filters").addEventListener("click", resetFilters);
compareToggle.addEventListener("click", handleCompareToggle);
simulatorToggle.addEventListener("click", () => {
    const showSimulator = simulatorPanel.hidden;
    simulatorPanel.hidden = !showSimulator;
    simulatorToggle.setAttribute("aria-expanded", String(showSimulator));
});
currencyToggle.addEventListener("click", toggleCurrencyView);
cardCatalogPanels.forEach(({ toggle, panel }) => {
    toggle.addEventListener("click", () => {
        const openPanel = panel.hidden ? panel : null;
        if (openPanel && !currencyPanel.hidden) toggleCurrencyView();
        showCardCatalog(openPanel);
    });
});
document.querySelectorAll("[data-currency-input], [data-card-price], #dingdang-price").forEach((input) => input.addEventListener("input", updateCurrencyCalculator));
 document.querySelector("#dingdang-price-currency")?.addEventListener("change", updateCurrencyCalculator);
// 1989/06/04
document.addEventListener("contextmenu", (event) => event.preventDefault());
document.addEventListener("click", (event) => {
    document.querySelectorAll(".character-picker-menu:not([hidden])").forEach((menu) => {
        const picker = menu.closest(".character-picker");
        if (!picker.contains(event.target)) closeCharacterPicker(menu.closest(".compare-panel"));
    });
    document.querySelectorAll(".resource-select-control.is-open").forEach((control) => {
        if (!control.contains(event.target)) closeResourceSelect(control);
    });
    if (equipmentPickerDialog.open
        && !equipmentPickerDialog.contains(event.target)
        && !equipmentPickerAnchor?.contains(event.target)) closeEquipmentPicker();
});
document.querySelector("#close-equipment-picker").addEventListener("click", closeEquipmentPicker);
window.addEventListener("resize", repositionOpenEquipmentPicker);
window.addEventListener("scroll", repositionOpenEquipmentPicker, true);
addComparePanelButton.addEventListener("click", addComparisonPanel);
clearComparePanelButton.addEventListener("click", clearAdditionalComparisonPanel);
themeToggle.addEventListener("click", () => {
    const nextTheme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    setTheme(nextTheme, true);
});
const sponsorDialog = document.querySelector("#sponsor-dialog");
const dataVersionDialog = document.querySelector("#data-version-dialog");
document.querySelector("#open-data-version").addEventListener("click", () => dataVersionDialog.showModal());
document.querySelector("#close-data-version").addEventListener("click", () => dataVersionDialog.close());
void loadPetCatalog();
const supportAmountOptions = document.querySelector("#support-amount-options");
const supportCustomButton = document.querySelector("#support-custom-button");
const supportCustomField = document.querySelector("#support-custom-field");
const supportCustomInput = document.querySelector("#support-custom-amount");
const supportSelectedAmount = document.querySelector("#support-amount-value");
const supportStatus = document.querySelector("#support-status");
const supportPaypalLink = document.querySelector("#support-paypal-link");
document.querySelector("#open-sponsor").addEventListener("click", () => sponsorDialog.showModal());
document.querySelector("#close-sponsor").addEventListener("click", () => sponsorDialog.close());
initializeSupportPayment();
const visitCounter = document.querySelector("#visit-counter");
const visitCounterFallback = document.querySelector("#visit-counter-fallback");
visitCounter.addEventListener("error", () => {
    visitCounter.hidden = true;
    visitCounterFallback.textContent = "造訪統計暫不可用";
    visitCounterFallback.hidden = false;
}, { once: true });
visitCounter.addEventListener("load", () => { visitCounterFallback.hidden = true; }, { once: true });
loadVisitCounter();
searchInput.addEventListener("input", renderCards);
elementFilter.addEventListener("change", renderCards);
categoryFilter.addEventListener("change", () => {
    renderSpecialSkillFilters();
    renderCards();
});
skillOneFilter.addEventListener("change", renderCards);
skillTwoFilter.addEventListener("change", renderCards);
function showEquipmentFrame() {
    document.documentElement.dataset.equipmentFrame = equipmentFrame.value;
}
equipmentFrame.addEventListener("change", showEquipmentFrame);
showEquipmentFrame();
equipmentLevel.addEventListener("change", () => {
    updateEffectFilterState();
    renderSpecialSkillFilters();
    renderCards();
    renderCompareSlots();
});
document.querySelector("#admin-entry").addEventListener("click", () => {
    adminDialog.showModal();
    adminPasswordInput.focus();
});
document.querySelector("#close-admin-dialog").addEventListener("click", () => adminDialog.close());
document.querySelector("#admin-form").addEventListener("submit", loginAdmin);
document.querySelector("#save-all-edits").addEventListener("click", saveAllCardEdits);
document.querySelector("#export-card-data").addEventListener("click", exportCardData);
document.querySelector("#import-card-data").addEventListener("click", () => importCardFile.click());
importCardFile.addEventListener("change", () => {
    const [file] = importCardFile.files;
    if (file) importCardData(file);
    importCardFile.value = "";
});
document.querySelector("#exit-edit-mode").addEventListener("click", exitEditMode);
document.querySelector("#open-feedback").addEventListener("click", loadPlayerComments);

renderEffectFilters();
initializeComparisonPanel(comparePanel, 0);
renderCompareSlots();
setTheme(getSavedTheme());
selectCharacter(1, 0);
initializeEnhancementCharacterPreview();
updateComparePanelActions();
updateEffectFilterState();
initializeResourceTextColors();
updateCurrencyCalculator();
loadExchangeRates();

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        if (equipmentPickerDialog.open) closeEquipmentPicker();
        document.querySelectorAll(".character-picker-menu:not([hidden])").forEach((menu) => closeCharacterPicker(menu.closest(".compare-panel")));
        const openSelect = document.querySelector(".resource-select-control.is-open");
        if (openSelect) {
            const focusedInside = openSelect.contains(document.activeElement);
            closeResourceSelect(openSelect);
            if (focusedInside) openSelect.querySelector(".resource-select-trigger").focus();
        }
    }
    if (event.key === "/" && !sponsorDialog.open && !isTextEntry(event.target)) {
        event.preventDefault();
        searchInput.focus();
    }
});

sponsorDialog.addEventListener("click", (event) => {
    if (event.target === sponsorDialog) sponsorDialog.close();
});

const catalogReady = loadCatalog();
loadFunctionalCards();
initializeLocalization(() => {
    walineInstance?.update({ lang: commentLanguage(), path: walinePath, dark: walineDarkSelector });
    formatWalineRegions();
    if (!walineServer) syncGiscusTheme(document.documentElement.dataset.theme);
    renderSpecialSkillFilters();
    renderCards();
});
initializePlayerComments(catalogReady);

async function loadFunctionalCards() {
    const status = document.querySelector("#functional-cards-status");
    const groupsContainer = document.querySelector("#functional-cards-groups");

    try {
        const response = await fetchWithTimeout(FUNCTIONAL_CARDS_URL);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const groups = await response.json();
        document.querySelector("#stat-functional-cards").textContent = groups.reduce((count, group) => count + group.cards.length, 0);

        renderCardGroups(groupsContainer, groups, (card) => {
            const image = document.createElement("img");
            image.src = new URL(card.art, ART_BASE_URL).href;
            return image;
        });
        status.hidden = true;
    } catch (error) {
        console.error("Unable to load functional cards:", error);
        status.dataset.state = "error";
        status.textContent = "無法讀取功能卡資料";
    }
}
function renderCardGroups(container, groups, createImage) {
    const sections = groups.map(({ heading, cards }) => {
        const section = document.createElement("section");
        const title = document.createElement("h3");
        title.textContent = heading;
        const grid = document.createElement("ul");
        grid.className = "functional-card-grid";

        for (const card of cards) {
            const entry = document.createElement("li");
            const image = createImage(card);
            image.alt = "";
            image.loading = "lazy";
            image.width = 50;
            image.height = 93;
            const details = document.createElement("div");
            const name = document.createElement("h4");
            name.textContent = card.name;
            const description = document.createElement("p");
            description.textContent = card.description;
            details.append(name, description);
            entry.append(image, details);
            grid.append(entry);
        }

        section.append(title, grid);
        return section;
    });
    container.replaceChildren(...sections);
}

function showCardCatalog(openPanel) {
    cardCatalogPanels.forEach(({ toggle, panel }) => {
        const isOpen = panel === openPanel;
        panel.hidden = !isOpen;
        toggle.setAttribute("aria-expanded", String(isOpen));
    });
}

function initializeSupportPayment() {
    const formatAmount = (cents) => "USD$" + (cents / 100).toFixed(2);
    const presetButtons = SUPPORT_CONFIG.presetCents.map((amount) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "support-amount-btn";
        button.textContent = formatAmount(amount);
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => selectSupportAmount(button));
        supportAmountOptions.insertBefore(button, supportCustomButton);
        return button;
    });
    let selectedPreset = null;
    let useCustomAmount = false;

    function selectSupportAmount(button, custom = false) {
        selectedPreset = custom ? null : button;
        useCustomAmount = custom;
        [...presetButtons, supportCustomButton].forEach((option) => {
            option.setAttribute("aria-pressed", String(option === button));
        });
        supportCustomField.hidden = !custom;
        supportCustomInput.setAttribute("aria-required", String(custom));
        if (custom) supportCustomInput.focus();
        updateSupportPaymentState();
    }

    function updateSupportPaymentState(showInputError = false) {
        const raw = supportCustomInput.value.trim();
        const parts = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
        const amount = useCustomAmount
            ? (parts ? Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0")) : NaN)
            : SUPPORT_CONFIG.presetCents[presetButtons.indexOf(selectedPreset)];
        const valid = Number.isSafeInteger(amount) && amount >= SUPPORT_CONFIG.minimumCents;
        supportSelectedAmount.textContent = valid ? formatAmount(amount) : "尚未輸入";
        supportCustomInput.setAttribute("aria-invalid", String(showInputError && !valid && Boolean(raw)));
        let amountError = "";
        if (showInputError && !valid) {
            if (!raw) amountError = "請輸入贊助金額";
            else if (!parts) amountError = "請輸入美元金額，最多兩位小數。";
            else amountError = "最低贊助金額為 USD$0.99。";
        }

        let paypalCheckoutUrl = "";
        try {
            const parsedCheckoutUrl = new URL(SUPPORT_CONFIG.paypalCheckoutUrl);
            if (parsedCheckoutUrl.origin === "https://www.paypal.com"
                && /^\/ncp\/payment\/[a-zA-Z0-9]+$/.test(parsedCheckoutUrl.pathname)
                && !parsedCheckoutUrl.search
                && !parsedCheckoutUrl.hash) {
                paypalCheckoutUrl = parsedCheckoutUrl.href;
            }
        } catch {
            paypalCheckoutUrl = "";
        }
        const configurationError = paypalCheckoutUrl
            ? ""
            : "請在 app.js 的 SUPPORT_CONFIG 設定有效的 PayPal 官方付款連結。";
        const canDonate = valid && Boolean(paypalCheckoutUrl);

        supportStatus.textContent = amountError || configurationError;
        supportPaypalLink.setAttribute("aria-disabled", String(!canDonate));
        supportPaypalLink.classList.toggle("is-disabled", !canDonate);
        supportPaypalLink.href = canDonate
            ? paypalCheckoutUrl
            : "#";
    }

    const defaultButton = presetButtons[0];
    if (defaultButton) selectSupportAmount(defaultButton);
    supportCustomButton.addEventListener("click", () => selectSupportAmount(supportCustomButton, true));
    supportCustomInput.addEventListener("input", () => updateSupportPaymentState(true));
    supportPaypalLink.addEventListener("click", (event) => {
        if (supportPaypalLink.getAttribute("aria-disabled") === "true") {
            event.preventDefault();
            updateSupportPaymentState(true);
        }
    });
}

async function loadPetCatalog() {
    const status = document.querySelector("#pet-cards-status");
    try {
        const response = await fetchWithTimeout(PET_CATALOG_URL, { cache: "no-cache" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const incoming = await response.json();
        if (!Array.isArray(incoming) || incoming.length === 0 || incoming.some((pet) =>
            !pet || !Number.isInteger(pet.id) || !/^[a-z0-9_]+$/.test(pet.art)
            || typeof pet.name !== "string" || typeof pet.description !== "string")) {
            throw new Error("Invalid pet catalog");
        }
        // Only original pets take part in the character simulator.
        previewPets = incoming.filter(({ id }) => id >= 5000 && id <= 5014);
        const xspPets = incoming.filter(({ id }) => id >= 5015 && id <= 5020);
        const petGroups = [
            { heading: "原版寵物", cards: previewPets },
            { heading: "中國私服XSP寵物", cards: xspPets },
        ].filter(({ cards }) => cards.length > 0);
        renderCardGroups(document.querySelector("#pet-cards-groups"), petGroups, petArtwork);
        document.querySelector("#stat-pets").textContent = previewPets.length + xspPets.length;
        status.hidden = true;
        comparisonStates.forEach((state, index) => {
            if (!state.pet) return;
            state.pet = previewPets.find((pet) => pet.art === state.pet.art) ?? state.pet;
            const panel = document.querySelector(`.compare-panel[data-comparison-index="${index}"]`);
            if (panel) renderPetSlot(panel, state, index);
        });
    } catch (error) {
        console.warn("無法讀取寵物圖鑑，保留目前的卡片資料。", error);
        status.dataset.state = "error";
        status.textContent = "無法讀取寵物卡資料";
    }
}

async function loadCatalog() {
    try {
        let catalog;
        let usingLocalBackup = false;
        try {
            const response = await fetchWithTimeout(DATA_URL, { cache: "no-cache" });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            catalog = await response.json();
        } catch (error) {
            console.warn("Unable to load the published catalog; trying the local backup.", error);
            const backupResponse = await fetchWithTimeout(LOCAL_BACKUP_DATA_URL, { cache: "no-cache" });
            if (!backupResponse.ok) throw new Error(`Local backup returned HTTP ${backupResponse.status}`);
            catalog = await backupResponse.json();
            usingLocalBackup = true;
        }
        if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) {
            throw new Error("Invalid card catalog");
        }
        cards = Object.values(catalog).filter((card) => card && card.id !== undefined && card.art_subtype);
        if (!cards.length) throw new Error("Card catalog is empty");
        applySavedCardEdits();
        cards.forEach(correctLegacyFireSword);
        cards.sort((first, second) => Number(first.id) - Number(second.id));
        characterStatMaximumsCache = null;
        elementFilter.value = "";

        document.querySelector("#stat-total").textContent = cards.length;
        renderSpecialSkillFilters();
        if (usingLocalBackup) {
            loadStatus.textContent = "正式資料暫時無法取得，顯示本機備份資料。";
            loadStatus.hidden = false;
        } else {
            loadStatus.hidden = true;
        }
        renderCards();
        renderCompareSlots();
    } catch (error) {
        loadStatus.dataset.state = "error";
        loadStatus.textContent = "卡片資料載入失敗。請透過本機網站伺服器或 GitHub Pages 開啟此頁。";
        console.error("Unable to load the card catalog:", error);
    }
}

function renderCards() {
    const query = searchInput.value.trim().toLocaleLowerCase("zh-TW");
    const selectedElement = elementFilter.value;
    const selectedCategory = categoryFilter.value;
    const selectedSkillOne = skillOneFilter.value;
    const selectedSkillTwo = skillTwoFilter.value;
    const selectedEffects = [...effectFilterOptions.querySelectorAll("input:checked")]
        .map((input) => ({ key: input.dataset.statKey, direction: input.dataset.statDirection }));
    const filtered = cards.filter((card) => {
        const searchable = [card.name_zh, card.name_en, card.element, translate(card.name_zh || ""), translate(card.element || "")]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase("zh-TW");

        return (!query || searchable.includes(query))
            && (!selectedElement || card.element === selectedElement)
            && (!selectedCategory || card.art_subtype === selectedCategory)
            && (!selectedSkillOne || getSpecialSkillLabels(card)[0] === selectedSkillOne)
            && (!selectedSkillTwo || getSpecialSkillLabels(card)[1] === selectedSkillTwo)
            && selectedEffects.every(({ key, direction }) => {
                const value = card.stats?.[key];
                const scaledValue = typeof value === "number" ? scaleStatToLevel(value, equipmentLevel.value) : undefined;
                return typeof scaledValue === "number" && (direction === "increase" ? scaledValue > 0 : scaledValue < 0);
            });
    });

    filtered.sort((first, second) => {
        if (!abilitySort.key) return Number(first.id) - Number(second.id);
        const firstValue = first.stats?.[abilitySort.key];
        const secondValue = second.stats?.[abilitySort.key];
        if (typeof firstValue !== "number") return typeof secondValue === "number" ? 1 : Number(first.id) - Number(second.id);
        if (typeof secondValue !== "number") return -1;
        const difference = scaleStatToLevel(firstValue, equipmentLevel.value) - scaleStatToLevel(secondValue, equipmentLevel.value);
        return difference === 0 ? Number(first.id) - Number(second.id) : abilitySort.direction === "asc" ? difference : -difference;
    });

    const fragment = document.createDocumentFragment();
    filtered.forEach((card, index) => fragment.append(createCard(card, index)));
    cardGrid.replaceChildren(fragment);
    visibleCount.textContent = `${filtered.length} / ${cards.length}`;
    emptyState.hidden = filtered.length !== 0;
}

function createCard(card, index) {
    const article = document.createElement("article");
    article.className = "catalog-card";
    article.dataset.cardId = card.id;
    article.dataset.tone = getTone(card);
    article.style.setProperty("--card-order", index % 12);

    const head = document.createElement("div");
    head.className = "card-head";
    const level = document.createElement("span");
    level.className = "card-level";
    level.textContent = `LV. ${equipmentLevel.value}`;
    head.append(level);

    const art = document.createElement("div");
    art.className = "card-art";
    addArtwork(art, card);
    makeArtworkInteractive(art, `穿戴${card.name_zh || card.name_en || "裝備"}`, () => wearCard(card));

    const nameZh = document.createElement("h3");
    nameZh.className = "card-name-zh";
    nameZh.textContent = card.name_zh || "未命名卡片";
    const nameLine = document.createElement("div");
    nameLine.className = "card-name-line";
    const wearButton = document.createElement("button");
    wearButton.className = "card-wear-button";
    wearButton.type = "button";
    const slot = equipmentSlotForCard(card);
    const isWorn = comparisonStates.some((state) => state.slots[slot]?.card.id === card.id);
    wearButton.textContent = isWorn ? "已穿戴" : "穿戴";
    wearButton.classList.toggle("is-worn", isWorn);
    wearButton.setAttribute("aria-pressed", String(isWorn));
    wearButton.addEventListener("click", () => wearCard(card));
    nameLine.append(nameZh, wearButton);
    const nameEn = document.createElement("p");
    nameEn.className = "card-name-en";
    nameEn.textContent = card.name_en || "";

    article.append(head, art, nameLine, nameEn);
    const effects = createEffectList(card, equipmentLevel.value, editMode);
    if (effects) article.append(effects);
    return article;
}

function equipmentSlotForCard(card) {
    return card.art_subtype === "magic"
        ? "magic"
        : ["axe", "bow", "sword", "wand"].includes(card.art_subtype) ? "weapon" : "armor";
}

function characterPortraitArtwork(character) {
    const portraitId = character.id + 12;
    return `images_interface_room_char_select_ch_${portraitId}_btn_1_c.png`;
}

function characterStatsPortraitArtwork(character) {
    return `images_interface_channel_mychar_wnd_cim_${character.id}.png`;
}

function createEffectList(card, level = equipmentLevel.value, editable = false) {
    const levelNine = String(level) === "9";
    const levelStats = getStatsForLevel(card, level);
    const customStats = getCustomStatLines(card);
    const hasNoBaseStats = !Object.keys(levelStats).length && !customStats.length;
    const section = document.createElement("section");
    section.className = "card-ability-block";
    const list = document.createElement("ul");
    list.className = "card-effects";
    for (const [key, value] of Object.entries(levelStats)) list.append(createStatItem(key, value, !editable));
    appendTextLines(list, customStats);
    if (!editable && levelNine && hasNoBaseStats) {
        const item = document.createElement("li");
        item.className = "waiting-state";
        item.textContent = "一般能力資料待更新";
        list.append(item);
    }
    section.append(list);

    if (levelNine || !editable) {
        const divider = document.createElement("hr");
        divider.className = "card-special-divider";
        section.append(divider);

        const specialEffects = document.createElement("ul");
        specialEffects.className = "card-special-effects";
        const parsedSpecial = parseEffectLines(getCardTextLines(card, "special"));
        for (const [key, value] of Object.entries(parsedSpecial.values)) {
            const item = createStatItem(key, value);
            item.classList.add("card-special-stat");
            specialEffects.append(item);
        }
        if (editable) appendTextLines(specialEffects, parsedSpecial.custom, true);
        else {
            const options = getCardSpecialSkillOptions(card);
            appendSpecialSkillSelectors(specialEffects, card, options.one, options.two, level);
        }
        if (!specialEffects.childElementCount) {
            const item = document.createElement("li");
            item.className = "waiting-state";
            item.textContent = "特殊技能資料待更新";
            specialEffects.append(item);
        }
        section.append(specialEffects);
    }
    if (editable) section.append(createCardEditor(card));
    return section;
}

function scaleStatToLevel(value, level) {
    return Math.round(value * (Number(level) + 3) / 12 * 100) / 100;
}

function scaleStatToLevelNine(value, level) {
    return Math.round(value * 12 / (Number(level) + 3) * 100) / 100;
}

function getStatsForLevel(card, level) {
    const stats = { ...card.stats };
    // Fire magic increases casting time, not attack speed.
    if (Number(card.id) === 1321 && Number.isFinite(stats.attack_speed)) {
        stats.attack_wait ??= stats.attack_speed;
        delete stats.attack_speed;
    }
    if (Number(card.id) === 1224 && Number.isFinite(stats.attack_speed)) {
        stats.acceleration ??= stats.attack_speed;
        delete stats.attack_speed;
    }
    return Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, scaleStatToLevel(value, level)]));
}

function getCustomStatLines(card) {
    if (!Array.isArray(card._text_overrides?.stats)) return [];
    return parseEffectLines(card._text_overrides.stats).custom;
}

function makeArtworkInteractive(art, label, action) {
    art.setAttribute("role", "button");
    art.setAttribute("aria-label", label);
    art.setAttribute("tabindex", "0");
    art.title = label;
    art.addEventListener("click", action);
    art.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        action();
    });
}

function createStatItem(key, value, sortable = false) {
    const item = document.createElement("li");
    const [increaseLabel, decreaseLabel] = effectLabels[key];
    const label = document.createElement("span");
    label.className = "card-effect-label";
    // Translate the complete label before HP/MP/BP highlighting splits the text.
    label.textContent = translate(value < 0 ? decreaseLabel : increaseLabel);
    const valueText = document.createElement("span");
    valueText.className = "card-effect-value";
    valueText.textContent = `${formatPercent(Math.abs(value))}%`;
    item.append(label, valueText);
    if (sortable) {
        item.classList.add("stat-sortable");
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        item.setAttribute("aria-label", `依${label.textContent}排序`);
        item.title = `依${label.textContent}排序`;
        if (abilitySort.key === key) {
            const indicator = document.createElement("span");
            indicator.className = "stat-sort-indicator";
            indicator.textContent = abilitySort.direction === "asc" ? "↑" : "↓";
            item.classList.add("stat-sorted");
            label.classList.add("stat-sorted-label");
            valueText.classList.add("stat-sorted-value");
            item.append(indicator);
        }
        const sort = () => {
            if (editMode) return;
            abilitySort = {
                key,
                direction: abilitySort.key === key && abilitySort.direction === "asc" ? "desc" : "asc"
            };
            renderCards();
        };
        item.addEventListener("click", sort);
        item.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            sort();
        });
    }
    return item;
}

function appendSpecialSkillSelectors(list, card, firstSkills, secondSkills, level) {
    const options = { one: firstSkills, two: secondSkills };
    const selection = getCardSkillSelection(card, options);
    for (const [key, slot] of [["one", "S1"], ["two", "S2"]]) {
        const item = document.createElement("li");
        item.className = "card-special-skill-row";
        const select = document.createElement("select");
        select.className = "card-special-skill-selector";
        select.setAttribute("aria-label", `${card.name_zh || card.name_en} 特殊技能 ${slot}`);
        select.dataset.skillSlot = slot;
        const emptyOption = document.createElement("option");
        emptyOption.value = "";
        emptyOption.textContent = "未設定";
        select.append(emptyOption);
        appendSkillOptions(select, options[key], level);
        select.value = selection[key];
        select.disabled = options[key].length === 0;
        select.addEventListener("change", () => {
            selection[key] = select.value;
            cardSkillSelections.set(String(card.id), selection);
            if (skillOneFilter.value || skillTwoFilter.value) renderCards();
            renderCompareSlots();
        });
        item.append(select);
        enhanceResourceSelect(select);
        list.append(item);
    }
}

function getCardSpecialSkillOptions(card) {
    const [one = [], two = []] = skillOptionsByType.get(card.art_subtype) ?? [];
    return { one, two };
}

function appendSkillOptions(select, variants, level) {
    select.dataset.skillMenu = "";
    for (const variant of variants) {
        const { heading, detail } = skillVariantLabel(variant, level);
        const option = document.createElement("option");
        option.value = variant.key;
        option.textContent = heading + " " + detail;
        option.dataset.skillHeading = heading;
        option.dataset.skillDetail = detail;
        option.toggleAttribute("data-skill-maximum", variant.maximum);
        select.append(option);
    }
}

function getCardSkillSelection(card, options) {
    const key = String(card.id);
    const saved = cardSkillSelections.get(key);
    if (saved && ["one", "two"].every((slot) => !saved[slot] || options[slot].some((variant) => variant.key === saved[slot]))) {
        return saved;
    }
    const knownStats = parseEffectLines(getCardTextLines(card, "special")).values;
    const matching = options.one.find((variant) => Object.entries(getSkillVariantStats(variant, 9))
        .some(([stat, value]) => knownStats[stat] === value));
    const selection = {};
    for (const slot of ["one", "two"]) {
        const choices = options[slot].map((variant) => variant.key);
        selection[slot] = saved && (!saved[slot] || choices.includes(saved[slot]))
            ? saved[slot]
            : (slot === "one" ? matching?.key : undefined) || randomSkill(choices);
    }
    cardSkillSelections.set(key, selection);
    return selection;
}

function getSkillVariantStats(variant, level) {
    if (variant?.kind !== "passive") return {};
    const labels = variant.name === "HP／BP／MP 回復增加"
        ? ["增加 HP 恢復", "增加 BP 恢復", "增加 MP 恢復"]
        : variant.name.split("／");
    return parseEffectLines(labels.map((label, index) => label + " " + (variant.value[index] * level) + "%")).values;
}

function getSkillStatKeys(variants) {
    return new Set(variants.flatMap((variant) => Object.keys(getSkillVariantStats(variant, 9))));
}

function randomSkill(skills) {
    return skills.length ? skills[Math.floor(Math.random() * skills.length)] : "";
}

function appendTextLines(list, lines, highlightDuration = false) {
    for (const line of lines) {
        if (!line) continue;
        if (highlightDuration) appendHighlightedSkill(list, line);
        else {
            const item = document.createElement("li");
            item.textContent = line;
            list.append(item);
        }
    }
}

function appendHighlightedSkill(list, description) {
    const item = document.createElement("li");
    const text = document.createElement("span");
    text.className = "skill-description";
    const rateMatch = description.match(/^(.*?\S)\s+(\d+(?:\.\d+)?%)$/);
    const descriptionText = rateMatch ? rateMatch[1] : description;
    const match = descriptionText.match(/^(.*?)(\d+(?:\.\d+)?)(秒.*)$/);
    if (match) {
        text.append(document.createTextNode(match[1]));
        const duration = document.createElement("span");
        duration.className = "skill-duration";
        duration.textContent = match[2];
        text.append(duration, document.createTextNode(match[3]));
    } else {
        text.textContent = descriptionText;
    }
    item.append(text);
    if (rateMatch) {
        const rate = document.createElement("span");
        rate.className = "skill-proc-rate";
        rate.textContent = rateMatch[2];
        item.append(rate);
    }
    list.append(item);
}

function createCardEditor(card) {
    const editor = document.createElement("div");
    editor.className = "card-editor";
    editor.dataset.cardId = card.id;
    const normalField = createEditorField("能力值", getCardTextLines(card, "stats", equipmentLevel.value), "stats");
    const specialLines = getCardTextLines(card, "special");
    const firstSpecial = createEditorField("特殊技能 S1", [specialLines[0] || ""], "special-one");
    const secondSpecial = createEditorField("特殊技能 S2", [specialLines[1] || ""], "special-two");
    const saveButton = document.createElement("button");
    saveButton.className = "card-editor-save";
    saveButton.type = "button";
    saveButton.textContent = "儲存此卡";
    saveButton.addEventListener("click", () => saveCardEdits(card.id, editor.closest(".catalog-card")));
    const formula = document.createElement("p");
    formula.className = "card-editor-formula";
    formula.textContent = "能力值公式：LVn = LV9 × (n + 3) ÷ 12。輸入目前等級的數值並儲存後，會自動換算並套用至 LV.1–9。";
    editor.append(normalField, formula, firstSpecial, secondSpecial, saveButton);
    return editor;
}

function createEditorField(labelText, lines, group) {
    const label = document.createElement("label");
    label.className = "card-editor-field";
    label.textContent = labelText;
    const input = document.createElement("textarea");
    input.rows = Math.max(2, Math.min(lines.length, 6));
    input.value = lines.join("\n");
    input.dataset.editGroup = group;
    label.append(input);
    return label;
}

function getCardTextLines(card, group, level = "9") {
    if (group === "stats") {
        return [
            ...Object.entries(getStatsForLevel(card, level)).map(([key, value]) => formatStatLine(key, value)),
            ...getCustomStatLines(card)
        ];
    }
    const lines = Array.isArray(card._text_overrides?.[group]) ? card._text_overrides[group] : [
        ...Object.entries(card.special_stats || {}).map(([key, value]) => formatStatLine(key, value)),
        ...(card.special_skills || [])
    ];
    return ["bow", "wand"].includes(card.art_subtype) ? lines.filter((line) => !line.includes("不動如山")) : [...lines];
}

function formatStatLine(key, value) {
    const [increaseLabel, decreaseLabel] = effectLabels[key];
    return `${value < 0 ? decreaseLabel : increaseLabel} ${Math.abs(value)}%`;
}

function addArtwork(container, card, level = equipmentLevel.value, isBlack = false) {
    container.classList.toggle("gold-card-art", !isBlack);
    const blackBackgroundCards = new Set(["火:boots", "土:boots", "水:magic"]);
    container.classList.toggle("black-art-background", String(level) === "3" && blackBackgroundCards.has(`${card.element}:${card.art_subtype}`));
    const filename = artworkFor(card, "l", level);
    if (filename) {
        const image = document.createElement("img");
        image.src = new URL(filename, ART_BASE_URL).href;
        image.alt = "";
        image.loading = "lazy";
        image.decoding = "async";
        image.addEventListener("error", () => {
            if (!image.dataset.smallFallback) {
                image.dataset.smallFallback = "true";
                image.src = new URL(artworkFor(card, "s", level), ART_BASE_URL).href;
                return;
            }
            container.replaceChildren(createFallback(card));
        }, { once: true });
        container.append(image);
    } else {
        const label = String(level) === "2" && card.element === "火" && card.art_subtype === "wand"
            ? "缺少 2 級大圖"
            : "裝備圖片未提供";
        container.append(createFallback(card, label));
    }
}

function createFallback(card, labelText = "裝備圖片未提供") {
    const fallback = document.createElement("div");
    fallback.className = "art-fallback";
    const symbol = document.createElement("span");
    symbol.className = "art-fallback-symbol";
    symbol.textContent = "✦";
    const label = document.createElement("span");
    label.className = "art-fallback-label";
    label.textContent = labelText;
    fallback.append(symbol, label);
    return fallback;
}

function artworkFor(card, size, level = equipmentLevel.value) {
    const element = elementArtwork.find(([label]) => (card.element || "").includes(label));
    if (!element || !card.art_subtype) return "";
    const key = `${level}:${element[1]}:${card.art_subtype}`;
    return `images_global_card_card_image_gold_black_level${level}_${size}_${element[1]}_${card.art_subtype}.png`;
}

function getTone(card) {
    const text = card.element || "";
    if (text.includes("火")) return "fire";
    if (text.includes("水")) return "water";
    if (text.includes("土")) return "earth";
    if (text.includes("風")) return "wind";
    return "water";
}

function resetFilters() {
    searchInput.value = "";
    elementFilter.value = "";
    categoryFilter.value = "";
    equipmentLevel.value = "9";
    skillOneFilter.value = "";
    skillTwoFilter.value = "";
    abilitySort = { key: "", direction: "asc" };
    effectFilterOptions.querySelectorAll("input").forEach((input) => { input.checked = false; });
    updateEffectFilterState();
    renderCards();
    searchInput.focus();
}

function loadVisitCounter() {
    visitCounter.src = visitCounter.dataset.src;
}

function initializePlayerComments(catalogReady) {
    if (!walineServer) {
        window.addEventListener("message", (event) => {
            if (event.origin !== "https://giscus.app" || !event.data?.giscus?.ready) return;
            syncGiscusTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
        });
    }
    if (window.location.hash === "#player-comments") {
        loadPlayerComments();
        catalogReady.then(() => {
            if (window.location.hash === "#player-comments") {
                document.querySelector("#player-comments").scrollIntoView({ behavior: "instant" });
            }
        });
        return;
    }
    if (!("IntersectionObserver" in window)) {
        loadPlayerComments();
        return;
    }
    const observer = new IntersectionObserver((entries, currentObserver) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loadPlayerComments();
        currentObserver.disconnect();
    }, { rootMargin: "600px 0px" });
    observer.observe(commentsWidget);
}

async function loadPlayerComments() {
    if (commentsLoading) return;
    commentsLoading = true;
    commentsStatus.hidden = true;

    if (!walineServer) {
        loadGiscus();
        return;
    }

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = `${walineClient}/waline.css`;
    const styleReady = new Promise((resolve, reject) => {
        stylesheet.addEventListener("load", resolve, { once: true });
        stylesheet.addEventListener("error", reject, { once: true });
    });
    document.head.append(stylesheet);

    try {
        const [{ init }] = await Promise.all([import(`${walineClient}/waline.js`), styleReady]);
        walineInstance = init({
            el: commentsWidget,
            serverURL: walineServer,
            path: walinePath,
            lang: commentLanguage(),
            dark: walineDarkSelector,
        });
        const regionObserver = new MutationObserver(formatWalineRegions);
        regionObserver.observe(commentsWidget, { childList: true, subtree: true, characterData: true });
        formatWalineRegions();
    } catch {
        stylesheet.remove();
        commentsStatus.textContent = "留言區暫時無法載入，請重新整理後再試。";
        commentsStatus.hidden = false;
    }
}

function formatWalineRegions() {
    const regionName = siteLanguage() === "zh-Hant" ? "台灣" : "Taiwan";
    for (const region of commentsWidget.querySelectorAll(".wl-addr")) {
        const label = region.textContent.trim();
        if (label !== regionName && /^(?:[台臺][灣湾]省?|Taiwan)$/i.test(label)) {
            region.textContent = regionName;
        }
    }
}

function loadGiscus() {
    const script = document.createElement("script");
    script.src = "https://giscus.app/client.js";
    script.async = true;
    script.crossOrigin = "anonymous";
    script.dataset.repo = "lucienwooo/Survival-Project-Data";
    script.dataset.repoId = "R_kgDOVFsanQ";
    script.dataset.category = "玩家留言";
    script.dataset.categoryId = "DIC_kwDOVFsanc4DIG16";
    script.dataset.mapping = "pathname";
    script.dataset.strict = "0";
    script.dataset.reactionsEnabled = "1";
    script.dataset.emitMetadata = "0";
    script.dataset.inputPosition = "bottom";
    script.dataset.theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    script.dataset.lang = siteLanguage() === "zh-Hant" ? "zh-TW" : siteLanguage();
    script.dataset.loading = "lazy";
    commentsWidget.append(script);
}

function syncGiscusTheme(theme) {
    const frame = commentsWidget.querySelector(".giscus-frame");
    const lang = siteLanguage() === "zh-Hant" ? "zh-TW" : siteLanguage();
    frame?.contentWindow?.postMessage({ giscus: { setConfig: { theme, lang } } }, "https://giscus.app");
}

function loginAdmin(event) {
    event.preventDefault();
    const status = document.querySelector("#admin-login-status");
    if (adminPasswordInput.value !== "306478") {
        status.textContent = "管理密碼錯誤。";
        adminPasswordInput.select();
        return;
    }
    status.textContent = "";
    adminDialog.close();
    adminPasswordInput.value = "";
    enterEditMode();
}

function enterEditMode() {
    editMode = true;
    editorToolbar.hidden = false;
    renderCards();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function exitEditMode() {
    editMode = false;
    editorToolbar.hidden = true;
    renderCards();
}

// Older editor snapshots include every card, even when the player edited a different one.
function correctLegacyFireSword(card) {
    if (Number(card.id) === 1123 && card.stats?.mp_consumption === 18) {
        card.stats.mp_consumption = -18;
    }
}

function applySavedCardEdits() {
    try {
        const saved = JSON.parse(localStorage.getItem("sp-card-catalog-edits") || "{}");
        for (const card of cards) {
            if (card.stats === "等待更新") card.stats = {};
            const changes = saved[String(card.id)];
            if (!changes || typeof changes !== "object") continue;
            for (const key of ["stats", "special_stats", "special_skills", "_text_overrides"]) {
                if (Object.hasOwn(changes, key)) card[key] = changes[key];
            }
            if (card.stats === "等待更新") card.stats = {};
            if (Array.isArray(card._text_overrides?.stats)) {
                card._text_overrides.stats = card._text_overrides.stats.filter((line) => line !== "能力資料待更新");
                if (!card._text_overrides.stats.length) delete card._text_overrides.stats;
                if (!Object.keys(card._text_overrides).length) card._text_overrides = null;
            }
        }
    } catch {
        return;
    }
}

function readCardEditor(card, article) {
    if (!article) return false;
    const editor = article.querySelector(".card-editor");
    if (!editor) return false;
    const linesByGroup = {
        stats: editor.querySelector('[data-edit-group="stats"]').value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
        special: ["special-one", "special-two"].map((group) => editor.querySelector(`[data-edit-group="${group}"]`).value.trim()).filter(Boolean)
    };
    const parsedStats = parseEffectLines(linesByGroup.stats);
    const parsedSpecial = parseEffectLines(linesByGroup.special);
    card.stats = Object.fromEntries(Object.entries(parsedStats.values)
        .map(([key, value]) => [key, scaleStatToLevelNine(value, equipmentLevel.value)]));
    card.special_stats = parsedSpecial.values;
    card.special_skills = parsedSpecial.custom;
    card._text_overrides = { stats: parsedStats.custom, special: linesByGroup.special };
    characterStatMaximumsCache = null;
    return true;
}

function parseEffectLines(lines) {
    const values = {};
    const custom = [];
    for (const line of lines) {
        const match = line.match(/^(.*?)\s*([+-]?\d+(?:\.\d+)?)\s*%$/);
        const label = match?.[1].replace(/\s/g, "");
        const entry = Object.entries(effectLabels).flatMap(([key, labels]) => labels.map((text, index) => ({
            key,
            label: text.replace(/\s/g, ""),
            increase: index === 0
        }))).find((candidate) => candidate.label === label) || effectLabelAliases[label];
        if (!entry || !match) {
            custom.push(line);
            continue;
        }
        const rawValue = Number(match[2]);
        values[entry.key] = entry.increase ? Math.abs(rawValue) : -Math.abs(rawValue);
    }
    return { values, custom };
}

function saveCardEdits(cardId, article) {
    const card = cards.find((item) => Number(item.id) === Number(cardId));
    if (!card || !readCardEditor(card, article)) return;
    persistCardEdits();
    renderSpecialSkillFilters();
    renderCards();
    renderCompareSlots();
}

function saveAllCardEdits() {
    let changed = false;
    for (const article of cardGrid.querySelectorAll(".catalog-card")) {
        const card = cards.find((item) => Number(item.id) === Number(article.dataset.cardId));
        if (card && readCardEditor(card, article)) changed = true;
    }
    if (!changed) return;
    persistCardEdits();
    renderSpecialSkillFilters();
    renderCards();
    renderCompareSlots();
}

function persistCardEdits() {
    const saved = Object.fromEntries(cards.map((card) => [String(card.id), {
        stats: card.stats,
        special_stats: card.special_stats,
        special_skills: card.special_skills,
        _text_overrides: card._text_overrides || null
    }]));
    try {
        localStorage.setItem("sp-card-catalog-edits", JSON.stringify(saved));
        editorStatus.textContent = "已保存至此瀏覽器";
    } catch {
        window.alert("無法儲存變更，請檢查瀏覽器本機儲存空間設定。");
    }
}

function exportCardData() {
    const catalog = Object.fromEntries(cards.map((card) => [String(card.id), card]));
    const blob = new Blob([`${JSON.stringify(catalog, null, 4)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cards.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    editorStatus.textContent = "cards.json 已匯出";
}

async function importCardData(file) {
    try {
        const imported = JSON.parse(await file.text());
        const entries = Array.isArray(imported)
            ? imported.map((card) => [String(card?.id), card])
            : imported && typeof imported === "object" ? Object.entries(imported) : [];
        if (entries.length !== cards.length) throw new Error("卡片數量不符，請選擇完整的 cards.json。");

        const knownIds = new Set(cards.map((card) => String(card.id)));
        const importedById = new Map();
        for (const [key, card] of entries) {
            if (!card || typeof card !== "object" || Array.isArray(card)) throw new Error("JSON 含有無效的卡片資料。");
            const id = String(card.id ?? key);
            if (!knownIds.has(id) || importedById.has(id)) throw new Error("JSON 的卡片 ID 不符或重複。");
            if (card.stats !== undefined && card.stats !== "等待更新" && (!card.stats || typeof card.stats !== "object" || Array.isArray(card.stats))) {
                throw new Error(`卡片 ${id} 的一般能力格式錯誤。`);
            }
            if (card.special_stats !== undefined && (!card.special_stats || typeof card.special_stats !== "object" || Array.isArray(card.special_stats))) {
                throw new Error(`卡片 ${id} 的特殊能力格式錯誤。`);
            }
            if (card.special_skills !== undefined && (!Array.isArray(card.special_skills) || !card.special_skills.every((line) => typeof line === "string"))) {
                throw new Error(`卡片 ${id} 的特殊技能格式錯誤。`);
            }
            importedById.set(id, card);
        }
        if (cards.some((card) => !importedById.has(String(card.id)))) throw new Error("JSON 缺少圖鑑卡片 ID。");

        cards = cards.map((card) => {
            const source = importedById.get(String(card.id));
            return {
                ...card,
                ...source,
                id: card.id,
                stats: source.stats === "等待更新" ? {} : source.stats || {},
                special_stats: source.special_stats || {},
                special_skills: source.special_skills || [],
                _text_overrides: source._text_overrides && typeof source._text_overrides === "object" && !Array.isArray(source._text_overrides) ? source._text_overrides : null
            };
        });
        cards.forEach(correctLegacyFireSword);
        characterStatMaximumsCache = null;
        persistCardEdits();
        renderSpecialSkillFilters();
        renderCards();
        renderCompareSlots();
        editorStatus.textContent = "JSON 已匯入並保存至此瀏覽器";
    } catch (error) {
        window.alert(`JSON 匯入失敗：${error.message}`);
    }
}

function renderEffectFilters() {
    const fragment = document.createDocumentFragment();
    for (const [key, labels] of Object.entries(effectLabels)) {
        labels.forEach((label, index) => {
            const option = document.createElement("label");
            option.className = "effect-filter-option";
            const input = document.createElement("input");
            input.type = "checkbox";
            input.dataset.statKey = key;
            input.dataset.statDirection = index === 0 ? "increase" : "decrease";
            input.addEventListener("change", renderCards);
            const text = document.createElement("span");
            text.textContent = label;
            option.append(input, text);
            fragment.append(option);
        });
    }
    effectFilterOptions.replaceChildren(fragment);
}

function updateEffectFilterState() {
    effectFilters.disabled = false;
    effectFilterNote.hidden = false;
}

function renderSpecialSkillFilters() {
    const groups = categoryFilter.value
        ? [skillOptionsByType.get(categoryFilter.value) ?? [[], []]]
        : [...skillOptionsByType.values()];
    [skillOneFilter, skillTwoFilter].forEach((select, slot) => {
        const selected = select.value;
        const variants = new Map();
        for (const group of groups) {
            for (const variant of group[slot]) {
                const previous = variants.get(variant.key);
                variants.set(variant.key, { ...variant, maximum: previous ? previous.maximum && variant.maximum : variant.maximum });
            }
        }
        select.replaceChildren(new Option("全部", ""));
        appendSkillOptions(select, variants.values(), equipmentLevel.value);
        select.value = variants.has(selected) ? selected : "";
        enhanceResourceSelect(select);
    });
}

function getSpecialSkillLabels(card) {
    const { one, two } = getCardSkillSelection(card, getCardSpecialSkillOptions(card));
    return [one, two];
}

function createComparisonState() {
    return {
        characterId: 1,
        normalCharacter: false,
        goblinDamageType: "melee",
        beginnerGoblinHp: 120,
        heroGoblinHp: 155,
        locked: false,
        equipmentApplied: { magic: false, weapon: false, armor: false },
        slots: { magic: null, weapon: null, armor: null },
        pet: null
    };
}

function initializeComparisonPanel(panel, comparisonIndex) {
    panel.dataset.comparisonIndex = String(comparisonIndex);
    panel.querySelector(".character-select-button").addEventListener("click", () => toggleCharacterPicker(panel));
    panel.querySelector(".character-normal-toggle").addEventListener("change", (event) => {
        selectCharacter(comparisonStates[comparisonIndex].characterId, comparisonIndex, event.currentTarget.checked);
    });
    panel.querySelectorAll(".character-equipment-toggle").forEach((button) => {
        button.addEventListener("click", () => {
            const state = comparisonStates[comparisonIndex];
            const slot = button.dataset.slot;
            if (!state.slots[slot]) return;
            state.equipmentApplied[slot] = !state.equipmentApplied[slot];
            renderCharacterPanel(comparisonIndex);
        });
    });
    panel.querySelectorAll(".goblin-hp-input").forEach((input) => {
        input.addEventListener("input", (event) => {
            const value = Number(event.currentTarget.value);
            const goblinType = event.currentTarget.dataset.goblinType;
            comparisonStates[comparisonIndex][`${goblinType}GoblinHp`] = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
            renderGoblinSummary(comparisonIndex);
        });
    });
    panel.querySelector(".goblin-damage-mode-toggle").addEventListener("click", () => {
        const state = comparisonStates[comparisonIndex];
        state.goblinDamageType = state.goblinDamageType === "ranged" ? "melee" : "ranged";
        renderGoblinSummary(comparisonIndex);
    });
    panel.querySelector(".compare-lock-toggle").addEventListener("click", (event) => {
        const state = comparisonStates[comparisonIndex];
        state.locked = !state.locked;
        event.currentTarget.textContent = state.locked ? "解除鎖定" : "鎖定";
        event.currentTarget.setAttribute("aria-pressed", String(state.locked));
        panel.classList.toggle("is-locked", state.locked);
        renderCompareSet(comparisonIndex);
        renderCards();
    });
    renderCharacterOptions(comparisonIndex);
}

function addComparisonPanel() {
    if (comparisonStates.length >= 2) return;
    const comparisonIndex = comparisonStates.length;
    comparisonStates.push(createComparisonState());
    const panel = comparePanel.cloneNode(true);
    const elementsWithIds = [panel, ...panel.querySelectorAll("[id]")].filter((element) => element.id);
    const idMap = new Map(elementsWithIds.map((element) => [element.id, `${element.id}-2`]));
    for (const element of elementsWithIds) element.id = idMap.get(element.id);
    for (const element of [panel, ...panel.querySelectorAll("*")]) {
        for (const attribute of ["aria-labelledby", "aria-controls"]) {
            const value = element.getAttribute(attribute);
            if (value) element.setAttribute(attribute, value.split(/\s+/).map((id) => idMap.get(id) || id).join(" "));
        }
    }
    panel.dataset.comparisonIndex = String(comparisonIndex);
    panel.hidden = false;
    panel.classList.remove("is-locked");
    const lockToggle = panel.querySelector(".compare-lock-toggle");
    lockToggle.textContent = "鎖定";
    lockToggle.setAttribute("aria-pressed", "false");
    comparePanel.after(panel);
    initializeComparisonPanel(panel, comparisonIndex);
    selectCharacter(comparisonStates[comparisonIndex].characterId, comparisonIndex);
    renderCompareSet(comparisonIndex);
    renderCards();
    updateComparePanelActions();
}

function clearAdditionalComparisonPanel() {
    if (comparisonStates.length < 2) return;
    document.querySelector('.compare-panel[data-comparison-index="1"]')?.remove();
    comparisonStates.splice(1);
    renderCompareSlots();
    renderCards();
    updateComparePanelActions();
}

function updateComparePanelActions() {
    const isExpanded = compareToggle.getAttribute("aria-expanded") === "true";
    comparePanelActions.hidden = !isExpanded;
    addComparePanelButton.hidden = comparisonStates.length >= 2;
    clearComparePanelButton.hidden = comparisonStates.length < 2;
}

function renderCharacterOptions(comparisonIndex) {
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    const characterOptions = panel.querySelector(".character-options");
    const fragment = document.createDocumentFragment();
    for (const character of characters) {
        const option = document.createElement("button");
        option.className = "character-option";
        option.type = "button";
        option.setAttribute("role", "menuitem");
        option.dataset.characterId = character.id;
        option.setAttribute("aria-label", character.name);
        option.setAttribute("aria-pressed", String(character.id === state.characterId));
        const portrait = document.createElement("img");
        portrait.src = new URL(characterPortraitArtwork(character, state.normalCharacter), CHARACTER_ART_URL).href;
        portrait.alt = "";
        portrait.width = 41;
        portrait.height = 104;
        option.append(portrait);
        option.addEventListener("click", () => selectCharacter(character.id, comparisonIndex));
        fragment.append(option);
    }

    characterOptions.replaceChildren(fragment);
}

function selectCharacter(characterId, comparisonIndex,
    normalCharacter = comparisonStates[comparisonIndex].normalCharacter) {
    const character = characters.find((item) => item.id === characterId);
    if (!character) return;
    const state = comparisonStates[comparisonIndex];
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    state.characterId = character.id;
    if (state.normalCharacter !== normalCharacter) {
        state.normalCharacter = normalCharacter;
        renderCharacterOptions(comparisonIndex);
    }
    panel.querySelector(".selected-character-portrait").src = new URL(characterPortraitArtwork(character, state.normalCharacter), CHARACTER_ART_URL).href;
    const nameplate = panel.querySelector(".selected-character-name");
    nameplate.textContent = character.name;
    const characterSelectButton = panel.querySelector(".character-select-button");
    characterSelectButton.setAttribute("aria-label", `目前角色：${character.name}。開啟角色選擇`);
    panel.querySelectorAll(".character-option[data-character-id]").forEach((option) => {
        option.setAttribute("aria-pressed", String(Number(option.dataset.characterId) === character.id));
    });
    closeCharacterPicker(panel);
    renderCompareActivation(comparisonIndex);
    renderCharacterPanel(comparisonIndex);
    if (comparisonIndex === 0) syncPrimaryPreviewCharacter?.();
}

function toggleCharacterPicker(panel) {
    const characterPickerMenu = panel.querySelector(".character-picker-menu");
    const opening = characterPickerMenu.hidden;
    characterPickerMenu.hidden = !opening;
    panel.querySelector(".character-select-button").setAttribute("aria-expanded", String(opening));
}

function closeCharacterPicker(panel) {
    if (!panel) return;
    const characterPickerMenu = panel.querySelector(".character-picker-menu");
    characterPickerMenu.hidden = true;
    panel.querySelector(".character-select-button").setAttribute("aria-expanded", "false");
}

function getSavedTheme() {
    try {
        return localStorage.getItem("sp-card-catalog-theme") === "light" ? "light" : "dark";
    } catch {
        return "dark";
    }
}

function setTheme(theme, persist = false) {
    document.documentElement.dataset.theme = theme;
    const isLight = theme === "light";
    themeToggle.textContent = isLight ? "☀" : "☾";
    themeToggle.setAttribute("aria-label", `切換至${isLight ? "深" : "淺"}色主題`);
    themeToggle.setAttribute("aria-pressed", String(isLight));
    document.querySelector('meta[name="theme-color"]').content = isLight ? "#f2f5f1" : "#111713";
    syncGiscusTheme(isLight ? "light" : "dark");
    if (persist) {
        try {
            localStorage.setItem("sp-card-catalog-theme", theme);
        } catch {
            return;
        }
    }
}

function toggleComparePanel() {
    const isExpanded = compareToggle.getAttribute("aria-expanded") === "true";
    compareToggle.setAttribute("aria-expanded", String(!isExpanded));
    document.querySelectorAll(".compare-panel").forEach((panel) => { panel.hidden = isExpanded; });
    updateComparePanelActions();
}

function previewSkillSource(selection, rate) {
    if (!selection || !rate) return null;
    const { card, level, isBlack } = selection;
    const options = getCardSpecialSkillOptions(card);
    const chosen = getCardSkillSelection(card, options);
    const choices = ["one", "two"].map((slot) => options[slot].find((v) => v.key === chosen[slot]))
        .filter((skill) => skill && skill.kind !== "passive" && skill.kind !== "fixed");
    if (!choices.length && card.art_subtype !== "boots") return null;
    return {
        key: JSON.stringify([card.id, level, isBlack, chosen.one, chosen.two]),
        type: card.art_subtype, choices, activation: rate.effective, chance: skillChanceLimit(level)
    };
}

function skillLabel(name, target) {
    const unavailable = lacksTarget(name) && !(target === "player" && canReceive(name));
    return unavailable ? translate(name) + " · " + translate("無適用目標") : translate(name);
}

// Only applied slots of the primary comparison participate.
function previewEquipment(character, fighter, number, state = comparisonStates[0]) {
    const equipped = (slot) => state.equipmentApplied[slot] ? state.slots[slot] : null;
    const weapon = equipped("weapon");
    const armor = equipped("armor");
    const magic = equipped("magic");
    const stats = (selection) => selection ? getCardTotalStats(selection).totals : new Map();
    const protection = stats(armor);
    const armorKind = armor?.card.art_subtype;
    const factor = (attributes, key, minimum = 0) => Math.max(minimum, 1 + (attributes.get(key) || 0) / 100);
    const scale = (base, attributes, key) => Math.max(0, base + Math.trunc(base * (attributes.get(key) || 0) / 100));
    const reduction = { damage: 0, stun: 0, push: 0 };
    if (armorKind === "armor" || armorKind === "shield") {
        const options = getCardSpecialSkillOptions(armor.card);
        const chosen = getCardSkillSelection(armor.card, options);
        for (const slot of ["one", "two"]) {
            const skill = options[slot].find((variant) => variant.key === chosen[slot]);
            if (skill?.kind !== "passive") continue;
            const [first, second] = skill.value.map((value) => value * armor.level);
            if (skill.name === "受到傷害減少") reduction.damage += first;
            if (skill.name === "受擊硬直縮短") reduction.stun += first;
            if (skill.name === "受擊反彈幅度減少") reduction.push += first;
            if (skill.name === "受擊硬直／受擊反彈同時減少") {
                reduction.stun += first;
                reduction.push += second;
            }
        }
    }
    const attack = (type) => {
        const melee = type === "melee";
        const applicable = weapon && (melee ? ["axe", "sword"] : ["bow", "wand"]).includes(weapon.card.art_subtype);
        const modifiers = stats(applicable ? weapon : null);
        const interval = calculateCharacterAttackInterval(character, type, state);
        const times = melee ? fighter.meleeFrameMs : fighter.rangedFrameMs;
        const hits = melee ? character.meleeHits || 1 : 1;
        return {
            ...attackTimeline(times, interval / character[type + "Speed"]),
            interval: interval * 1000,
            damage: calculateGoblinHitDamage(character, state, type) / hits,
            cost: scale(melee ? fighter.meleeCost : fighter.rangedCost, modifiers, "mp_consumption"),
            release: fighter.rangedReleaseFrame,
            projectile: number,
            speedMultiplier: factor(modifiers, "weapon_speed", 0.01),
            hit: {
                unmitigatedDamage: calculateCharacterDamage(character, type, state).values[0],
                shotSpeed: fighter.rangedSpeed, shotFrameMs: fighter.shotFrameMs,
                knockback: melee ? fighter.meleeKnockback : fighter.rangedKnockback,
                knockbackMultiplier: factor(modifiers, "attack_delay")
            }
        };
    };
    const speed = factor(protection, "max_speed");
    const accel = factor(protection, "acceleration");
    const wearingBoots = armorKind === "boots";
    const wornArmor = armorKind === "armor";
    const raisedShield = armorKind === "shield";
    const mitigation = Math.max(0, 1 - reduction.damage / 100);
    const rates = comparisonActivation(0);
    const build = {
        skills: {
            magic: previewSkillSource(magic, rates.magic),
            weapon: previewSkillSource(weapon, rates.weapon),
            armor: previewSkillSource(armor, rates.armor)
        },
        attackMelee: attack("melee"),
        attackRanged: attack("ranged"),
        motion: {
            flyer: [2, 4, 8, 12].includes((number - 1) % 12 + 1),
            baseRunSpeed: fighter.runSpeed,
            walkSpeed: wearingBoots ? fighter.walkSpeed : fighter.walkSpeed * speed,
            runSpeed: Math.max(1, fighter.runSpeed * speed),
            walkAcceleration: wearingBoots ? fighter.walkAcceleration : fighter.walkAcceleration * accel,
            runAcceleration: fighter.runAcceleration * accel,
            turnRate: fighter.turnRate,
            turnAcceleration: fighter.turnAcceleration
        },
        boots: wearingBoots ? { element: armor.card.element, level: Number(armor.level) } : null,
        runDrain: fighter.runDrain * factor(protection, "bp_consumption"),
        guardTime: Math.max(1, scale(fighter.defenseTime, protection, "defense_time")),
        guardDelay: scale(fighter.defenseDelay, protection, "evasion_time"),
        stunMs: fighter.hitStunMs * Math.max(0.1, 1 + ((wornArmor ? protection.get("vibration_rate") || 0 : 0) - reduction.stun) / 100),
        defense: {
            hpRegen: fighter.hpRegen * factor(protection, "hp_recovery"),
            mpRegen: fighter.mpRegen * factor(protection, "mp_recovery"),
            bpRegen: fighter.bpRegen * factor(protection, "bp_recovery"),
            damageMultiplier: wornArmor ? factor(protection, "attack_damage") * mitigation : 1,
            blockFactor: fighter.blockFactor * (raisedShield ? mitigation : 1),
            knockbackMultiplier: fighter.hitSpin * Math.max(0, 1 - reduction.push / 100)
                * (wornArmor ? factor(protection, "attack_delay") : 1),
            blockKnockbackMultiplier: raisedShield ? factor(protection, "vibration_rate") : 1
        }
    };
    if (magic) {
        build.magic = previewSpell(magic, stats(magic), rates.magic.effective, state.pet?.art === "penguin");
    }
    if (state === comparisonStates[0]) {
        // A seal suspends only the matching card. Never write back to the comparison panel.
        const variants = new Map();
        const types = [magic, weapon, armor].map((item) => item?.card.art_subtype);
        build.applicableSeals = new Set(types.map(sealFor).filter(Boolean));
        build.forSeals = (skills) => {
            const mask = types.reduce((bits, type, i) => skills.sealed(type) ? bits | (1 << i) : bits, 0);
            if (!mask) return build;
            if (!variants.has(mask)) {
                const equipmentApplied = { ...state.equipmentApplied };
                if (mask & 1) equipmentApplied.magic = false;
                if (mask & 2) equipmentApplied.weapon = false;
                if (mask & 4) equipmentApplied.armor = false;
                variants.set(mask, previewEquipment(character, fighter, number, { ...state, equipmentApplied }));
            }
            return variants.get(mask);
        };
        build.incomingNames = [...new Set(Object.values(build.skills)
            .flatMap((source) => source?.choices.map((choice) => choice.name) ?? []).filter(canReceive))];
    }
    return build;
}

async function initializeEnhancementCharacterPreview() {
    const panel = document.querySelector("#enhancement-simulator-panel");
    const canvas = document.querySelector("#enhancement-character-preview");
    const status = document.querySelector("#enhancement-character-preview-status");
    const areaHint = document.querySelector("#character-preview-area-hint");
    const roster = document.querySelector("#character-preview-roster");
    const rosterCount = document.querySelector("#character-preview-roster-count");
    const guardButton = document.querySelector("#character-preview-guard");
    const receiveButton = document.querySelector("#character-preview-receive");
    const receiveStatus = document.querySelector("#character-preview-receive-status");
    const touchControls = document.querySelector("#character-preview-touch");
    let receiveEnabled = false;
    const tierToggle = document.querySelector("#character-preview-tier-toggle");
    const alternateColorToggle = document.querySelector("#character-preview-alternate-toggle");
    if (!panel || !canvas || !status || !roster || !rosterCount || !tierToggle || !alternateColorToggle) {
        console.error("Unable to initialize the character preview: required elements are missing.");
        return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
        status.textContent = "無法建立角色預覽畫布";
        console.error("Unable to create the character preview canvas context.");
        return;
    }

    const directionLabels = {
        right: "右",
        upRight: "右上",
        up: "上",
        upLeft: "左上",
        left: "左",
        downLeft: "左下",
        down: "下",
        downRight: "右下"
    };
    const battleAssetPath = "./images/preview-battle/forest-battle";
    const kb2Input = createKB2Input();
    const thumbnailButtons = new Map();
    const characterNumber = (sprite) => Number(/^character(\d+)/.exec(sprite?.id || "")?.[1]);
    const assetVersion = "71";
    const bounds = { minX: 12, maxX: canvas.width - 12, minY: 12, maxY: canvas.height - 12 };
    let sprites = [];
    let baseSprites = [];
    let spritesById = new Map();
    let activeSprite = null;
    let previousStatus;
    let activeSheet = null;
    let selectedBaseSprite = null;
    let alternateColorEnabled = false;
    let premiumRoster = true;
    let battle = null;
    let battleLoading = false;
    let fighters;
    let atlas;
    let simulation;
    let loadout;
    const motion = {};
    let animationFrameId = null;
    let selectionRequest = 0;

    const toggleButton = document.querySelector("#toggle-enhancement-simulator");
    if (!toggleButton) {
        console.error("Unable to focus the character preview: toggle button is missing.");
        return;
    }
    toggleButton.addEventListener("click", () => {
        if (!panel.hidden) canvas.focus();
    });

    const previewCharacter = () => characters.find(({ id }) => id === comparisonStates[0].characterId);

    const updateStatus = (action, direction) => {
        if (!activeSprite) return;
        const labels = { idle: "待機中", walk: "移動中", run: "奔跑中", backoff: "後退中",
                         attackMelee: "近戰", attackRanged: "遠程", magic: "魔法", defense: "防禦", wounded: "受傷", defeated: "倒下" };
        const fx = atlas.magic[loadout?.magic?.element];
        if (simulation?.castFailed) labels.magic = "施法失敗";
        const note = fx?.loading ? "｜魔法素材載入中" : fx?.failed ? "｜魔法素材載入失敗"
            : simulation?.castNote ? "｜" + simulation.castNote
            : activeSprite.actions ? "" : "｜動作順序待核對";
        const nextStatus = `${activeSprite.label}｜${labels[action]}｜朝${directionLabels[direction]}${note}｜HP ${battle.playerHp}/${battle.playerMaxHp}`;
        if (previousStatus !== nextStatus) {
            status.textContent = nextStatus;
            previousStatus = nextStatus;
        }
    };

    const readLoadout = () => {
        const number = characterNumber(activeSprite);
        if (!loadout) {
            loadout = previewEquipment(previewCharacter(), fighters[number], number);
            loadout.receiveEnabled = receiveEnabled;
            areaHint.hidden = !loadout.magic?.area;
            if (loadout.magic) loadElementSheet("magic", atlas.magic, loadout.magic.element);
            if (loadout.boots && loadout.boots.level !== 9) {
                loadElementSheet("boots", atlas.bootSheets, loadout.boots.element);
            }
        }
        return loadout;
    };
    invalidatePreviewLoadout = () => { loadout = null; };

    let nextReceiveUpdate = 0;
    const updateReceiveStatus = (time) => {
        if (!receiveEnabled || time < nextReceiveUpdate) return;
        nextReceiveUpdate = time + 100;
        const build = readLoadout();
        const labels = build.incomingNames.map((name) => {
            const effect = battle.skills.current(name);
            const remaining = effect?.received ? " " + Math.ceil((effect.end - time) / 100) / 10 + "s" : "";
            const mismatch = isSeal(name) && !build.applicableSeals.has(name);
            return translate(name) + (mismatch ? " (" + translate("未套用對應裝備") + ")" : remaining);
        });
        const message = labels.length ? translate("靠近哥布林，未防住時判定") + " · " + labels.join(" / ")
            : translate("靠近哥布林就會受到攻擊。第一組可選擇限制或封鎖技能。");
        if (receiveStatus.textContent !== message) receiveStatus.textContent = message;
    };

    const clearPressedInputs = () => {
        kb2Input.clear();
        simulation?.clear();
    };

    const resetPreviewFight = () => {
        if (!battle || !activeSprite) return;
        const number = characterNumber(activeSprite);
        loadout = null;
        nextReceiveUpdate = 0;
        simulation = createPreviewSimulation({
            battle, atlas, sprite: activeSprite, manifest: spritesManifest, number, fighter: fighters[number],
            character: previewCharacter(), motion, bounds, input: kb2Input, readLoadout
        });
    };

    const loadImage = (source, version = assetVersion) => new Promise((resolve, reject) => {
        const image = new Image();
        image.addEventListener("load", () => resolve(image), { once: true });
        image.addEventListener("error", () => reject(new Error(`Unable to load image ${source}.`)), { once: true });
        const url = new URL(source, import.meta.url);
        url.searchParams.set("v", version);
        image.src = url.href;
    });

    // Decode the equipped element on demand. Lv.9 boots are in the base sheet.
    const loadElementSheet = async (kind, sheets, element) => {
        const fx = sheets[element] ??= {};
        if (!fx || fx.sheet || fx.loading) return;
        const slug = { 水: "water", 火: "fire", 土: "earth", 風: "wind" }[element];
        fx.loading = true;
        try {
            fx.sheet = await loadImage("./images/preview-battle/forest-" + kind + "-" + slug + ".png", "1");
            fx.failed = false;
        } catch (error) {
            fx.failed = true;
            console.error(error);
        } finally {
            fx.loading = false;
        }
    };

    const loadSpriteSheet = async (sprite) => {
        const image = await loadImage(sprite.src);
        if (image.naturalWidth !== sprite.width || image.naturalHeight !== sprite.height) {
            throw new Error(`Unexpected sprite sheet dimensions for ${sprite.id}.`);
        }

        return image;
    };

    const drawThumbnail = (button, sprite, sheet) => {
        const thumbnail = button.querySelector("canvas");
        const thumbnailContext = thumbnail.getContext("2d");
        if (!thumbnailContext) throw new Error(`Unable to create a thumbnail for ${sprite.id}.`);
        const [sourceX, sourceY, sourceWidth, sourceHeight] = sprite.thumbnail;
        thumbnailContext.imageSmoothingEnabled = false;
        thumbnailContext.drawImage(
            sheet,
            sourceX,
            sourceY,
            sourceWidth,
            sourceHeight,
            0,
            0,
            thumbnail.width,
            thumbnail.height
        );
    };

    const paused = () => panel.hidden || catalogView.hidden || document.hidden;
    const renderFrame = (timestamp) => {
        animationFrameId = null;
        if (paused() || !activeSprite || !activeSheet || !simulation) return;
        simulation.advance(timestamp);
        const time = simulation.time;
        const { frame, kind, direction } = simulation.pose;
        const spriteNumber = characterNumber(activeSprite);
        const [sourceX, sourceY, width, height, anchorX, anchorY] = activeSprite.frames[frame];
        context.imageSmoothingEnabled = false;
        battle.drawBackground();
        battle.drawGround(time, motion, simulation.boots);
        const goblinBehind = battle.y <= motion.y;
        if (goblinBehind) battle.drawGoblin(time);
        if (battle.skills.active("隱身斗篷")) context.globalAlpha = 0.38;
        context.drawImage(activeSheet, sourceX, sourceY, width, height,
            Math.round(motion.x - anchorX), Math.round(motion.y - anchorY), width, height);
        context.globalAlpha = 1;
        if (kind === "attackMelee" || kind === "attackRanged" || (kind === "defense" && spriteNumber === 18)) {
            battle.drawAttackEffect(motion, 1, spriteNumber, frame);
        }
        if (!goblinBehind) battle.drawGoblin(time);
        battle.drawEffects(time, motion, ((spriteNumber - 1) % characters.length) + 1, simulation.charging, simulation.boots);
        drawSkillEffects(context, time, battle.skills.effects, motion, battle, skillLabel, atlas.skills);
        updateStatus(kind, direction);
        updateReceiveStatus(time);
        animationFrameId = requestAnimationFrame(renderFrame);
    };

    const syncAnimation = () => {
        if (paused()) {
            if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
            animationFrameId = null;
            simulation?.pause();
            return;
        }
        if (!activeSheet || animationFrameId !== null) return;
        if (!battle) {
            if (battleLoading) return;
            battleLoading = true;
            status.textContent = "正在讀取森林戰鬥素材";
            const loadData = async (path) => {
                const response = await fetchWithTimeout(new URL(path, import.meta.url));
                if (!response.ok) throw new Error("Preview battle assets could not be loaded.");
                return response.json();
            };
            Promise.all([
                loadImage(battleAssetPath + ".webp", "2"),
                loadImage("./images/preview-battle/machi-forest.webp", "1"),
                loadImage("./images/preview-battle/forest-attack-effects.webp", "1"),
                loadData(battleAssetPath + ".json?v=7"),
                loadData("./data/preview-fighters.json?v=1"),
                loadImage("./images/preview-battle/forest-hud.png", "1"),
                loadData("./images/preview-battle/forest-hud.json?v=1"),
                loadData("./images/preview-battle/forest-magic.json?v=1"),
                loadImage("./images/preview-battle/forest-skills.png", "1"),
                loadData("./images/preview-battle/forest-skills.json?v=1"),
                loadImage("./images/preview-battle/forest-guard.png", "1"),
                loadData("./images/preview-battle/forest-guard.json?v=1"),
                loadData("./images/preview-battle/forest-boots.json?v=1")
            ]).then(([sheet, floor, attackSheet, battleData, profiles, hudSheet, hudData, magic,
                skillSheet, skills, guardSheet, guardFrames, bootLevels]) => {
                atlas = { ...battleData, magic, hud: { sheet: hudSheet, pointer: hudData.pointer },
                    skills: { ...skills, sheet: skillSheet }, guard: { frames: guardFrames, sheet: guardSheet },
                    bootLevels, bootSheets: {} };
                fighters = profiles;
                battle = createPreviewBattle(context, sheet, atlas, floor, attackSheet);
                resetPreviewFight();
                syncAnimation();
            }).catch((error) => {
                status.textContent = "森林戰鬥素材載入失敗";
                console.error(error);
            }).finally(() => { battleLoading = false; });
            return;
        }
        animationFrameId = requestAnimationFrame(renderFrame);
    };

    const selectSprite = async (sprite, button) => {
        const requestId = ++selectionRequest;
        previousStatus = undefined;
        clearPressedInputs();
        roster.querySelectorAll(".character-preview-option").forEach((option) => {
            option.setAttribute("aria-pressed", String(option === button));
        });
        activeSprite = null;
        simulation = null;
        activeSheet = null;
        context.clearRect(0, 0, canvas.width, canvas.height);
        status.textContent = `讀取${sprite.label}圖集中...`;
        try {
            const sheet = await loadSpriteSheet(sprite);
            if (requestId !== selectionRequest) return;
            activeSprite = sprite;
            activeSheet = sheet;
            resetPreviewFight();
            syncAnimation();
        } catch (error) {
            if (requestId !== selectionRequest) return;
            status.textContent = `${sprite.label}圖集載入失敗`;
            console.error("Unable to load a character for the preview.", error);
        }
    };

    const selectBaseSprite = (sprite) => {
        selectedBaseSprite = sprite;
        const alternateSprite = spritesById.get(`${sprite.id}_1`);
        if (!alternateSprite) alternateColorEnabled = false;
        alternateColorToggle.disabled = !alternateSprite;
        alternateColorToggle.setAttribute("aria-pressed", String(Boolean(alternateSprite && alternateColorEnabled)));
        void selectSprite(
            alternateSprite && alternateColorEnabled ? alternateSprite : sprite,
            thumbnailButtons.get(sprite.id)
        );
    };

    alternateColorToggle.addEventListener("click", () => {
        if (!selectedBaseSprite) return;
        const alternateSprite = spritesById.get(`${selectedBaseSprite.id}_1`);
        if (!alternateSprite) return;
        alternateColorEnabled = !alternateColorEnabled;
        alternateColorToggle.setAttribute("aria-pressed", String(alternateColorEnabled));
        void selectSprite(
            alternateColorEnabled ? alternateSprite : selectedBaseSprite,
            thumbnailButtons.get(selectedBaseSprite.id)
        );
        canvas.focus({ preventScroll: true });
    });

    const advanceBeforeInput = () => {
        if (!paused()) simulation?.advance(performance.now());
    };
    const pickMagic = (anchor, open = true) => {
        if (!simulation || paused()) return true;
        if (readLoadout().magic || comparisonStates[0].locked) return false;
        if (!open) return true;
        const active = simulation;
        renderEquipmentPicker(0, "magic", anchor, () => {
            if (paused() || simulation !== active) return;
            canvas.focus({ preventScroll: true });
            advanceBeforeInput();
            kb2Input.keyDown("KeyR");
            kb2Input.keyUp("KeyR");
        });
        return true;
    };
    document.addEventListener("keydown", (event) => {
        if (paused() || document.activeElement !== canvas || !simulation
            || event.ctrlKey || event.metaKey || event.altKey) return;
        advanceBeforeInput();
        if (event.code === "KeyR" && (event.repeat || pickMagic(canvas))) {
            event.preventDefault();
            return;
        }
        if (kb2Input.keyDown(event.code)) event.preventDefault();
    });
    document.addEventListener("keyup", (event) => {
        if (document.activeElement !== canvas) return;
        advanceBeforeInput();
        if (kb2Input.keyUp(event.code)) event.preventDefault();
    });
    canvas.addEventListener("blur", clearPressedInputs);
    window.addEventListener("blur", clearPressedInputs);
    document.addEventListener("visibilitychange", syncAnimation);
    canvas.addEventListener("pointerdown", () => canvas.focus({ preventScroll: true }));
    if (touchControls) bindPreviewTouch(canvas, touchControls, kb2Input, advanceBeforeInput, pickMagic);
    receiveButton?.addEventListener("click", () => {
        advanceBeforeInput();
        receiveEnabled = !receiveEnabled;
        nextReceiveUpdate = 0;
        receiveButton.setAttribute("aria-pressed", String(receiveEnabled));
        receiveStatus.hidden = !receiveEnabled;
        if (loadout) loadout.receiveEnabled = receiveEnabled;
        battle?.setReceive(receiveEnabled);
        canvas.focus({ preventScroll: true });
    });
    guardButton?.addEventListener("click", () => {
        canvas.focus({ preventScroll: true });
        advanceBeforeInput();
        kb2Input.keyDown("Space");
        kb2Input.keyUp("Space");
    });
    const panelObserver = new MutationObserver(syncAnimation);
    panelObserver.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    panelObserver.observe(catalogView, { attributes: true, attributeFilter: ["hidden"] });

    let spritesManifest;
    const isValidActionMap = (actionMap, frameCount, exactLength) => (
        actionMap
        && spritesManifest.directions.every((direction) => {
            const frames = actionMap[direction];
            return Array.isArray(frames)
                && (exactLength === null
                    ? frames.length > 0 && frames.length <= 32
                    : frames.length === exactLength)
                && frames.every((frameIndex) => (
                    Number.isInteger(frameIndex)
                    && frameIndex >= 0
                    && frameIndex < frameCount
                ));
        })
    );
    try {
        const response = await fetchWithTimeout(new URL(`./data/character-preview-sprites.json?v=${assetVersion}`, import.meta.url));
        if (!response.ok) throw new Error(`Character sprite manifest request failed: ${response.status}`);
        spritesManifest = await response.json();
        if (
            !Array.isArray(spritesManifest.sprites)
            || !Array.isArray(spritesManifest.directions)
            || spritesManifest.directions.length !== 8
            || spritesManifest.framesPerDirection !== 4
            || !spritesManifest.actions
            || !spritesManifest.thumbnailSheet
            || !Number.isInteger(spritesManifest.thumbnailWidth)
            || !Number.isInteger(spritesManifest.thumbnailHeight)
            || ["idle", "walk", "run"].some((action) => (
                !isValidActionMap(spritesManifest.actions[action], action === "run" ? 80 : 56, spritesManifest.framesPerDirection)
            ))
            || spritesManifest.sprites.some((sprite) => (
                !Array.isArray(sprite.frames)
                || sprite.frames.length < 56
                || sprite.frames.some((frame) => (
                    !Array.isArray(frame)
                    || frame.length !== 6
                    || frame.some((value) => !Number.isFinite(value))
                    || !Number.isInteger(frame[0])
                    || !Number.isInteger(frame[1])
                    || !Number.isInteger(frame[2])
                    || !Number.isInteger(frame[3])
                    || frame[0] < 0
                    || frame[1] < 0
                    || frame[2] <= 0
                    || frame[3] <= 0
                    || frame[0] + frame[2] > sprite.width
                    || frame[1] + frame[3] > sprite.height
                    || frame[4] < 0
                    || frame[4] > frame[2]
                    || frame[5] < 0
                    || frame[5] > frame[3]
                ))
                || (sprite.actions && (
                    Object.keys(sprite.actions).some((action) => !["idle", "walk", "attackMelee", "attackRanged", "defense"].includes(action))
                    || Object.entries(sprite.actions).some(([action, actionMap]) => (
                        !isValidActionMap(actionMap, sprite.frames.length, null)
                    ))
                ))
                || !Array.isArray(sprite.thumbnail)
                || sprite.thumbnail.length !== 4
            ))
        ) {
            throw new Error("Character sprite manifest has an invalid frame layout.");
        }
        sprites = spritesManifest.sprites;
        spritesById = new Map(sprites.map((sprite) => [sprite.id, sprite]));
        baseSprites = sprites.filter((sprite) => !sprite.shadowOnly && !sprite.id.endsWith("_1"));
    } catch (error) {
        status.textContent = "角色圖集名單載入失敗";
        console.error("Unable to load the character sprite manifest.", error);
        return;
    }

    let thumbnailSheet = null;
    try {
        thumbnailSheet = await loadImage(spritesManifest.thumbnailSheet);
        if (
            thumbnailSheet.naturalWidth !== spritesManifest.thumbnailWidth
            || thumbnailSheet.naturalHeight !== spritesManifest.thumbnailHeight
        ) {
            throw new Error("Character thumbnail sheet dimensions do not match the manifest.");
        }
    } catch (error) {
        console.error("Unable to load the character thumbnail sheet.", error);
    }

    const renderRoster = () => {
        const fragment = document.createDocumentFragment();
        thumbnailButtons.clear();
        const visibleSprites = baseSprites.filter((sprite) => {
            const number = characterNumber(sprite);
            return premiumRoster ? number >= 13 && number <= 24 : number >= 1 && number <= 12;
        });
        visibleSprites.forEach((sprite) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "character-preview-option";
            button.setAttribute("aria-pressed", "false");
            button.dataset.spriteId = sprite.id;
            button.setAttribute("aria-label", sprite.label);
            const thumbnail = document.createElement("canvas");
            thumbnail.width = 64;
            thumbnail.height = 80;
            thumbnail.setAttribute("aria-hidden", "true");
            const label = document.createElement("span");
            label.textContent = sprite.label;
            button.append(thumbnail, label);
            button.addEventListener("click", () => {
                const characterId = (characterNumber(sprite) - 1) % characters.length + 1;
                selectCharacter(characterId, 0);
                canvas.focus({ preventScroll: true });
            });
            thumbnailButtons.set(sprite.id, button);
            fragment.append(button);
        });
        roster.replaceChildren(fragment);
        rosterCount.textContent = thumbnailSheet
            ? `${visibleSprites.length} 個角色`
            : `${visibleSprites.length} 個角色；縮圖載入失敗`;
        if (thumbnailSheet) {
            visibleSprites.forEach((sprite) => drawThumbnail(thumbnailButtons.get(sprite.id), sprite, thumbnailSheet));
        }
    };

    tierToggle.addEventListener("click", () => {
        const { characterId, normalCharacter } = comparisonStates[0];
        selectCharacter(characterId, 0, !normalCharacter);
        canvas.focus({ preventScroll: true });
    });
    syncPrimaryPreviewCharacter = () => {
        const { characterId, normalCharacter } = comparisonStates[0];
        if (!thumbnailButtons.size || premiumRoster !== !normalCharacter) {
            premiumRoster = !normalCharacter;
            tierToggle.textContent = premiumRoster ? "高角" : "普角";
            tierToggle.setAttribute("aria-pressed", String(premiumRoster));
            renderRoster();
        }
        const number = characterId + (normalCharacter ? 0 : characters.length);
        const sprite = spritesById.get(`character${number}`);
        if (sprite && sprite !== selectedBaseSprite) selectBaseSprite(sprite);
    };
    syncPrimaryPreviewCharacter();
}

function handleCompareToggle() {
    if (!currencyPanel.hidden) {
        currencyPanel.hidden = true;
        catalogView.hidden = false;
        currencyToggle.setAttribute("aria-pressed", "false");
        return;
    }
    toggleComparePanel();
}

function toggleCurrencyView() {
    const showCurrency = currencyPanel.hidden;
    if (showCurrency) showCardCatalog(null);
    currencyPanel.hidden = !showCurrency;
    catalogView.hidden = showCurrency;
    currencyToggle.setAttribute("aria-pressed", String(showCurrency));
}

function calculateCardValue(quantity, card, targetCurrency) {
    const priceInput = document.querySelector('[data-card-price="' + card + '"]');
    const rawPrice = priceInput && priceInput.value !== "" ? Number(priceInput.value) : CARD_HKD_PRICE_PER_10K[card];
    const price = Number.isFinite(rawPrice) ? Math.max(0, rawPrice) : CARD_HKD_PRICE_PER_10K[card];
    const valueInHkd = quantity * price / 10000;
    return valueInHkd * exchangeRates[targetCurrency] / exchangeRates.HKD;
}

function renderCurrencyValues(cardElement, valuesByCurrency, baseCurrency) {
    const orderedCurrencies = [baseCurrency, ...Object.keys(CURRENCIES).filter((currency) => currency !== baseCurrency)];
    cardElement.querySelector("[data-currency-primary]").textContent = formatCurrency(valuesByCurrency[baseCurrency], baseCurrency);
    const secondaryRows = cardElement.querySelectorAll("[data-currency-secondary]");
    orderedCurrencies.slice(1).forEach((currency, index) => {
        const row = secondaryRows[index];
        row.querySelector("span").textContent = CURRENCIES[currency].label;
        row.querySelector("output").textContent = formatCurrency(valuesByCurrency[currency], currency);
    });
}

function calculateDingDangValue(quantity, targetCurrency) {
    const input = document.querySelector("#dingdang-price");
    const rawPrice = input && input.value !== "" ? Number(input.value) : DINGDANG_PRICE;
    const price = Number.isFinite(rawPrice) ? Math.max(0, rawPrice) : DINGDANG_PRICE;
    const selected = document.querySelector("#dingdang-price-currency")?.value || "HKD";
    const sourceCurrency = Object.hasOwn(CURRENCIES, selected) ? selected : "HKD";
    return quantity * price / DINGDANG_UNIT
        * exchangeRates[targetCurrency] / exchangeRates[sourceCurrency];
}

function calculateTotalValue(cardValues) {
    return Object.values(cardValues).reduce((total, value) => total + value, 0);
}

function formatCurrency(value, currency, maximumFractionDigits = 3) {
    const amount = new Intl.NumberFormat("zh-TW", {
        minimumFractionDigits: 2,
        maximumFractionDigits
    }).format(value);
    return `${CURRENCIES[currency].symbol}${amount}`;
}

function isValidExchangeRateData(data) {
    return data?.result === "success"
        && data.base_code === "TWD"
        && Number.isFinite(Number(data.rates?.HKD))
        && Number(data.rates.HKD) > 0
        && Number.isFinite(Number(data.rates?.CNY))
        && Number(data.rates.CNY) > 0;
}

function applyExchangeRateData(data) {
    exchangeRates = {
        TWD: 1,
        HKD: Number(data.rates.HKD),
        CNY: Number(data.rates.CNY)
    };
    exchangeRateUpdatedAt = data.time_last_update_utc || "";
}

function formatExchangeRateDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "日期未知" : date.toLocaleDateString("zh-TW");
}

function loadCachedExchangeRateData() {
    try {
        const cached = JSON.parse(localStorage.getItem(EXCHANGE_RATE_CACHE_KEY));
        return isValidExchangeRateData(cached) ? cached : null;
    } catch {
        return null;
    }
}

async function loadExchangeRates() {
    const cached = loadCachedExchangeRateData();
    if (cached) {
        applyExchangeRateData(cached);
        const nextUpdate = Number(cached.time_next_update_unix) * 1000;
        if (nextUpdate > Date.now()) {
            exchangeRateStatus.textContent = `匯率更新：${formatExchangeRateDate(exchangeRateUpdatedAt)}（每日更新）`;
            updateCurrencyCalculator();
            return;
        }
    }

    try {
        const response = await fetchWithTimeout(EXCHANGE_RATE_URL, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!isValidExchangeRateData(data)) throw new Error("Invalid exchange rate data");
        applyExchangeRateData(data);
        localStorage.setItem(EXCHANGE_RATE_CACHE_KEY, JSON.stringify(data));
        exchangeRateStatus.textContent = `匯率更新：${formatExchangeRateDate(exchangeRateUpdatedAt)}（每日更新）`;
    } catch (error) {
        if (cached) {
            exchangeRateStatus.textContent = `連線失敗，使用快取匯率（${formatExchangeRateDate(exchangeRateUpdatedAt)}）`;
        } else {
            exchangeRateStatus.textContent = "匯率服務暫不可用，使用內建參考匯率";
        }
        console.warn("Unable to refresh currency exchange rates:", error);
    }
    updateCurrencyCalculator();
}

function updateCurrencyCalculator() {
    const cardValues = Object.fromEntries(Object.keys(CURRENCIES).map((currency) => [currency, {}]));

    for (const card of Object.keys(CARD_HKD_PRICE_PER_10K)) {
        const input = document.querySelector(`[data-currency-input="${card}"]`);
        const rawQuantity = input.value === "" ? 0 : Number(input.value);
        const quantity = Number.isFinite(rawQuantity) ? Math.max(0, Math.trunc(rawQuantity)) : 0;
        if (input.value !== "" && input.value !== String(quantity)) input.value = String(quantity);
        const valuesByCurrency = {};
        for (const currency of Object.keys(CURRENCIES)) {
            const value = calculateCardValue(quantity, card, currency);
            cardValues[currency][card] = value;
            valuesByCurrency[currency] = value;
        }
        renderCurrencyValues(input.closest(".currency-card"), valuesByCurrency, "HKD");
    }

    const dingdangInput = document.querySelector("#currency-dingdang");
    const rawDingDangQuantity = dingdangInput.value === "" ? 0 : Number(dingdangInput.value);
    const dingdangQuantity = Number.isFinite(rawDingDangQuantity) ? Math.max(0, Math.trunc(rawDingDangQuantity)) : 0;
    if (dingdangInput.value !== "" && dingdangInput.value !== String(dingdangQuantity)) {
        dingdangInput.value = String(dingdangQuantity);
    }
    const dingdangValuesByCurrency = {};
    for (const currency of Object.keys(CURRENCIES)) {
        const value = calculateDingDangValue(dingdangQuantity, currency);
        cardValues[currency].dingdang = value;
        dingdangValuesByCurrency[currency] = value;
    }
    renderCurrencyValues(dingdangInput.closest(".currency-card"), dingdangValuesByCurrency, "HKD");
    const dingdangUnitValues = Object.keys(CURRENCIES).map((currency) => formatCurrency(
        calculateDingDangValue(DINGDANG_UNIT, currency),
        currency
    ));
    document.querySelector('[data-currency-rate="dingdang"]').textContent = `每 1,000 萬約 ${dingdangUnitValues.join(" · ")}`;

    for (const currency of Object.keys(CURRENCIES)) {
        const value = calculateTotalValue(Object.values(cardValues[currency]));
        document.querySelector(`#currency-total-${currency.toLowerCase()}`).textContent = formatCurrency(value, currency, 2);
    }
}

function wearCard(card) {
    const comparisonIndex = comparisonStates.findIndex((state) => !state.locked);
    if (comparisonIndex < 0) return;
    const slot = equipmentSlotForCard(card);
    comparisonStates[comparisonIndex].slots[slot] = { card, level: equipmentLevel.value, isBlack: false };
    comparisonStates[comparisonIndex].equipmentApplied[slot] = true;
    renderCompareSlots();
    renderCards();
    if (comparePanel.hidden) toggleComparePanel();
}

function renderCompareSlots() {
    comparisonStates.forEach((_, comparisonIndex) => renderCompareSet(comparisonIndex));
}

function renderCompareSet(comparisonIndex) {
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    if (!panel || !state) return;
    for (const [slot, selection] of Object.entries(state.slots)) {
        const content = panel.querySelector(`[data-slot="${slot}"] .compare-slot-content`);
        if (!selection) {
            const openPicker = document.createElement("button");
            openPicker.className = "compare-empty-open";
            openPicker.type = "button";
            openPicker.disabled = state.locked;
            openPicker.setAttribute("aria-label", `選擇${slot === "magic" ? "魔法" : slot === "weapon" ? "武器" : "防具"}裝備`);
            const placeholder = document.createElement("img");
            placeholder.className = "compare-empty-art";
            placeholder.src = new URL("./images/card_effects/未啟用卡牌位置.png", import.meta.url).href;
            placeholder.alt = "未穿戴裝備卡";
            openPicker.append(placeholder);
            openPicker.addEventListener("click", () => renderEquipmentPicker(comparisonIndex, slot, openPicker));
            content.replaceChildren(openPicker);
            content.className = "compare-slot-content is-empty";
            continue;
        }

        content.className = "compare-slot-content";
        const card = selection.card;
        const art = document.createElement("div");
        art.className = "compare-art card-art";
        addArtwork(art, card, selection.level, selection.isBlack);
        if (!state.locked) {
            makeArtworkInteractive(art, `卸下${card.name_zh || card.name_en || "裝備"}`, () => {
                state.slots[slot] = null;
                renderCompareSlots();
                renderCards();
            });
        }
        const details = document.createElement("div");
        details.className = "compare-card-details";
        const name = document.createElement("strong");
        name.textContent = card.name_zh || card.name_en;
        const level = document.createElement("span");
        level.textContent = `LV. ${selection.level}`;
        details.append(name, level);
        const removeButton = document.createElement("button");
        removeButton.className = "compare-remove";
        removeButton.type = "button";
        removeButton.textContent = "卸下";
        removeButton.disabled = state.locked;
        removeButton.addEventListener("click", () => {
            if (state.locked) return;
            state.slots[slot] = null;
            state.equipmentApplied[slot] = false;
            renderCompareSlots();
            renderCards();
        });
        const heading = document.createElement("div");
        heading.className = "compare-card-heading";
        heading.append(details, removeButton);
        content.replaceChildren(art, heading);
        const effects = createEffectList(card, selection.level);
        if (effects) content.append(effects);
        else {
            const note = document.createElement("p");
            note.className = "compare-level-note";
            const hasNoBaseStats = !Object.keys(getStatsForLevel(card, selection.level)).length && !getCustomStatLines(card).length;
            note.textContent = hasNoBaseStats ? "一般能力資料待更新" : "能力資料僅適用第 9 級";
            content.append(note);
        }
    }
    renderPetSlot(panel, state, comparisonIndex);
    renderCompareTotals(comparisonIndex);
    renderCompareActivation(comparisonIndex);
    renderCharacterPanel(comparisonIndex);
}

function petArtwork(pet) {
    const image = document.createElement("img");
    image.src = new URL(`images_global_card_card_image_pet_l_${pet.art}.png`, ART_BASE_URL).href;
    image.alt = pet.name;
    image.loading = "lazy";
    image.decoding = "async";
    return image;
}

function renderPetSlot(panel, state, comparisonIndex) {
    const content = panel.querySelector(".compare-pet .compare-slot-content");
    const pick = document.createElement("button");
    pick.type = "button";
    pick.className = "compare-empty-open";
    pick.disabled = state.locked;
    pick.setAttribute("aria-label", "選擇寵物卡");
    pick.addEventListener("click", () => renderEquipmentPicker(comparisonIndex, "pet", pick));
    const image = state.pet ? petArtwork(state.pet) : document.createElement("img");
    image.className = "compare-empty-art";
    if (!state.pet) {
        image.src = new URL("./images/card_effects/未啟用卡牌位置.png", import.meta.url).href;
        image.alt = "未配置寵物卡";
    }
    pick.append(image);
    content.replaceChildren(pick);
    if (!state.pet) return;

    const heading = document.createElement("div");
    heading.className = "compare-card-heading";
    const name = document.createElement("strong");
    name.textContent = state.pet.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "compare-remove";
    remove.disabled = state.locked;
    remove.textContent = "卸下";
    remove.addEventListener("click", () => {
        state.pet = null;
        renderPetSlot(panel, state, comparisonIndex);
        renderCompareActivation(comparisonIndex);
        content.querySelector("button")?.focus();
    });
    heading.append(name, remove);
    const description = document.createElement("p");
    description.className = "compare-pet-description";
    description.textContent = state.pet.description || "已收錄卡面，能力說明待核對。";
    const details = document.createElement("div");
    details.className = "compare-pet-details";
    details.append(heading, description);
    content.append(details);
}

function closeEquipmentPicker() {
    if (equipmentPickerDialog.open) equipmentPickerDialog.close();
    equipmentPickerAnchor = null;
    equipmentPickerGrid.replaceChildren();
}

function positionEquipmentPicker(anchor) {
    const anchorRect = anchor.getBoundingClientRect();
    const pickerRect = equipmentPickerDialog.getBoundingClientRect();
    const edge = 8;
    const left = Math.min(
        Math.max(edge, anchorRect.left + (anchorRect.width - pickerRect.width) / 2),
        Math.max(edge, document.documentElement.clientWidth - pickerRect.width - edge)
    );
    const top = Math.min(
        Math.max(edge, anchorRect.top + (anchorRect.height - pickerRect.height) / 2),
        Math.max(edge, window.innerHeight - pickerRect.height - edge)
    );
    equipmentPickerDialog.style.left = `${left}px`;
    equipmentPickerDialog.style.top = `${top}px`;
}

function repositionOpenEquipmentPicker() {
    if (equipmentPickerDialog.open && equipmentPickerAnchor) positionEquipmentPicker(equipmentPickerAnchor);
}

function renderEquipmentPicker(comparisonIndex, slot, anchor, onEquip) {
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    if (!panel || !state || state.locked) return;

    equipmentPickerAnchor = anchor;
    equipmentPickerGrid.classList.toggle("is-pet-picker", slot === "pet");
    if (slot === "pet") {
        equipmentPickerTitle.textContent = "選擇寵物卡";
        equipmentPickerGrid.replaceChildren(...previewPets.map((pet) => {
            const option = document.createElement("button");
            option.type = "button";
            option.className = "equipment-picker-option equipment-pet-option";
            option.setAttribute("aria-label", pet.name);
            option.title = pet.name;
            const art = document.createElement("div");
            art.className = "card-art equipment-picker-card-art";
            art.append(petArtwork(pet));
            const label = document.createElement("span");
            label.className = "equipment-pet-label";
            label.textContent = pet.name;
            option.append(art, label);
            option.addEventListener("click", () => {
                closeEquipmentPicker();
                state.pet = pet;
                renderPetSlot(panel, state, comparisonIndex);
                renderCompareActivation(comparisonIndex);
                panel.querySelector(".compare-pet .compare-empty-open")?.focus();
            });
            return option;
        }));
        if (!equipmentPickerDialog.open) equipmentPickerDialog.show();
        positionEquipmentPicker(anchor);
        return;
    }
    const slotName = slot === "magic" ? "魔法" : slot === "weapon" ? "武器" : "防具";
    equipmentPickerTitle.textContent = onEquip ? "裝備至第一組並試放" : `選擇${slotName}裝備`;

    const subtypeOrder = slot === "magic"
        ? ["magic"]
        : slot === "weapon" ? ["axe", "bow", "sword", "wand"] : ["boots", "pendant", "armor", "shield"];
    const elementOrder = ["水", "火", "土", "風"];
    const pickerGrid = document.createElement("div");
    pickerGrid.className = "equipment-picker-grid";
    const availableCards = cards.filter((card) => equipmentSlotForCard(card) === slot).sort((first, second) => {
        const elementDifference = elementOrder.indexOf(first.element) - elementOrder.indexOf(second.element);
        return elementDifference || subtypeOrder.indexOf(first.art_subtype) - subtypeOrder.indexOf(second.art_subtype);
    });
    for (const card of availableCards) {
        const option = document.createElement("button");
        option.className = "equipment-picker-option";
        option.type = "button";
        option.setAttribute("aria-label", `穿戴${card.name_zh || card.name_en || "裝備"}`);
        option.title = card.name_zh || card.name_en || "裝備";
        const cardArtwork = document.createElement("div");
        cardArtwork.className = "card-art equipment-picker-card-art";
        addArtwork(cardArtwork, card, equipmentLevel.value);
        option.append(cardArtwork);
        const thumbnailFilename = artworkFor(card, "s", equipmentLevel.value);
        if (thumbnailFilename) {
            const image = document.createElement("img");
            image.className = "equipment-picker-thumbnail";
            image.src = new URL(thumbnailFilename, ART_BASE_URL).href;
            image.alt = "";
            image.loading = "lazy";
            image.decoding = "async";
            option.append(image);
        }
        option.addEventListener("click", () => {
            closeEquipmentPicker();
            state.slots[slot] = { card, level: equipmentLevel.value, isBlack: false };
            state.equipmentApplied[slot] = true;
            renderCompareSlots();
            renderCards();
            onEquip?.();
        });
        pickerGrid.append(option);
    }
    equipmentPickerGrid.replaceChildren(...pickerGrid.children);
    if (!equipmentPickerDialog.open) equipmentPickerDialog.show();
    positionEquipmentPicker(anchor);
}

function comparisonActivation(comparisonIndex) {
    const state = comparisonStates[comparisonIndex];
    return calculateRoomActivation(state.slots, selectedCharacterElement(comparisonIndex), state.pet?.art === "penguin");
}

function renderCompareActivation(comparisonIndex) {
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    if (!panel || !state) return;
    if (comparisonIndex === 0) invalidatePreviewLoadout?.();
    const rates = comparisonActivation(comparisonIndex);
    for (const slot of Object.keys(ROOM_ACTIVATION)) {
        const cell = panel.querySelector(`#compare-activation-list${comparisonIndex ? "-2" : ""} [data-slot="${slot}"]`);
        const selection = state.slots[slot];
        if (!selection) {
            cell.replaceChildren(document.createTextNode("--"));
            continue;
        }

        const toggleLabel = document.createElement("label");
        toggleLabel.className = "black-card-toggle";
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = Boolean(selection.isBlack);
        toggle.setAttribute("aria-label", `${slot} 黑卡`);
        toggle.addEventListener("change", () => {
            selection.isBlack = toggle.checked;
            renderCompareSlots();
        });
        const toggleText = document.createElement("span");
        toggleText.textContent = "黑卡";
        toggleLabel.append(toggle, toggleText);

        const rate = document.createElement("strong");
        rate.className = "activation-rate-value";
        const { effective, withoutPet, petBonus } = rates[slot];
        // GMApp shows room values up to 110. This preview shows the effective probability.
        rate.textContent = `${effective}%`;
        if (petBonus) {
            const breakdown = document.createElement("span");
            breakdown.className = "activation-pet-breakdown";
            const bonus = document.createElement("span");
            bonus.className = "activation-pet-bonus";
            bonus.textContent = `+${petBonus}`;
            breakdown.append(`(${withoutPet}`, bonus, ")");
            rate.append(breakdown);
        }
        cell.replaceChildren(toggleLabel, rate);
    }
}

function calculateRoomActivation(slots, characterElement, magicPenguin) {
    const equipped = Object.keys(ROOM_ACTIVATION).map((slot) => slots[slot]);
    const complete = equipped.every(Boolean);
    const sameElement = complete && equipped.every(({ card }) => card.element === equipped[0].card.element);
    const allGold = complete && equipped.every(({ isBlack }) => !isBlack);
    const outfitBonus = (sameElement ? 10 : 0) + (allGold ? 10 : 0);
    return Object.fromEntries(Object.entries(ROOM_ACTIVATION).map(([slot, { base, max }]) => {
        const selection = slots[slot];
        if (!selection) return [slot, null];
        const goldBonus = selection.isBlack ? 0 : 10;
        const characterBonus = selection.card.element === characterElement ? 10 : 0;
        const withoutPet = base + goldBonus + characterBonus + outfitBonus;
        const petBonus = slot === "magic" && magicPenguin ? 10 : 0;
        const roomRate = Math.min(max, withoutPet + petBonus);
        return [slot, { roomRate, effective: Math.min(100, roomRate), withoutPet, petBonus }];
    }));
}

function selectedCharacterElement(comparisonIndex) {
    return characters.find((character) => character.id === comparisonStates[comparisonIndex].characterId)?.element;
}

function formatPercent(value) {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function getCardTotalStats(selection) {
    const baseStats = getStatsForLevel(selection.card, selection.level);
    const specialStats = getSelectedSpecialStats(selection.card, selection.level);
    const totals = new Map();
    for (const source of [baseStats, specialStats]) {
        if (!source || typeof source !== "object") continue;
        for (const [key, value] of Object.entries(source)) totals.set(key, (totals.get(key) || 0) + value);
    }
    return { baseStats, specialStats, totals };
}

function formatCharacterNumber(value) {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function formatAttackInterval(value) {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
}

function applyAttackDamageModifier(baseDamage, bonusPercent) {
    return Math.max(0, baseDamage + Math.round(baseDamage * bonusPercent / 100));
}

function calculateCharacterDamage(character, damageType, state) {
    const { normalCharacter } = state;
    const isRange = Boolean(character[`${damageType}Range`]);
    const baseDamages = isRange
        ? character[damageType]
        : [character[damageType][normalCharacter ? 0 : 1]];
    const hits = damageType === "melee" ? character.meleeHits || 1 : 1;
    const bonusPercent = getAppliedDamageBonusPercent(damageType, state);
    const bonuses = baseDamages.map((baseDamage) => Math.round(baseDamage * bonusPercent / 100));
    const values = baseDamages.map((baseDamage) => applyAttackDamageModifier(baseDamage, bonusPercent));
    return { baseDamages, bonuses, hits, values, bonusPercent };
}

function getAppliedDamageBonusPercent(damageType, state) {
    let bonusPercent = 0;
    for (const slot of ["weapon", "armor"]) {
        const selection = state.slots[slot];
        if (!state.equipmentApplied[slot] || !selection) continue;
        if (slot === "weapon") {
            const subtype = selection.card.art_subtype;
            if (["axe", "sword"].includes(subtype) && damageType !== "melee") continue;
            if (["bow", "wand"].includes(subtype) && damageType !== "ranged") continue;
        }
        const damageModifier = getCardTotalStats(selection).totals.get("attack_damage");
        if (typeof damageModifier !== "number") continue;
        if (slot === "armor" && damageModifier < 0) continue;
        bonusPercent += damageModifier;
    }
    return bonusPercent;
}

function getAppliedCharacterStatBonus(statKey, state, matchesSelection = (slot) => slot !== "magic") {
    let bonusPercent = 0;
    for (const slot of ["magic", "weapon", "armor"]) {
        const selection = state.slots[slot];
        if (!selection || !state.equipmentApplied[slot] || !matchesSelection(slot, selection)) continue;
        const bonus = getCardTotalStats(selection).totals.get(statKey);
        if (typeof bonus === "number") bonusPercent += bonus;
    }
    return bonusPercent;
}

function calculateCharacterAttackInterval(character, damageType, state) {
    const weaponTypes = damageType === "melee" ? ["axe", "sword"] : ["bow", "wand"];
    const matchesWeapon = (slot, selection) => slot === "weapon" && weaponTypes.includes(selection.card.art_subtype);
    const attackSpeedBonus = getAppliedCharacterStatBonus("attack_speed", state,
        (slot, selection) => slot === "armor" || matchesWeapon(slot, selection));
    const attackTimeBonus = getAppliedCharacterStatBonus("attack_time", state, matchesWeapon);
    const speedMultiplier = Math.max(0.01, 1 + attackSpeedBonus / 100);
    const timeMultiplier = Math.max(0.01, 1 + attackTimeBonus / 100);
    return character[`${damageType}Speed`] * timeMultiplier / speedMultiplier;
}

function getPotentialEquipmentStatProfiles() {
    const profiles = { magic: [], weapon: [], armor: [] };
    const levels = Array.from({ length: 9 }, (_, index) => String(index + 1));

    for (const card of cards) {
        const slot = equipmentSlotForCard(card);
        const parsedSpecial = parseEffectLines(getCardTextLines(card, "special"));
        const skillOptions = getCardSpecialSkillOptions(card).one;
        const skillStatKeys = getSkillStatKeys(skillOptions);
        const skillChoices = [null, ...skillOptions];

        for (const level of levels) {
            const baseStats = getStatsForLevel(card, level);
            for (const skill of skillChoices) {
                const specialStats = { ...parsedSpecial.values };
                skillStatKeys.forEach((key) => { specialStats[key] = undefined; });


                const stats = { ...baseStats };
                for (const [key, value] of Object.entries(specialStats)) {
                    if (typeof value !== "number") continue;
                    stats[key] = (stats[key] || 0) + scaleStatToLevel(value, level);
                }
                for (const [key, value] of Object.entries(getSkillVariantStats(skill, level))) {
                    stats[key] = (stats[key] || 0) + value;
                }
                profiles[slot].push({ subtype: card.art_subtype, stats });
            }
        }
    }

    return profiles;
}

function getCharacterStatMaximums() {
    if (characterStatMaximumsCache) return characterStatMaximumsCache;

    const profiles = getPotentialEquipmentStatProfiles();
    const normalizeMaximum = (value) => Number(value.toFixed(6));
    const readStat = (profile, key) => Number.isFinite(profile.stats[key]) ? profile.stats[key] : 0;
    const maximumContribution = (items, key) => Math.max(0, ...items.map((profile) => readStat(profile, key)));
    const weaponDamageBonus = (subtypes) => maximumContribution(
        profiles.weapon.filter((profile) => subtypes.includes(profile.subtype)),
        "attack_damage"
    );
    const armorDamageBonus = maximumContribution(profiles.armor, "attack_damage");
    const allDamage = (damageType, bonusPercent) => Math.max(...characters.map((character) => {
        const baseDamages = Array.isArray(character[damageType]) ? character[damageType] : [character[damageType]];
        const hits = damageType === "melee" ? character.meleeHits || 1 : 1;
        return Math.max(...baseDamages.map((damage) => applyAttackDamageModifier(damage, bonusPercent))) * hits;
    }));
    const maximumAttackInterval = (damageType) => {
        const weaponTypes = damageType === "melee" ? ["axe", "sword"] : ["bow", "wand"];
        // Armor attack speed only affects the denominator, so its minimum gives the longest interval.
        const minimumArmorAttackSpeed = Math.min(
            0,
            ...profiles.armor.map((profile) => readStat(profile, "attack_speed"))
        );
        const weaponChoices = [{ subtype: "", stats: {} }, ...profiles.weapon];
        let maximum = 0;

        for (const character of characters) {
            for (const weapon of weaponChoices) {
                const attackSpeedBonus = (weaponTypes.includes(weapon.subtype) ? readStat(weapon, "attack_speed") : 0)
                    + minimumArmorAttackSpeed;
                const attackTimeBonus = weaponTypes.includes(weapon.subtype) ? readStat(weapon, "attack_time") : 0;
                const speedMultiplier = Math.max(0.01, 1 + attackSpeedBonus / 100);
                const timeMultiplier = Math.max(
                    0.01,
                    1 + attackTimeBonus / 100
                );
                maximum = Math.max(
                    maximum,
                    character[`${damageType}Speed`] * timeMultiplier / speedMultiplier
                );
            }
        }
        return maximum;
    };

    // Stat bonuses combine independently across equipment slots, so their maxima can be summed directly.
    const maximumSpeedBonus = maximumContribution(profiles.weapon, "max_speed")
        + maximumContribution(profiles.armor, "max_speed");
    const maximumAccelerationBonus = maximumContribution(profiles.weapon, "acceleration")
        + maximumContribution(profiles.armor, "acceleration");
    const maximumMagicDamageBonus = maximumContribution(profiles.magic, "attack_damage");
    const magicDamageBonus = Math.trunc(MAGIC_DAMAGE_BASE * maximumMagicDamageBonus / 100);

    characterStatMaximumsCache = {
        meleeDamage: normalizeMaximum(allDamage("melee", weaponDamageBonus(["axe", "sword"]) + armorDamageBonus)),
        rangedDamage: normalizeMaximum(allDamage("ranged", weaponDamageBonus(["bow", "wand"]) + armorDamageBonus)),
        meleeAttackInterval: normalizeMaximum(maximumAttackInterval("melee")),
        rangedAttackInterval: normalizeMaximum(maximumAttackInterval("ranged")),
        magicDamage: normalizeMaximum(Math.max(0, MAGIC_DAMAGE_BASE + magicDamageBonus)),
        maxSpeed: normalizeMaximum(Math.max(...characters.map((character) => (
            Math.max(0, character.maxSpeed * (1 + maximumSpeedBonus / 100) * 10)
        )))),
        turnSpeed: normalizeMaximum(Math.max(...characters.map((character) => Math.max(0, character.turnSpeed * 10)))),
        acceleration: normalizeMaximum(Math.max(...characters.map((character) => (
            Math.max(0, character.acceleration * (1 + maximumAccelerationBonus / 100) * 10)
        )))),
        hp: normalizeMaximum(Math.max(...characters.map((character) => character.hp))),
        mp: normalizeMaximum(Math.max(...characters.map((character) => character.mp))),
        bp: normalizeMaximum(Math.max(...characters.map((character) => character.bp)))
    };
    return characterStatMaximumsCache;
}

function calculateGoblinHitDamage(character, state, damageType = "melee") {
    const characterDamage = character[damageType];
    const baseDamage = damageType === "ranged" && character.rangedRange
        ? Math.min(...characterDamage)
        : characterDamage[state.normalCharacter ? 0 : 1];
    const measuredDamage = damageType === "melee" && !state.normalCharacter
        ? ({ 1: 23, 3: 34 }[character.id] ?? null)
        : null;
    const baseGoblinDamage = measuredDamage ?? Math.round(baseDamage * (character.id === 1 ? 0.82 : 0.85));
    const bonusPercent = getAppliedDamageBonusPercent(damageType, state);
    const damage = bonusPercent < 0 ? applyAttackDamageModifier(baseGoblinDamage, bonusPercent)
        : baseGoblinDamage + Math.round(baseDamage * bonusPercent / 100 * 0.835);
    return Math.max(1, damage) * (damageType === "melee" ? character.meleeHits || 1 : 1);
}

function renderCharacterPanel(comparisonIndex) {
    if (comparisonIndex === 0) invalidatePreviewLoadout?.();
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    if (!panel || !state) return;
    const character = characters.find((item) => item.id === state.characterId);
    if (!character) return;
    const statMaximums = getCharacterStatMaximums();

    panel.querySelector(".character-stats-portrait").src = new URL(
        characterStatsPortraitArtwork(character), CHARACTER_ART_URL
    ).href;
    panel.querySelector(".character-stats-name").textContent = character.name;
    panel.querySelector(".character-stats-element").textContent = `${character.element}元素`;
    panel.querySelector(".character-tier-current").textContent = state.normalCharacter ? "普角" : "高角";
    panel.querySelector(".character-normal-toggle").checked = state.normalCharacter;

    for (const slot of ["magic", "weapon", "armor"]) {
        const button = panel.querySelector(`.character-equipment-toggle[data-slot="${slot}"]`);
        const selection = state.slots[slot];
        button.disabled = !selection;
        button.classList.toggle("has-card", Boolean(selection));
        button.classList.toggle("is-black", Boolean(selection?.isBlack));
        button.setAttribute("aria-pressed", String(Boolean(selection && state.equipmentApplied[slot])));
        button.setAttribute("aria-label", selection
            ? `${slot === "magic" ? "魔法" : slot === "weapon" ? "武器" : "防具"}：${selection.card.name_zh || selection.card.name_en}，能力${state.equipmentApplied[slot] ? "已套用" : "未套用"}`
            : `${slot === "magic" ? "魔法" : slot === "weapon" ? "武器" : "防具"}裝備欄空白`);
        button.classList.toggle("is-applied", Boolean(selection && state.equipmentApplied[slot]));
        button.replaceChildren();
        if (selection) {
            const filename = artworkFor(selection.card, "s", selection.level);
            if (filename) {
                const image = document.createElement("img");
                image.className = "character-equipment-icon";
                image.src = new URL(filename, ART_BASE_URL).href;
                image.alt = "";
                image.addEventListener("error", () => image.remove(), { once: true });
                button.append(image);
            }
        }
    }

    const meleeInterval = calculateCharacterAttackInterval(character, "melee", state);
    const rangedInterval = calculateCharacterAttackInterval(character, "ranged", state);
    const meleeBaseInterval = character.meleeSpeed;
    const rangedBaseInterval = character.rangedSpeed;
    const maxSpeedBase = Math.max(0, character.maxSpeed * 10);
    const maxSpeed = Math.max(0, character.maxSpeed * (1 + getAppliedCharacterStatBonus("max_speed", state) / 100) * 10);
    const accelerationBase = Math.max(0, character.acceleration * 10);
    const acceleration = Math.max(0, character.acceleration * (1 + getAppliedCharacterStatBonus("acceleration", state) / 100) * 10);
    const magicDamagePercent = getAppliedCharacterStatBonus("attack_damage", state, (slot) => slot === "magic");
    const magicDamageBonus = Math.trunc(MAGIC_DAMAGE_BASE * magicDamagePercent / 100);
    const magicDamage = Math.max(0, MAGIC_DAMAGE_BASE + magicDamageBonus);
    const rows = [
        { key: "meleeDamage", label: "近戰傷害", damageType: "melee", maximum: statMaximums.meleeDamage },
        { key: "rangedDamage", label: "遠程傷害", damageType: "ranged", maximum: statMaximums.rangedDamage },
        { key: "meleeAttackInterval", label: "近戰攻擊間隔", value: meleeInterval, baseValue: meleeBaseInterval, maximum: statMaximums.meleeAttackInterval, suffix: "秒/次", format: formatAttackInterval },
        { key: "rangedAttackInterval", label: "遠程攻擊間隔", value: rangedInterval, baseValue: rangedBaseInterval, maximum: statMaximums.rangedAttackInterval, suffix: "秒/次", format: formatAttackInterval },
        {
            key: "magicDamage",
            label: "魔法傷害",
            value: magicDamage,
            baseValue: MAGIC_DAMAGE_BASE,
            maximum: statMaximums.magicDamage,
            format: (value) => magicDamageBonus === 0
                ? formatCharacterNumber(value)
                : `${formatCharacterNumber(value)} (${MAGIC_DAMAGE_BASE}${magicDamageBonus > 0 ? "+" : ""}${magicDamageBonus})`
        },
        { key: "turnSpeed", label: "轉向速度", value: Math.max(0, character.turnSpeed * 10), maximum: statMaximums.turnSpeed, suffix: `/ ${formatCharacterNumber(statMaximums.turnSpeed)}` },
        { key: "maxSpeed", label: "最大速度", value: maxSpeed, maximum: statMaximums.maxSpeed, suffix: `/ ${formatCharacterNumber(statMaximums.maxSpeed)}` },
        { key: "acceleration", label: "加速度", value: acceleration, baseValue: accelerationBase, maximum: statMaximums.acceleration, suffix: `/ ${formatCharacterNumber(statMaximums.acceleration)}` },
        { key: "hp", label: "HP", value: character.hp, maximum: statMaximums.hp, fullWidth: true, meterTone: "hp" },
        { key: "mp", label: "MP", value: character.mp, maximum: statMaximums.mp, fullWidth: true, meterTone: "mp" },
        { key: "bp", label: "BP", value: character.bp, maximum: statMaximums.bp, fullWidth: true, meterTone: "bp" }
    ];
    const fragment = document.createDocumentFragment();
    for (const rowData of rows) {
        const row = document.createElement("div");
        row.className = "character-stat-row";
        row.dataset.statKey = rowData.key;
        if (rowData.fullWidth) row.classList.add("is-full-width");
        if (rowData.meterTone) row.dataset.meterTone = rowData.meterTone;
        const label = document.createElement("span");
        label.className = "character-stat-label";
        label.textContent = rowData.label;
        const value = document.createElement("strong");
        let meterValue = rowData.value;
        let meterBaseValue = rowData.baseValue ?? rowData.value;
        if (rowData.damageType) {
            const damage = calculateCharacterDamage(character, rowData.damageType, state);
            const hitLabel = damage.hits > 1 ? ` ×${damage.hits}` : "";
            const formatDamageRange = (values) => values.length > 1 && values[0] !== values[1]
                ? `${formatCharacterNumber(values[0])}–${formatCharacterNumber(values[1])}`
                : formatCharacterNumber(values[0]);
            const baseLabel = `${formatDamageRange(damage.baseDamages)}${hitLabel}`;
            const resultLabel = `${formatDamageRange(damage.values)}${hitLabel}`;
            const bonusLabel = formatDamageRange(damage.bonuses.map((bonus) => Math.abs(bonus)));
            if (damage.bonusPercent !== 0) {
                const exactValues = damage.baseDamages.map((baseDamage) => damage.bonusPercent < 0
                    ? baseDamage * (1 + damage.bonusPercent / 100)
                    : Math.abs(baseDamage * damage.bonusPercent / 100));
                value.title = `${baseLabel} × ${formatPercent(damage.bonusPercent < 0 ? 100 + damage.bonusPercent : damage.bonusPercent)}% = ${formatDamageRange(exactValues)}; 最終傷害採整數`;
            }
            value.textContent = damage.bonusPercent === 0
                ? baseLabel
                : damage.bonusPercent < 0
                    ? `${resultLabel} (${baseLabel} − ${bonusLabel})`
                    : `${resultLabel} (${baseLabel} + ${bonusLabel})`;
            meterValue = Math.max(...damage.values) * damage.hits;
            meterBaseValue = Math.max(...damage.baseDamages) * damage.hits;
        } else {
            value.textContent = `${(rowData.format || formatCharacterNumber)(rowData.value)}${rowData.suffix || ""}`;
        }
        const displayedValue = Math.max(0, Math.min(rowData.maximum, meterValue));
        const displayedBaseValue = Math.max(0, Math.min(rowData.maximum, meterBaseValue));
        const meter = document.createElement("div");
        meter.className = "character-stat-meter";
        meter.setAttribute("role", "meter");
        meter.setAttribute("aria-label", rowData.label);
        meter.setAttribute("aria-valuemin", "0");
        meter.setAttribute("aria-valuemax", String(rowData.maximum));
        meter.setAttribute("aria-valuenow", String(displayedValue));
        const baseFill = document.createElement("span");
        baseFill.className = "character-stat-meter-base";
        const changeFill = document.createElement("span");
        changeFill.className = "character-stat-meter-change";
        const stableValue = Math.min(displayedBaseValue, displayedValue);
        baseFill.style.width = `${stableValue / rowData.maximum * 100}%`;
        if (displayedValue !== displayedBaseValue) {
            changeFill.classList.add(displayedValue > displayedBaseValue ? "is-increase" : "is-decrease");
            changeFill.style.width = `${Math.abs(displayedValue - displayedBaseValue) / rowData.maximum * 100}%`;
        }
        meter.append(baseFill, changeFill);
        row.append(label, value, meter);
        fragment.append(row);
    }
    panel.querySelector(".character-stat-grid").replaceChildren(fragment);
    renderGoblinSummary(comparisonIndex);
}

function renderGoblinSummary(comparisonIndex) {
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    if (!panel || !state) return;
    const character = characters.find((item) => item.id === state.characterId);
    if (!character) return;
    const damageType = state.goblinDamageType === "ranged" ? "ranged" : "melee";
    const modeToggle = panel.querySelector(".goblin-damage-mode-toggle");
    const nextDamageType = damageType === "ranged" ? "melee" : "ranged";
    modeToggle.textContent = nextDamageType === "ranged" ? "遠程" : "近戰";
    modeToggle.setAttribute("aria-pressed", String(damageType === "ranged"));
    modeToggle.setAttribute("aria-label", `切換為${nextDamageType === "ranged" ? "遠程" : "近戰"}傷害`);
    const damage = calculateGoblinHitDamage(character, state, damageType);
    for (const goblinType of ["beginner", "hero"]) {
        const hp = Number(state[`${goblinType}GoblinHp`]) || 0;
        const row = panel.querySelector(`.goblin-hit-row[data-goblin-type="${goblinType}"]`);
        row.querySelector(".goblin-hp-input").value = hp || "";
        row.querySelector(".goblin-hit-damage").textContent = String(damage);
        row.querySelector(".goblin-hit-count-number").textContent = hp > 0 ? `${Math.ceil(hp / damage)}次` : "--次";
        const meter = row.querySelector(".goblin-damage-meter");
        meter.setAttribute("aria-valuemax", String(hp));
        meter.setAttribute("aria-valuenow", String(Math.min(damage, hp)));
        row.querySelector(".goblin-damage-fill").style.width = `${hp > 0 ? Math.min(100, damage / hp * 100) : 0}%`;
    }
}

function renderCompareTotals(comparisonIndex) {
    const panel = document.querySelector(`.compare-panel[data-comparison-index="${comparisonIndex}"]`);
    const state = comparisonStates[comparisonIndex];
    if (!panel || !state) return;
    for (const slot of ["magic", "weapon", "armor"]) {
        const cell = panel.querySelector(`#compare-total-list${comparisonIndex ? "-2" : ""} [data-slot="${slot}"]`);
        const selection = state.slots[slot];
        if (!selection) {
            cell.replaceChildren(document.createTextNode("--"));
            continue;
        }
        const { totals, baseStats, specialStats } = getCardTotalStats(selection);
        const fragment = document.createDocumentFragment();
        for (const [key, total] of totals) {
            const item = document.createElement("div");
            item.className = "compare-total-item";
            const label = document.createElement("span");
            label.className = "compare-total-label";
            label.textContent = effectLabels[key][total < 0 ? 1 : 0];
            const value = document.createElement("strong");
            value.className = "compare-total-value";
            value.textContent = `${formatPercent(Math.abs(total))}%`;
            item.append(label, value);
            const specialValue = Number(specialStats[key]) || 0;
            if (Object.prototype.hasOwnProperty.call(specialStats, key) && specialValue !== 0) {
                const baseValue = Number(baseStats[key]) || 0;
                const breakdown = document.createElement("span");
                breakdown.className = "compare-total-breakdown";
                const baseContribution = document.createElement("span");
                baseContribution.textContent = `${baseValue < 0 ? "-" : ""}${formatPercent(Math.abs(baseValue))}`;
                const specialContribution = document.createElement("span");
                specialContribution.className = "compare-total-special";
                specialContribution.textContent = `${specialValue < 0 ? "-" : "+"}${formatPercent(Math.abs(specialValue))}`;
                breakdown.append(baseContribution, specialContribution);
                item.append(breakdown);
            }
            fragment.append(item);
        }
        cell.replaceChildren(fragment.childElementCount ? fragment : document.createTextNode("--"));
    }
}

function getSelectedSpecialStats(card, level) {
    const parsedSpecial = parseEffectLines(getCardTextLines(card, "special"));
    const options = getCardSpecialSkillOptions(card);
    const selected = getCardSkillSelection(card, options).one;
    const selectedSkill = options.one.find((variant) => variant.key === selected);
    const specialStats = { ...parsedSpecial.values };
    for (const key of getSkillStatKeys(options.one)) delete specialStats[key];
    return {
        ...Object.fromEntries(Object.entries(specialStats).map(([key, value]) => [key, scaleStatToLevel(value, level)])),
        ...getSkillVariantStats(selectedSkill, level)
    };
}

function isTextEntry(element) {
    return element instanceof HTMLInputElement
        || element instanceof HTMLTextAreaElement
        || element instanceof HTMLSelectElement
        || element.isContentEditable;
}

function initializeResourceTextColors() {
    colorizeResourceText(document.body);
    const observer = new MutationObserver((records) => {
        for (const record of records) {
            if (record.type === "characterData") {
                colorizeResourceText(record.target.parentElement);
                continue;
            }
            record.addedNodes.forEach(colorizeResourceText);
        }
    });
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
}

function colorizeResourceText(root) {
    if (!root) return;
    const textNodes = [];
    if (root.nodeType === Node.TEXT_NODE) {
        textNodes.push(root);
    } else {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) textNodes.push(walker.currentNode);
    }

    for (const textNode of textNodes) {
        const parent = textNode.parentElement;
        const text = textNode.nodeValue || "";
        if (!parent || parent.closest(".resource-token, script, style, textarea, option, #pet-cards-groups p") || parent.isContentEditable || !/(HP|MP|BP)/.test(text)) continue;
        const matches = [...text.matchAll(/HP|MP|BP/g)];
        const fragment = document.createDocumentFragment();
        let cursor = 0;
        for (const match of matches) {
            fragment.append(document.createTextNode(text.slice(cursor, match.index)));
            const token = document.createElement("span");
            token.className = `resource-token resource-token-${match[0].toLowerCase()}`;
            token.textContent = match[0];
            fragment.append(token);
            cursor = match.index + match[0].length;
        }
        fragment.append(document.createTextNode(text.slice(cursor)));
        textNode.replaceWith(fragment);
    }
}

function appendColorizedText(container, text) {
    const matches = [...String(text).matchAll(/HP|MP|BP/g)];
    let cursor = 0;
    for (const match of matches) {
        container.append(document.createTextNode(String(text).slice(cursor, match.index)));
        const token = document.createElement("span");
        token.className = `resource-token resource-token-${match[0].toLowerCase()}`;
        token.textContent = match[0];
        container.append(token);
        cursor = match.index + match[0].length;
    }
    container.append(document.createTextNode(String(text).slice(cursor)));
}

function enhanceResourceSelect(select) {
    let control = select.closest(".resource-select-control");
    const hasResourceTerms = [...select.options].some((option) => /(HP|MP|BP)/.test(option.textContent || ""));
    if (!control && !hasResourceTerms && !("skillMenu" in select.dataset)) return;
    if (!control) {
        control = document.createElement("div");
        control.className = "resource-select-control";
        select.before(control);
        select.hidden = true;
        select.classList.add("resource-select-native");
        control.append(select);
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "resource-select-trigger";
        trigger.setAttribute("role", "combobox");
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");
        const display = document.createElement("span");
        display.className = "resource-select-value";
        const arrow = document.createElement("span");
        arrow.className = "resource-select-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "▾";
        trigger.append(display, arrow);
        const menu = document.createElement("div");
        menu.className = "resource-select-menu";
        menu.id = `resource-select-menu-${nextResourceSelectId++}`;
        menu.setAttribute("role", "listbox");
        menu.hidden = true;
        trigger.setAttribute("aria-controls", menu.id);
        control.append(trigger, menu);
        trigger.addEventListener("click", () => {
            if (control.classList.contains("is-open")) closeResourceSelect(control);
            else openResourceSelect(control);
        });
        trigger.addEventListener("keydown", (event) => {
            if (!["ArrowDown", "Enter", " "].includes(event.key)) return;
            event.preventDefault();
            openResourceSelect(control);
            menu.querySelector("[role='option']")?.focus();
        });
        select.addEventListener("change", () => updateResourceSelect(control, select));
    }

    control.dataset.selectId = select.id || select.getAttribute("aria-label") || "skill-filter";
    const trigger = control.querySelector(".resource-select-trigger");
    const menu = control.querySelector(".resource-select-menu");
    trigger.disabled = select.disabled;
    const label = select.labels?.[0]?.querySelector(":scope > span");
    trigger.setAttribute("aria-label", sourceAttribute(select, "aria-label") || (label && sourceText(label).trim()) || "選擇能力");
    menu.replaceChildren();
    updateResourceSelect(control, select);
}

function populateResourceMenu(control, select) {
    const menu = control.querySelector(".resource-select-menu");
    const trigger = control.querySelector(".resource-select-trigger");
    for (const option of select.options) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "resource-select-option";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(option.value === select.value));
        appendResourceOption(item, option);
        item.addEventListener("click", () => {
            select.value = option.value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
            closeResourceSelect(control);
            trigger.focus();
        });
        menu.append(item);
    }
}

function appendResourceOption(container, option) {
    const heading = option.dataset.skillHeading;
    if (!heading) {
        appendColorizedText(container, sourceText(option));
        return;
    }

    const label = document.createElement("span");
    label.setAttribute("data-no-translate", "");
    appendColorizedText(label, translate(heading));
    const detail = document.createElement("span");
    detail.setAttribute("data-no-translate", "");
    detail.classList.toggle("skill-maximum", option.hasAttribute("data-skill-maximum"));
    const seconds = siteLanguage() === "en" ? " " + translate("秒") + " " : translate("秒");
    detail.textContent = option.dataset.skillDetail.replace("秒", seconds);
    container.append(label, " ", detail);
}

function updateResourceSelect(control, select) {
    const selectedOption = select.options[select.selectedIndex];
    const display = control.querySelector(".resource-select-value");
    if (!display || !selectedOption) return;
    display.replaceChildren();
    appendResourceOption(display, selectedOption);
    control.querySelectorAll(".resource-select-option").forEach((option, index) => {
        option.setAttribute("aria-selected", String(select.options[index]?.value === select.value));
    });
}

function openResourceSelect(control) {
    const menu = control.querySelector(".resource-select-menu");
    if (!menu.childElementCount) populateResourceMenu(control, control.querySelector("select"));
    document.querySelectorAll(".resource-select-control.is-open").forEach(closeResourceSelect);
    control.classList.add("is-open");
    control.querySelector(".resource-select-trigger").setAttribute("aria-expanded", "true");
    control.querySelector(".resource-select-menu").hidden = false;
}

function closeResourceSelect(control) {
    control.classList.remove("is-open");
    control.querySelector(".resource-select-trigger").setAttribute("aria-expanded", "false");
    control.querySelector(".resource-select-menu").hidden = true;
}
