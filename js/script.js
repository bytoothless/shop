/**
 * KEYCHAIN STUDIO - Main Script
 * Handles Google Sheets CSV Catalog, Google Drive Images, WhatsApp Orders, and UI Interactions
 */

// ============================================================================
// CONFIGURATION — Update SHEET_CSV_URL with your Google Sheet "Publish to web" CSV link
// ============================================================================
const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQQ3qowRGd7wc_f2mdX3tIXc9RTPttF-8nhR5xLOoediKcqcMr4c30tIgO4tKOu8xsNHmeexJmRjTog/pub?gid=622621666&single=true&output=csv";
const WHATSAPP_NUMBER = "917205049701";

const FALLBACK_IMAGE_SVG =
    "data:image/svg+xml;charset=UTF-8," +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
            <rect width="600" height="400" fill="#faf4e8"/>
            <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle"
                  font-family="Inter, sans-serif" font-size="18" fill="#8D3B47">
                Image unavailable
            </text>
        </svg>`
    );

/**
 * 1. WhatsApp Order Logic
 * Opens a chat with a pre-filled message based on the product selected.
 */
function orderWhatsApp(productName) {
    const message = `Hi! I'm interested in ordering: "${productName}". Can you tell me more about it?`;
    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodedMessage}`;
    window.open(whatsappUrl, "_blank");
}

/**
 * 2. RFC-4180 Compliant CSV Parser
 * Safely handles commas, escaped double quotes (""), and newlines inside quoted cells.
 */
function parseCSV(csvText) {
    if (!csvText) return [];

    // Strip UTF-8 BOM if present
    const text = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];

        if (inQuotes) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += char;
            }
        } else {
            if (char === '"') {
                inQuotes = true;
            } else if (char === ",") {
                row.push(field);
                field = "";
            } else if (char === "\r" || char === "\n") {
                if (char === "\r" && text[i + 1] === "\n") {
                    i++;
                }
                row.push(field);
                if (row.some((cell) => cell.trim() !== "")) {
                    rows.push(row);
                }
                row = [];
                field = "";
            } else {
                field += char;
            }
        }
    }

    // Push final field/row if present
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        if (row.some((cell) => cell.trim() !== "")) {
            rows.push(row);
        }
    }

    if (rows.length < 2) return [];

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    return rows.slice(1).map((values) => {
        const obj = {};
        headers.forEach((header, idx) => {
            obj[header] = (values[idx] || "").trim();
        });
        return obj;
    });
}

/**
 * Flexible header lookup so minor wording differences in Google Form questions still work.
 */
function getField(rowObj, exactKeys, partialKeys) {
    for (const key of exactKeys) {
        if (key in rowObj) return rowObj[key];
    }
    const rowKeys = Object.keys(rowObj);
    for (const part of partialKeys) {
        const match = rowKeys.find((k) => k.includes(part));
        if (match) return rowObj[match];
    }
    return "";
}

/**
 * 3. Google Drive Photo URL Converter
 * Extracts FILE_ID from common Drive URL formats and returns fast lh3 + thumbnail fallback URLs.
 */
function resolveProductImage(rawUrl) {
    if (!rawUrl) {
        return { primary: FALLBACK_IMAGE_SVG, fallback: FALLBACK_IMAGE_SVG };
    }

    // If Google Forms stored multiple comma-separated links, take the first one
    const cleaned = rawUrl.split(",")[0].trim();

    // Match ?id=<ID>, &id=<ID>, /file/d/<ID>, or /d/<ID>
    const drivePatterns = [
        /[?&]id=([a-zA-Z0-9_-]{10,})/,
        /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
        /\/d\/([a-zA-Z0-9_-]{10,})/
    ];

    for (const pattern of drivePatterns) {
        const match = cleaned.match(pattern);
        if (match && match[1]) {
            const fileId = match[1];
            return {
                primary: `https://lh3.googleusercontent.com/d/${fileId}=w800`,
                fallback: `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`
            };
        }
    }

    // Direct or relative URL (non-Drive)
    return { primary: cleaned, fallback: FALLBACK_IMAGE_SVG };
}

/**
 * Normalizes price display so both "99" and "₹99" render as "₹99".
 */
function formatPrice(rawPrice) {
    const trimmed = (rawPrice || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("₹")) return trimmed;
    return `₹${trimmed}`;
}

