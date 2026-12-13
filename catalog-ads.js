// Keep both gates closed until AdSense marks this site Ready and the European
// message is published. Verify Auto ads is off before changing either gate.
const release = Object.freeze({
    siteApproved: false,
    consentMessagePublished: false,
    slot: "5745880065",
});

const googleVendor = 755; // Google Advertising Products in the IAB vendor list.

function canRequestAd(data, success) {
    if (success !== true || !data || (data.cmpStatus && data.cmpStatus !== "loaded")) return false;
    if (data.gdprApplies === false) return true;
    if (data.gdprApplies !== true || data.cmpStatus !== "loaded" ||
        !["tcloaded", "useractioncomplete"].includes(data.eventStatus) ||
        typeof data.tcString !== "string" || !data.tcString.trim()) return false;

    // Require storage consent and a legal basis for basic ads. AdSense reads
    // the TC string itself and applies any stricter personalization limits.
    const { vendor, purpose } = data;
    if (vendor?.consents?.[googleVendor] !== true || purpose?.consents?.[1] !== true) return false;
    const interests = vendor.legitimateInterests?.[googleVendor] === true;
    return [2, 7, 9, 10].every(id => purpose.consents[id] === true ||
        (interests && purpose.legitimateInterests?.[id] === true));
}

function initializeCommentsAd() {
    if (release.siteApproved !== true || release.consentMessagePublished !== true ||
        location.origin !== "https://lucienwooo.github.io" ||
        !/^\/Survival-Project-Data\/(?:(?:index|en|ja|ko)\.html)?$/.test(location.pathname)) return;

    const client = document.querySelector('meta[name="google-adsense-account"]')?.content;
    const comments = document.getElementById("player-comments");
    const placement = document.getElementById("comments-ad");
    const preferences = document.getElementById("ad-preferences");
    if (client !== "ca-pub-6371523242326949" || !/^\d{10}$/.test(release.slot) ||
        !placement || comments?.nextElementSibling !== placement || !preferences ||
        document.querySelector('script[src*="/adsbygoogle.js"]')) return;

    let loaded = false;
    let allowed = false;
    let requested = false;
    let nearComments = false;

    function withhold() {
        allowed = false;
        window.adsbygoogle.pauseAdRequests = 1;
        placement.hidden = true;
        placement.querySelector("ins")?.remove();
    }

    function requestOnce() {
        if (!loaded || !allowed || !nearComments || requested || !comments.clientWidth ||
            document.hidden || navigator.globalPrivacyControl === true) return;
        requested = true;
        observer.disconnect();
        document.removeEventListener("visibilitychange", requestOnce);
        endOfComments.remove();
        const unit = document.createElement("ins");
        unit.className = "adsbygoogle";
        unit.style.display = "block";
        Object.assign(unit.dataset, {
            adClient: client,
            adSlot: release.slot,
            adFormat: "auto",
            fullWidthResponsive: "true",
        });
        placement.append(unit);
        placement.hidden = false;
        const status = new MutationObserver(() => {
            if (unit.dataset.adStatus === "unfilled") placement.hidden = true;
            if (unit.dataset.adStatus) status.disconnect();
        });
        status.observe(unit, { attributes: true, attributeFilter: ["data-ad-status"] });
        try {
            window.adsbygoogle.pauseAdRequests = 0;
            window.adsbygoogle.push({});
        } catch {
            status.disconnect();
            withhold();
        }
    }

    // Observe the end, even when the comment thread grows after page load.
    const endOfComments = document.createElement("div");
    endOfComments.setAttribute("aria-hidden", "true");
    comments.append(endOfComments);
    const observer = new IntersectionObserver(([entry]) => {
        nearComments = entry.isIntersecting;
        requestOnce();
    }, { rootMargin: "250px 0px" });
    observer.observe(endOfComments);
    document.addEventListener("visibilitychange", requestOnce);

    // This tag also bootstraps Google's CMP. Register before it loads and
    // keep ad requests paused until the CMP returns a usable decision.
    window.adsbygoogle ??= [];
    window.adsbygoogle.pauseAdRequests = 1;
    window.googlefc ??= {};
    window.googlefc.callbackQueue ??= [];
    window.googlefc.callbackQueue.push({
        CONSENT_API_READY() {
            window.__tcfapi?.("addEventListener", 2, (data, success) => {
                preferences.hidden = !(success === true && data?.gdprApplies === true &&
                    typeof window.googlefc.showRevocationMessage === "function");
                if (!canRequestAd(data, success)) {
                    withhold();
                    return;
                }
                allowed = true;
                requestOnce();
            });
        },
    });
    preferences.addEventListener("click", () => {
        withhold();
        window.googlefc.showRevocationMessage?.();
    });

    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + client;
    script.onload = () => {
        loaded = true;
        requestOnce();
    };
    script.onerror = withhold;
    document.head.append(script);
}

initializeCommentsAd();