/**
 * 4. DOM Builders (XSS-safe via createElement + textContent)
 */
function renderLoadingSkeletons(container, count = 6) {
    container.innerHTML = "";
    for (let i = 0; i < count; i++) {
        const card = document.createElement("div");
        card.className =
            "bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 flex flex-col h-full";

        const imgBox = document.createElement("div");
        imgBox.className = "product-image-container image-loading";

        const body = document.createElement("div");
        body.className = "p-7 flex-grow space-y-3";

        const titleBar = document.createElement("div");
        titleBar.className = "h-6 w-2/3 image-loading skeleton-line";

        const descBar1 = document.createElement("div");
        descBar1.className = "h-4 w-full image-loading skeleton-line";

        const descBar2 = document.createElement("div");
        descBar2.className = "h-4 w-4/5 image-loading skeleton-line";

        body.append(titleBar, descBar1, descBar2);

        const footer = document.createElement("div");
        footer.className = "px-7 pb-7 mt-auto flex justify-between items-center";

        const priceBar = document.createElement("div");
        priceBar.className = "h-7 w-16 image-loading skeleton-line";

        const btnBar = document.createElement("div");
        btnBar.className = "h-11 w-32 image-loading skeleton-line";

        footer.append(priceBar, btnBar);
        card.append(imgBox, body, footer);
        container.appendChild(card);
    }
}

function createProductCard(product) {
    const isSold = product.status === "sold";

    const card = document.createElement("div");
    card.className =
        "product-card bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100 flex flex-col h-full" +
        (isSold ? " is-sold" : "");

    // Image Container
    const imageContainer = document.createElement("div");
    imageContainer.className = "product-image-container";

    if (isSold) {
        const badge = document.createElement("span");
        badge.className = "sold-out-badge";
        badge.textContent = "Sold Out";
        imageContainer.appendChild(badge);
    }

    const { primary, fallback } = resolveProductImage(product.photo);
    const img = document.createElement("img");
    img.src = primary;
    img.alt = product.name;
    img.loading = "lazy";
    img.className = "product-image";
    img.addEventListener("error", function onImgError() {
        if (img.dataset.fallbackTried !== "1" && fallback && img.src !== fallback) {
            img.dataset.fallbackTried = "1";
            img.src = fallback;
        } else {
            img.removeEventListener("error", onImgError);
            img.src = FALLBACK_IMAGE_SVG;
        }
    });
    imageContainer.appendChild(img);

    // Body (Title + Description)
    const body = document.createElement("div");
    body.className = "p-7 flex-grow";

    const title = document.createElement("h4");
    title.className = "font-bold text-xl mb-3 text-gray-900";
    title.textContent = product.name;

    const desc = document.createElement("p");
    desc.className = "text-gray-600 text-base mb-4 leading-relaxed";
    desc.textContent = product.description;

    body.append(title, desc);

    // Footer (Price + Order / Sold Out Button)
    const footerWrap = document.createElement("div");
    footerWrap.className = "px-7 pb-7 mt-auto";

    const footerRow = document.createElement("div");
    footerRow.className = "flex justify-between items-center";

    const priceEl = document.createElement("span");
    priceEl.className = "text-2xl font-bold text-primary";
    priceEl.textContent = isSold ? "SOLD" : formatPrice(product.price);

    const button = document.createElement("button");
    button.type = "button";

    if (isSold) {
        button.disabled = true;
        button.className = "btn-sold-out px-5 py-3 rounded-lg flex items-center gap-2 font-medium";
        button.textContent = "Sold Out";
    } else {
        button.className =
            "bg-primary text-white px-5 py-3 rounded-lg flex items-center gap-2 font-medium hover:opacity-95 transition-opacity";
        const icon = document.createElement("i");
        icon.className = "fab fa-whatsapp";
        button.append(icon, document.createTextNode(" Order Now"));
        button.addEventListener("click", () => orderWhatsApp(product.name));
    }

    footerRow.append(priceEl, button);
    footerWrap.appendChild(footerRow);

    card.append(imageContainer, body, footerWrap);
    return card;
}

function renderStatusMessage(container, titleText, bodyText, showWhatsAppButton = true) {
    container.innerHTML = "";
    const wrapper = document.createElement("div");
    wrapper.className =
        "col-span-full bg-white rounded-2xl p-10 text-center shadow-sm border border-gray-100 max-w-xl mx-auto";

    const title = document.createElement("h4");
    title.className = "font-bold text-2xl text-gray-900 mb-3";
    title.textContent = titleText;

    const body = document.createElement("p");
    body.className = "text-gray-600 mb-6 leading-relaxed";
    body.textContent = bodyText;

    wrapper.append(title, body);

    if (showWhatsAppButton) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
            "btn-primary text-white px-6 py-3 rounded-lg inline-flex items-center gap-2 font-medium";
        const icon = document.createElement("i");
        icon.className = "fab fa-whatsapp";
        btn.append(icon, document.createTextNode(" Message Us on WhatsApp"));
        btn.addEventListener("click", () => orderWhatsApp("Available Keychains"));
        wrapper.appendChild(btn);
    }

    container.appendChild(wrapper);
}

/**
 * 5. Fetch & Render Catalog from Google Sheet CSV
 */
async function loadCatalog() {
    const grid = document.getElementById("productGrid");
    if (!grid) return;

    if (!SHEET_CSV_URL || SHEET_CSV_URL === "PASTE_YOUR_GOOGLE_SHEET_CSV_URL_HERE") {
        console.warn("SHEET_CSV_URL is not configured yet in js/script.js.");
        renderStatusMessage(
            grid,
            "Catalog Setup Pending",
            "Paste your Google Sheet published CSV link into SHEET_CSV_URL at the top of js/script.js to load products.",
            false
        );
        return;
    }

    renderLoadingSkeletons(grid, 6);

    try {
        const response = await fetch(SHEET_CSV_URL, { cache: "no-store" });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const csvText = await response.text();
        const rows = parseCSV(csvText);

        const products = rows
            .map((row) => {
                const name = getField(row, ["product name", "name", "title"], ["name", "title"]);
                const description = getField(
                    row,
                    ["description", "desc", "details"],
                    ["desc", "detail"]
                );
                const price = getField(row, ["price", "price (₹)", "cost"], ["price", "cost"]);
                const photo = getField(
                    row,
                    ["photo", "image", "photo url", "image url"],
                    ["photo", "image", "pic"]
                );
                const rawStatus = getField(
                    row,
                    ["status", "availability", "state"],
                    ["status", "avail"]
                );
                const status = (rawStatus || "available").trim().toLowerCase();

                return { name, description, price, photo, status };
            })
            .filter((p) => p.name && p.status !== "hidden");

        if (products.length === 0) {
            renderStatusMessage(
                grid,
                "New Pieces Coming Soon",
                "We're hand-pouring a fresh batch of keychains right now. Reach out on WhatsApp for custom orders!"
            );
            return;
        }

        grid.innerHTML = "";
        const fragment = document.createDocumentFragment();
        products.forEach((product) => {
            fragment.appendChild(createProductCard(product));
        });
        grid.appendChild(fragment);
    } catch (error) {
        console.error("Failed to load product catalog:", error);
        renderStatusMessage(
            grid,
            "Couldn't Load the Collection",
            "Please refresh the page in a moment, or message us directly on WhatsApp to see what's in stock."
        );
    }
}

/**
 * 6. UI Event Listeners
 * Runs once the HTML document is fully loaded
 */
document.addEventListener("DOMContentLoaded", () => {
    loadCatalog();

    // --- Show More Products Logic (preserved if re-enabled later) ---
    const showMoreBtn = document.getElementById("showMoreBtn");
    const hiddenProducts = document.getElementById("hiddenProducts");
    const noMoreProducts = document.getElementById("noMoreProducts");

    if (showMoreBtn && hiddenProducts) {
        showMoreBtn.addEventListener("click", () => {
            hiddenProducts.classList.add("show");
            showMoreBtn.style.display = "none";
            if (noMoreProducts) {
                noMoreProducts.classList.remove("hidden");
            }
        });
    }

    // --- Smooth Scrolling for Navigation ---
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
        anchor.addEventListener("click", function (e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute("href"));
            if (target) {
                target.scrollIntoView({
                    behavior: "smooth"
                });
            }
        });
    });
});

console.log("Keychain Studio JS loaded successfully.");
