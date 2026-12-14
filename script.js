// ==UserScript==
// @name         GeoFS Google Maps & NAV Addon (XC60 Cluster, OSRM Routing, Tolls & Ad Wallet)
// @namespace    http://tampermonkey.net/
// @version      3.1.0
// @description  Right-hand 16cm x 32cm Leaflet NAV map, road-by-road blue/gray route line, faster rerouting, Volvo XC60 engine-linked speedometer, toll & border deductions, zone-exempt speeding fines, local currency conversion, HUD license plate preview, radar flash, impoundment, and 190,000 AED max ad-gated wallet.
// @author       GeoFS Nav Studio
// @match        *://*.geo-fs.com/*
// @match        *://geo-fs.com/*
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // Access the actual page window (needed when Tampermonkey runs in sandbox mode)
    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

    // =========================================================================
    // 1. SAFE DOM & NATIVE API WRAPPERS (Prevents Illegal Invocation Errors)
    // =========================================================================
    const safeFetch = typeof pageWin.fetch === 'function' ? pageWin.fetch.bind(pageWin) : null;
    const safeSetInterval = pageWin.setInterval.bind(pageWin);
    const safeClearInterval = pageWin.clearInterval.bind(pageWin);
    const safeSetTimeout = pageWin.setTimeout.bind(pageWin);

    function safeCreateElement(tagName) {
        return document.createElement.call(document, tagName);
    }

    function safeAppendChild(parent, child) {
        if (!parent || !child) return child;
        return Node.prototype.appendChild.call(parent, child);
    }

    function safeAddEventListener(target, type, listener, options) {
        if (!target || typeof target.addEventListener !== 'function') return;
        EventTarget.prototype.addEventListener.call(target, type, listener, options);
    }

    function injectStyles(cssText) {
        const styleEl = safeCreateElement('style');
        styleEl.textContent = cssText;
        safeAppendChild(document.head || document.documentElement, styleEl);
    }

    // =========================================================================
    // 2. CONFIGURATION, CURRENCIES & REGIONAL RULES
    // =========================================================================
    const CONFIG = {
        mpsToKmh: 3.6,
        defaultSpeedLimitKmh: 100,
        maxWalletAed: 190000,
        initialWalletAed: 25,
        borderCrossingFeeAed: 800,
        defaultTollFeeAed: 4,
        offRouteThresholdKm: 0.45,
        fineCooldownMs: 25000,
        tollCooldownMs: 45000,
        borderCooldownMs: 90000,
        osmPollIntervalMs: 12000,
        geoPollIntervalMs: 15000,
        navTickMs: 650
    };

    const COUNTRY_CURRENCIES = {
        AE: { code: 'AED', symbol: 'AED', rateFromAed: 1.00 },
        US: { code: 'USD', symbol: '$', rateFromAed: 0.2723 },
        GB: { code: 'GBP', symbol: '£', rateFromAed: 0.215 },
        EU: { code: 'EUR', symbol: '€', rateFromAed: 0.251 },
        DE: { code: 'EUR', symbol: '€', rateFromAed: 0.251 },
        FR: { code: 'EUR', symbol: '€', rateFromAed: 0.251 },
        IT: { code: 'EUR', symbol: '€', rateFromAed: 0.251 },
        ES: { code: 'EUR', symbol: '€', rateFromAed: 0.251 },
        SA: { code: 'SAR', symbol: 'SAR', rateFromAed: 1.021 },
        OM: { code: 'OMR', symbol: 'OMR', rateFromAed: 0.1048 },
        QA: { code: 'QAR', symbol: 'QAR', rateFromAed: 0.991 },
        KW: { code: 'KWD', symbol: 'KWD', rateFromAed: 0.0835 },
        BH: { code: 'BHD', symbol: 'BHD', rateFromAed: 0.1026 },
        YE: { code: 'YER', symbol: 'YER', rateFromAed: 68.15 },
        IN: { code: 'INR', symbol: '₹', rateFromAed: 22.85 },
        JP: { code: 'JPY', symbol: '¥', rateFromAed: 41.20 },
        AU: { code: 'AUD', symbol: 'A$', rateFromAed: 0.418 },
        CA: { code: 'CAD', symbol: 'C$', rateFromAed: 0.378 },
        CH: { code: 'CHF', symbol: 'CHF', rateFromAed: 0.241 },
        TR: { code: 'TRY', symbol: '₺', rateFromAed: 9.35 },
        EG: { code: 'EGP', symbol: 'EGP', rateFromAed: 13.45 }
    };

    const ALL_193_COUNTRIES = [
        { code: 'AF', name: 'Afghanistan', flag: '🇦🇫', color: '#0f766e' },
        { code: 'AL', name: 'Albania', flag: '🇦🇱', color: '#dc2626' },
        { code: 'DZ', name: 'Algeria', flag: '🇩🇿', color: '#15803d' },
        { code: 'AD', name: 'Andorra', flag: '🇦🇩', color: '#1d4ed8' },
        { code: 'AO', name: 'Angola', flag: '🇦🇴', color: '#b91c1c' },
        { code: 'AG', name: 'Antigua and Barbuda', flag: '🇦🇬', color: '#0284c7' },
        { code: 'AR', name: 'Argentina', flag: '🇦🇷', color: '#0ea5e9' },
        { code: 'AM', name: 'Armenia', flag: '🇦🇲', color: '#d97706' },
        { code: 'AU', name: 'Australia', flag: '🇦🇺', color: '#1e3a8a' },
        { code: 'AT', name: 'Austria', flag: '🇦🇹', color: '#dc2626' },
        { code: 'AZ', name: 'Azerbaijan', flag: '🇦🇿', color: '#0284c7' },
        { code: 'BS', name: 'Bahamas', flag: '🇧🇸', color: '#0891b2' },
        { code: 'BH', name: 'Bahrain', flag: '🇧🇭', color: '#dc2626' },
        { code: 'BD', name: 'Bangladesh', flag: '🇧🇩', color: '#15803d' },
        { code: 'BB', name: 'Barbados', flag: '🇧🇧', color: '#1d4ed8' },
        { code: 'BY', name: 'Belarus', flag: '🇧🇾', color: '#b91c1c' },
        { code: 'BE', name: 'Belgium', flag: '🇧🇪', color: '#111827' },
        { code: 'BZ', name: 'Belize', flag: '🇧🇿', color: '#1e40af' },
        { code: 'BJ', name: 'Benin', flag: '🇧🇯', color: '#15803d' },
        { code: 'BT', name: 'Bhutan', flag: '🇧🇹', color: '#ea580c' },
        { code: 'BO', name: 'Bolivia', flag: '🇧🇴', color: '#15803d' },
        { code: 'BA', name: 'Bosnia and Herzegovina', flag: '🇧🇦', color: '#1d4ed8' },
        { code: 'BW', name: 'Botswana', flag: '🇧🇼', color: '#0284c7' },
        { code: 'BR', name: 'Brazil', flag: '🇧🇷', color: '#15803d' },
        { code: 'BN', name: 'Brunei', flag: '🇧🇳', color: '#ca8a04' },
        { code: 'BG', name: 'Bulgaria', flag: '🇧🇬', color: '#15803d' },
        { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', color: '#dc2626' },
        { code: 'BI', name: 'Burundi', flag: '🇧🇮', color: '#16a34a' },
        { code: 'CV', name: 'Cabo Verde', flag: '🇨🇻', color: '#1d4ed8' },
        { code: 'KH', name: 'Cambodia', flag: '🇰🇭', color: '#1e3a8a' },
        { code: 'CM', name: 'Cameroon', flag: '🇨🇲', color: '#15803d' },
        { code: 'CA', name: 'Canada', flag: '🇨🇦', color: '#dc2626' },
        { code: 'CF', name: 'Central African Republic', flag: '🇨🇫', color: '#1d4ed8' },
        { code: 'TD', name: 'Chad', flag: '🇹🇩', color: '#1e3a8a' },
        { code: 'CL', name: 'Chile', flag: '🇨🇱', color: '#dc2626' },
        { code: 'CN', name: 'China', flag: '🇨🇳', color: '#dc2626' },
        { code: 'CO', name: 'Colombia', flag: '🇨🇴', color: '#ca8a04' },
        { code: 'KM', name: 'Comoros', flag: '🇰🇲', color: '#15803d' },
        { code: 'CG', name: 'Congo', flag: '🇨🇬', color: '#16a34a' },
        { code: 'CR', name: 'Costa Rica', flag: '🇨🇷', color: '#1d4ed8' },
        { code: 'CI', name: "Côte d'Ivoire", flag: '🇨🇮', color: '#ea580c' },
        { code: 'HR', name: 'Croatia', flag: '🇭🇷', color: '#dc2626' },
        { code: 'CU', name: 'Cuba', flag: '🇨🇺', color: '#1d4ed8' },
        { code: 'CY', name: 'Cyprus', flag: '🇨🇾', color: '#c2410c' },
        { code: 'CZ', name: 'Czechia', flag: '🇨🇿', color: '#1d4ed8' },
        { code: 'KP', name: 'North Korea', flag: '🇰🇵', color: '#1d4ed8' },
        { code: 'CD', name: 'DR Congo', flag: '🇨🇩', color: '#0284c7' },
        { code: 'DK', name: 'Denmark', flag: '🇩🇰', color: '#dc2626' },
        { code: 'DJ', name: 'Djibouti', flag: '🇩🇯', color: '#0284c7' },
        { code: 'DM', name: 'Dominica', flag: '🇩🇲', color: '#15803d' },
        { code: 'DO', name: 'Dominican Republic', flag: '🇩🇴', color: '#1d4ed8' },
        { code: 'EC', name: 'Ecuador', flag: '🇪🇨', color: '#ca8a04' },
        { code: 'EG', name: 'Egypt', flag: '🇪🇬', color: '#b91c1c' },
        { code: 'SV', name: 'El Salvador', flag: '🇸🇻', color: '#1d4ed8' },
        { code: 'GQ', name: 'Equatorial Guinea', flag: '🇬🇶', color: '#15803d' },
        { code: 'ER', name: 'Eritrea', flag: '🇪🇷', color: '#0284c7' },
        { code: 'EE', name: 'Estonia', flag: '🇪🇪', color: '#1d4ed8' },
        { code: 'SZ', name: 'Eswatini', flag: '🇸🇿', color: '#1d4ed8' },
        { code: 'ET', name: 'Ethiopia', flag: '🇪🇹', color: '#15803d' },
        { code: 'FJ', name: 'Fiji', flag: '🇫🇯', color: '#0284c7' },
        { code: 'FI', name: 'Finland', flag: '🇫🇮', color: '#1d4ed8' },
        { code: 'FR', name: 'France', flag: '🇫🇷', color: '#1d4ed8' },
        { code: 'GA', name: 'Gabon', flag: '🇬🇦', color: '#15803d' },
        { code: 'GM', name: 'Gambia', flag: '🇬🇲', color: '#dc2626' },
        { code: 'GE', name: 'Georgia', flag: '🇬🇪', color: '#dc2626' },
        { code: 'DE', name: 'Germany', flag: '🇩🇪', color: '#111827' },
        { code: 'GH', name: 'Ghana', flag: '🇬🇭', color: '#15803d' },
        { code: 'GR', name: 'Greece', flag: '🇬🇷', color: '#1d4ed8' },
        { code: 'GD', name: 'Grenada', flag: '🇬🇩', color: '#dc2626' },
        { code: 'GT', name: 'Guatemala', flag: '🇬🇹', color: '#0284c7' },
        { code: 'GN', name: 'Guinea', flag: '🇬🇳', color: '#dc2626' },
        { code: 'GW', name: 'Guinea-Bissau', flag: '🇬🇼', color: '#dc2626' },
        { code: 'GY', name: 'Guyana', flag: '🇬🇾', color: '#15803d' },
        { code: 'HT', name: 'Haiti', flag: '🇭🇹', color: '#1d4ed8' },
        { code: 'HN', name: 'Honduras', flag: '🇭🇳', color: '#0284c7' },
        { code: 'HU', name: 'Hungary', flag: '🇭🇺', color: '#b91c1c' },
        { code: 'IS', name: 'Iceland', flag: '🇮🇸', color: '#1d4ed8' },
        { code: 'IN', name: 'India', flag: '🇮🇳', color: '#ea580c' },
        { code: 'ID', name: 'Indonesia', flag: '🇮🇩', color: '#dc2626' },
        { code: 'IR', name: 'Iran', flag: '🇮🇷', color: '#15803d' },
        { code: 'IQ', name: 'Iraq', flag: '🇮🇶', color: '#b91c1c' },
        { code: 'IE', name: 'Ireland', flag: '🇮🇪', color: '#15803d' },
        { code: 'IL', name: 'Israel', flag: '🇮🇱', color: '#1d4ed8' },
        { code: 'IT', name: 'Italy', flag: '🇮🇹', color: '#15803d' },
        { code: 'JM', name: 'Jamaica', flag: '🇯🇲', color: '#15803d' },
        { code: 'JP', name: 'Japan', flag: '🇯🇵', color: '#dc2626' },
        { code: 'JO', name: 'Jordan', flag: '🇯🇴', color: '#15803d' },
        { code: 'KZ', name: 'Kazakhstan', flag: '🇰🇿', color: '#0284c7' },
        { code: 'KE', name: 'Kenya', flag: '🇰🇪', color: '#15803d' },
        { code: 'KI', name: 'Kiribati', flag: '🇰🇮', color: '#dc2626' },
        { code: 'KW', name: 'Kuwait', flag: '🇰🇼', color: '#047857' },
        { code: 'KG', name: 'Kyrgyzstan', flag: '🇰🇬', color: '#dc2626' },
        { code: 'LA', name: 'Laos', flag: '🇱🇦', color: '#1d4ed8' },
        { code: 'LV', name: 'Latvia', flag: '🇱🇻', color: '#991b1b' },
        { code: 'LB', name: 'Lebanon', flag: '🇱🇧', color: '#dc2626' },
        { code: 'LS', name: 'Lesotho', flag: '🇱🇸', color: '#1d4ed8' },
        { code: 'LR', name: 'Liberia', flag: '🇱🇷', color: '#1d4ed8' },
        { code: 'LY', name: 'Libya', flag: '🇱🇾', color: '#111827' },
        { code: 'LI', name: 'Liechtenstein', flag: '🇱🇮', color: '#1d4ed8' },
        { code: 'LT', name: 'Lithuania', flag: '🇱🇹', color: '#ca8a04' },
        { code: 'LU', name: 'Luxembourg', flag: '🇱🇺', color: '#0284c7' },
        { code: 'MG', name: 'Madagascar', flag: '🇲🇬', color: '#dc2626' },
        { code: 'MW', name: 'Malawi', flag: '🇲🇼', color: '#dc2626' },
        { code: 'MY', name: 'Malaysia', flag: '🇲🇾', color: '#1e3a8a' },
        { code: 'MV', name: 'Maldives', flag: '🇲🇻', color: '#dc2626' },
        { code: 'ML', name: 'Mali', flag: '🇲🇱', color: '#15803d' },
        { code: 'MT', name: 'Malta', flag: '🇲🇹', color: '#dc2626' },
        { code: 'MH', name: 'Marshall Islands', flag: '🇲🇭', color: '#1d4ed8' },
        { code: 'MR', name: 'Mauritania', flag: '🇲🇷', color: '#15803d' },
        { code: 'MU', name: 'Mauritius', flag: '🇲🇺', color: '#dc2626' },
        { code: 'MX', name: 'Mexico', flag: '🇲🇽', color: '#15803d' },
        { code: 'FM', name: 'Micronesia', flag: '🇫🇲', color: '#0284c7' },
        { code: 'MD', name: 'Moldova', flag: '🇲🇩', color: '#1d4ed8' },
        { code: 'MC', name: 'Monaco', flag: '🇲🇨', color: '#dc2626' },
        { code: 'MN', name: 'Mongolia', flag: '🇲🇳', color: '#dc2626' },
        { code: 'ME', name: 'Montenegro', flag: '🇲🇪', color: '#b91c1c' },
        { code: 'MA', name: 'Morocco', flag: '🇲🇦', color: '#b91c1c' },
        { code: 'MZ', name: 'Mozambique', flag: '🇲🇿', color: '#15803d' },
        { code: 'MM', name: 'Myanmar', flag: '🇲🇲', color: '#ca8a04' },
        { code: 'NA', name: 'Namibia', flag: '🇳🇦', color: '#1d4ed8' },
        { code: 'NR', name: 'Nauru', flag: '🇳🇷', color: '#1e3a8a' },
        { code: 'NP', name: 'Nepal', flag: '🇳🇵', color: '#b91c1c' },
        { code: 'NL', name: 'Netherlands', flag: '🇳🇱', color: '#1d4ed8' },
        { code: 'NZ', name: 'New Zealand', flag: '🇳🇿', color: '#1e3a8a' },
        { code: 'NI', name: 'Nicaragua', flag: '🇳🇮', color: '#0284c7' },
        { code: 'NE', name: 'Niger', flag: '🇳🇪', color: '#ea580c' },
        { code: 'NG', name: 'Nigeria', flag: '🇳🇬', color: '#15803d' },
        { code: 'MK', name: 'North Macedonia', flag: '🇲🇰', color: '#dc2626' },
        { code: 'NO', name: 'Norway', flag: '🇳🇴', color: '#b91c1c' },
        { code: 'OM', name: 'Oman', flag: '🇴🇲', color: '#b91c1c' },
        { code: 'PK', name: 'Pakistan', flag: '🇵🇰', color: '#15803d' },
        { code: 'PW', name: 'Palau', flag: '🇵🇼', color: '#0284c7' },
        { code: 'PA', name: 'Panama', flag: '🇵🇦', color: '#dc2626' },
        { code: 'PG', name: 'Papua New Guinea', flag: '🇵🇬', color: '#111827' },
        { code: 'PY', name: 'Paraguay', flag: '🇵🇾', color: '#dc2626' },
        { code: 'PE', name: 'Peru', flag: '🇵🇪', color: '#dc2626' },
        { code: 'PH', name: 'Philippines', flag: '🇵🇭', color: '#1d4ed8' },
        { code: 'PL', name: 'Poland', flag: '🇵🇱', color: '#dc2626' },
        { code: 'PT', name: 'Portugal', flag: '🇵🇹', color: '#15803d' },
        { code: 'QA', name: 'Qatar', flag: '🇶🇦', color: '#881337' },
        { code: 'KR', name: 'South Korea', flag: '🇰🇷', color: '#1d4ed8' },
        { code: 'RO', name: 'Romania', flag: '🇷🇴', color: '#1d4ed8' },
        { code: 'RU', name: 'Russia', flag: '🇷🇺', color: '#1d4ed8' },
        { code: 'RW', name: 'Rwanda', flag: '🇷🇼', color: '#0284c7' },
        { code: 'KN', name: 'Saint Kitts and Nevis', flag: '🇰🇳', color: '#15803d' },
        { code: 'LC', name: 'Saint Lucia', flag: '🇱🇨', color: '#0284c7' },
        { code: 'VC', name: 'Saint Vincent and the Grenadines', flag: '🇻🇨', color: '#1d4ed8' },
        { code: 'WS', name: 'Samoa', flag: '🇼🇸', color: '#1e3a8a' },
        { code: 'SM', name: 'San Marino', flag: '🇸🇲', color: '#0284c7' },
        { code: 'ST', name: 'Sao Tome and Principe', flag: '🇸🇹', color: '#15803d' },
        { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', color: '#15803d' },
        { code: 'SN', name: 'Senegal', flag: '🇸🇳', color: '#15803d' },
        { code: 'RS', name: 'Serbia', flag: '🇷🇸', color: '#b91c1c' },
        { code: 'SC', name: 'Seychelles', flag: '🇸🇨', color: '#1d4ed8' },
        { code: 'SL', name: 'Sierra Leone', flag: '🇸🇱', color: '#15803d' },
        { code: 'SG', name: 'Singapore', flag: '🇸🇬', color: '#dc2626' },
        { code: 'SK', name: 'Slovakia', flag: '🇸🇰', color: '#1d4ed8' },
        { code: 'SI', name: 'Slovenia', flag: '🇸🇮', color: '#1d4ed8' },
        { code: 'SB', name: 'Solomon Islands', flag: '🇸🇧', color: '#15803d' },
        { code: 'SO', name: 'Somalia', flag: '🇸🇴', color: '#0284c7' },
        { code: 'ZA', name: 'South Africa', flag: '🇿🇦', color: '#15803d' },
        { code: 'SS', name: 'South Sudan', flag: '🇸🇸', color: '#1d4ed8' },
        { code: 'ES', name: 'Spain', flag: '🇪🇸', color: '#dc2626' },
        { code: 'LK', name: 'Sri Lanka', flag: '🇱🇰', color: '#b45309' },
        { code: 'SD', name: 'Sudan', flag: '🇸🇩', color: '#b91c1c' },
        { code: 'SR', name: 'Suriname', flag: '🇸🇷', color: '#15803d' },
        { code: 'SE', name: 'Sweden', flag: '🇸🇪', color: '#1d4ed8' },
        { code: 'CH', name: 'Switzerland', flag: '🇨🇭', color: '#dc2626' },
        { code: 'SY', name: 'Syria', flag: '🇸🇾', color: '#b91c1c' },
        { code: 'TJ', name: 'Tajikistan', flag: '🇹🇯', color: '#15803d' },
        { code: 'TZ', name: 'Tanzania', flag: '🇹🇿', color: '#0284c7' },
        { code: 'TH', name: 'Thailand', flag: '🇹🇭', color: '#1e3a8a' },
        { code: 'TL', name: 'Timor-Leste', flag: '🇹🇱', color: '#dc2626' },
        { code: 'TG', name: 'Togo', flag: '🇹🇬', color: '#15803d' },
        { code: 'TO', name: 'Tonga', flag: '🇹🇴', color: '#dc2626' },
        { code: 'TT', name: 'Trinidad and Tobago', flag: '🇹🇹', color: '#dc2626' },
        { code: 'TN', name: 'Tunisia', flag: '🇹🇳', color: '#dc2626' },
        { code: 'TR', name: 'Türkiye', flag: '🇹🇷', color: '#dc2626' },
        { code: 'TM', name: 'Turkmenistan', flag: '🇹🇲', color: '#15803d' },
        { code: 'TV', name: 'Tuvalu', flag: '🇹🇻', color: '#0284c7' },
        { code: 'UG', name: 'Uganda', flag: '🇺🇬', color: '#ca8a04' },
        { code: 'UA', name: 'Ukraine', flag: '🇺🇦', color: '#1d4ed8' },
        { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', color: '#dc2626' },
        { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', color: '#1e3a8a' },
        { code: 'US', name: 'United States', flag: '🇺🇸', color: '#1d4ed8' },
        { code: 'UY', name: 'Uruguay', flag: '🇺🇾', color: '#1d4ed8' },
        { code: 'UZ', name: 'Uzbekistan', flag: '🇺🇿', color: '#0284c7' },
        { code: 'VU', name: 'Vanuatu', flag: '🇻🇺', color: '#dc2626' },
        { code: 'VE', name: 'Venezuela', flag: '🇻🇪', color: '#ca8a04' },
        { code: 'VN', name: 'Vietnam', flag: '🇻🇳', color: '#dc2626' },
        { code: 'YE', name: 'Yemen', flag: '🇾🇪', color: '#b91c1c' },
        { code: 'ZM', name: 'Zambia', flag: '🇿🇲', color: '#15803d' },
        { code: 'ZW', name: 'Zimbabwe', flag: '🇿🇼', color: '#15803d' }
    ];

    function buildAllCountriesSelectOptions(selectedCode = 'AE') {
        return ALL_193_COUNTRIES.map((c) => {
            const sel = c.code === selectedCode ? ' selected' : '';
            return `<option value="${c.code}"${sel}>${c.flag} ${c.name} (${c.code})</option>`;
        }).join('');
    }

    // =========================================================================
    // 3. APPLICATION STATE
    // =========================================================================
    const state = {
        panelVisible: true,
        map: null,
        tileLayerPrimary: null,
        tileLayerBackup: null,
        carMarker: null,
        destMarker: null,
        startMarker: null,
        routePassedLine: null,     // Gray line behind car
        routeRemainingLine: null,  // Blue line ahead of car

        // Route & Navigation
        startCoords: null,
        destCoords: null,
        destLabel: '',
        routeCoords: [],           // Array of [lat, lon]
        routeSteps: [],            // OSRM maneuver steps
        closestRouteIndex: 0,
        lastRerouteTs: 0,
        preferFastest: true,

        // Vehicle & Engine Telemetry
        currentSpeedKmh: 0,
        currentHeading: 0,
        engineOn: true,
        speedLimitKmh: CONFIG.defaultSpeedLimitKmh,
        isOverSpeed: false,
        currentRoadName: 'Scanning road...',

        // Geo, Region & Exemptions
        countryCode: 'AE',
        regionName: 'Dubai',
        inExemptDubaiZone: true,
        lastCountryCode: 'AE',
        lastRegionName: 'Dubai',
        lastOsmCheckTs: 0,
        lastGeoCheckTs: 0,
        lastFineTs: 0,
        lastTollTs: 0,
        lastBorderTs: 0,
        knownTollsNearRoute: [],

        // Wallet & Fines Ledger (Stored internally in base AED)
        walletBalanceAed: CONFIG.initialWalletAed,
        selectedTopupAed: 100,
        finesAndTolls: [],         // { id, title, amountAed, timestamp, paid }
        adPlaying: false,
        adTimerId: null,
        loopId: null,

        // License Plate & HUD Preview
        plateCountry: 'AE',
        plateState: 'Dubai',
        plateNumber: 'DXB 7742',
        plateCode: 'CODE-1',
        purchasedPlateCodes: ['CODE-1'],
        isLoggedIn: true,

        // Authority Impound State
        isImpounded: false,
        impoundAuthority: 'Dubai Police / RTA',
        impoundReason: '',
        impoundReleaseFeeAed: 500
    };

    // =========================================================================
    // 3B. PLATE-BASED ACCOUNT PERSISTENCE (Login / Logout by Plate ID)
    // =========================================================================
    const PLATE_STORAGE_KEY = 'gfs_nav_plate_accounts_v1';

    function getPlateAccountKey(country, plateNum, stateOrEmirate = '') {
        const cleanCountry = (country || 'AE').trim().toUpperCase();
        const cleanState = (stateOrEmirate || '').trim().toUpperCase();
        const cleanPlate = (plateNum || 'DXB 7742').trim().toUpperCase().replace(/\s+/g, ' ');
        return cleanState ? `${cleanCountry}:${cleanState}:${cleanPlate}` : `${cleanCountry}:${cleanPlate}`;
    }

    function loadAllPlateAccounts() {
        try {
            const raw = pageWin.localStorage.getItem(PLATE_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (err) {
            return {};
        }
    }

    function saveCurrentPlateAccount() {
        if (!state.isLoggedIn) return;
        try {
            const accounts = loadAllPlateAccounts();
            const key = getPlateAccountKey(state.plateCountry, state.plateNumber, state.plateState);
            accounts[key] = {
                plateCountry: state.plateCountry,
                plateState: state.plateState,
                plateNumber: state.plateNumber,
                plateCode: state.plateCode,
                purchasedPlateCodes: state.purchasedPlateCodes,
                walletBalanceAed: state.walletBalanceAed,
                finesAndTolls: state.finesAndTolls,
                isImpounded: state.isImpounded,
                impoundAuthority: state.impoundAuthority,
                impoundReason: state.impoundReason,
                impoundReleaseFeeAed: state.impoundReleaseFeeAed,
                lastLoginTs: Date.now()
            };
            pageWin.localStorage.setItem(PLATE_STORAGE_KEY, JSON.stringify(accounts));
        } catch (err) {
            // Ignore storage quota errors
        }
    }

    function loginWithPlateId(country, plateNum, stateOrEmirate = '') {
        const cleanCountry = (country || 'AE').trim().toUpperCase();
        const cleanState = (stateOrEmirate || state.plateState || 'Dubai').trim();
        const cleanPlate = (plateNum || '').trim().toUpperCase().replace(/\s+/g, ' ');
        if (!cleanPlate) {
            showToast('Please enter a valid plate number to log in.', '#f59e0b');
            return false;
        }

        const accounts = loadAllPlateAccounts();
        const key = getPlateAccountKey(cleanCountry, cleanPlate, cleanState);
        const existing = accounts[key] || accounts[getPlateAccountKey(cleanCountry, cleanPlate, '')];

        state.plateCountry = cleanCountry;
        state.plateState = cleanState;
        state.plateNumber = cleanPlate;
        state.isLoggedIn = true;

        if (existing) {
            state.plateState = existing.plateState || cleanState;
            state.plateCode = existing.plateCode || 'CODE-1';
            state.purchasedPlateCodes = Array.isArray(existing.purchasedPlateCodes) ? existing.purchasedPlateCodes : [state.plateCode];
            state.walletBalanceAed = typeof existing.walletBalanceAed === 'number' ? existing.walletBalanceAed : CONFIG.initialWalletAed;
            state.finesAndTolls = Array.isArray(existing.finesAndTolls) ? existing.finesAndTolls : [];
            state.isImpounded = Boolean(existing.isImpounded);
            state.impoundAuthority = existing.impoundAuthority || 'Dubai Police / RTA';
            state.impoundReason = existing.impoundReason || '';
            state.impoundReleaseFeeAed = existing.impoundReleaseFeeAed || 500;
            showToast(`🔓 Welcome back! Logged into [${cleanCountry} • ${state.plateState} | ${cleanPlate} | ${state.plateCode}]`, '#10b981');
        } else {
            state.plateCode = 'CODE-1';
            state.purchasedPlateCodes = ['CODE-1'];
            state.walletBalanceAed = CONFIG.initialWalletAed;
            state.finesAndTolls = [];
            state.isImpounded = false;
            state.impoundReason = '';
            saveCurrentPlateAccount();
            showToast(`🆕 Registered & logged into new plate [${cleanCountry} • ${cleanState} | ${cleanPlate}]!`, '#38bdf8');
        }

        // Sync UI elements
        const countrySel = document.getElementById('gfs-plate-country-select');
        const stateInp = document.getElementById('gfs-plate-state-input');
        const numInp = document.getElementById('gfs-plate-number-input');
        if (countrySel) countrySel.value = state.plateCountry;
        if (stateInp) stateInp.value = state.plateState;
        if (numInp) numInp.value = state.plateNumber;

        const banner = document.getElementById('gfs-impound-banner');
        if (banner) {
            banner.classList.toggle('active', state.isImpounded);
        }

        updatePlateBadges();
        updateWalletHUD();
        renderWalletModal();
        return true;
    }

    function logoutCurrentPlateAccount() {
        saveCurrentPlateAccount();
        state.isLoggedIn = false;
        updatePlateBadges();
        updateWalletHUD();
        renderWalletModal();
        showToast('🔒 Signed out of plate account. Enter your Plate ID to log back in.', '#f59e0b');
    }

    // =========================================================================
    // 4. CURRENCY & MATH HELPERS
    // =========================================================================
    function getCurrencyInfo() {
        return COUNTRY_CURRENCIES[state.countryCode] || COUNTRY_CURRENCIES.AE;
    }

    function formatLocalMoney(amountAed) {
        const cur = getCurrencyInfo();
        const converted = amountAed * cur.rateFromAed;
        const decimals = cur.code === 'JPY' || cur.code === 'YER' ? 0 : 2;
        return `${cur.symbol} ${converted.toLocaleString(undefined, {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals
        })}`;
    }

    function haversineKm(lat1, lon1, lat2, lon2) {
        const toRad = (deg) => (deg * Math.PI) / 180;
        const R = 6371;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // Check if coordinates fall inside exempted zones:
    // Dubai, Dubai emirate borders, Hatta, DXB Airport, or Dubai office firms in Socotra
    function checkExemptDubaiZones(lat, lon, reverseText = '') {
        const text = (reverseText || '').toLowerCase();

        // 1. Dubai Emirate & Borders (approx bounding box + Hatta enclave)
        const inMainDubaiBox = lat >= 24.78 && lat <= 25.36 && lon >= 54.88 && lon <= 55.62;
        const inHattaEnclave = lat >= 24.72 && lat <= 24.88 && lon >= 56.05 && lon <= 56.22;
        const inDxbAirport = lat >= 25.235 && lat <= 25.275 && lon >= 55.335 && lon <= 55.395;

        // 2. Dubai office firms in Socotra (Hadibu / Socotra Island coordinates)
        const inSocotraDubaiFirms = lat >= 12.18 && lat <= 12.72 && lon >= 53.30 && lon <= 54.55;

        if (inMainDubaiBox || inHattaEnclave || inDxbAirport || inSocotraDubaiFirms) {
            return true;
        }

        if (
            text.includes('dubai') ||
            text.includes('hatta') ||
            text.includes('dxb') ||
            text.includes('socotra')
        ) {
            return true;
        }

        return false;
    }

    // Calculate speeding fine outside exempt zones:
    // Lowest DHS 50 (50 AED) depending on severity; 200 km/h or more = DHS 700 (700 AED)
    function calculateSpeedingFineAed(actualSpeedKmh, limitKmh) {
        if (actualSpeedKmh >= 200) {
            return 700;
        }
        const overBy = Math.max(1, actualSpeedKmh - limitKmh);
        if (overBy <= 15) return 50;
        if (overBy <= 30) return 150;
        if (overBy <= 50) return 300;
        if (overBy <= 75) return 500;
        return 650;
    }

    // =========================================================================
    // 5. STYLES (Right-hand 16cm x 32cm Map, Liquid Glass HUD, Volvo XC60 Dial)
    // =========================================================================
    function buildStyles() {
        injectStyles(`
            :root {
                --gfs-glass-bg: rgba(15, 23, 42, 0.86);
                --gfs-green-glass: linear-gradient(135deg, rgba(6, 78, 59, 0.90), rgba(4, 120, 87, 0.84));
                --gfs-border: rgba(255, 255, 255, 0.18);
                --gfs-text-main: #f8fafc;
                --gfs-text-muted: #94a3b8;
            }

            /* Top-Left Master Toggle Button */
            #gfs-nav-toggle-btn {
                position: fixed;
                top: 12px;
                left: 12px;
                z-index: 10002;
                background: var(--gfs-glass-bg);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                color: #f8fafc;
                border: 1px solid var(--gfs-border);
                border-radius: 999px;
                padding: 8px 14px;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                font-size: 12px;
                font-weight: 700;
                cursor: pointer;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
                transition: transform 0.15s ease, background 0.2s ease;
            }
            #gfs-nav-toggle-btn:hover {
                transform: translateY(-1px);
                background: rgba(30, 41, 59, 0.95);
            }

            /* Top Route Search Bar */
            #gfs-top-route-bar {
                position: fixed;
                top: 12px;
                left: 170px;
                z-index: 10001;
                display: flex;
                align-items: center;
                gap: 8px;
                background: var(--gfs-glass-bg);
                backdrop-filter: blur(14px);
                -webkit-backdrop-filter: blur(14px);
                border: 1px solid var(--gfs-border);
                border-radius: 14px;
                padding: 7px 12px;
                box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #gfs-top-route-bar.panel-hidden {
                display: none !important;
            }
            .gfs-route-input {
                background: rgba(15, 23, 42, 0.85);
                border: 1px solid rgba(148, 163, 184, 0.35);
                border-radius: 8px;
                color: #f8fafc;
                padding: 6px 10px;
                font-size: 12px;
                width: 175px;
                outline: none;
            }
            .gfs-route-input:focus {
                border-color: #38bdf8;
            }
            .gfs-btn {
                border: none;
                border-radius: 8px;
                padding: 6px 11px;
                font-size: 12px;
                font-weight: 700;
                cursor: pointer;
                color: #fff;
                transition: opacity 0.15s ease, transform 0.1s ease;
            }
            .gfs-btn:hover {
                opacity: 0.92;
            }
            .gfs-btn-primary {
                background: #2563eb;
            }
            .gfs-btn-secondary {
                background: rgba(71, 85, 105, 0.85);
            }
            .gfs-btn-danger {
                background: #dc2626;
            }

            /* Green Liquid Glass Navigation HUD */
            #gfs-green-hud {
                position: fixed;
                top: 60px;
                left: 170px;
                z-index: 10001;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 14px;
                min-width: 470px;
                max-width: 620px;
                background: var(--gfs-green-glass);
                backdrop-filter: blur(16px) saturate(160%);
                -webkit-backdrop-filter: blur(16px) saturate(160%);
                border: 1px solid rgba(167, 243, 208, 0.35);
                border-radius: 16px;
                padding: 10px 16px;
                color: #ecfdf5;
                box-shadow: 0 12px 32px rgba(6, 78, 59, 0.45);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #gfs-green-hud.panel-hidden {
                display: none !important;
            }
            .gfs-hud-turn-title {
                font-size: 14px;
                font-weight: 800;
                letter-spacing: 0.2px;
            }
            .gfs-hud-subtext {
                font-size: 11px;
                color: #a7f3d0;
                margin-top: 2px;
            }
            .gfs-hud-right {
                display: flex;
                align-items: center;
                gap: 10px;
            }
            .gfs-speed-sign {
                width: 42px;
                height: 42px;
                border-radius: 50%;
                background: #ffffff;
                border: 4px solid #dc2626;
                color: #0f172a;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                font-weight: 900;
                font-size: 13px;
                line-height: 1;
                box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
                flex-shrink: 0;
            }
            .gfs-speed-sign span {
                font-size: 7px;
                font-weight: 700;
                color: #475569;
            }
            #gfs-faster-route-btn {
                background: rgba(255, 255, 255, 0.18);
                border: 1px solid rgba(255, 255, 255, 0.35);
                color: #ffffff;
                border-radius: 999px;
                padding: 6px 11px;
                font-size: 11px;
                font-weight: 700;
                cursor: pointer;
                white-space: nowrap;
            }
            #gfs-faster-route-btn:hover {
                background: rgba(255, 255, 255, 0.28);
            }

            /* Right-Hand Side 16cm x 32cm Leaflet Map Container */
            #gfs-map-wrapper {
                position: fixed;
                top: 12px;
                right: 12px;
                z-index: 10000;
                width: 16cm;
                height: 32cm;
                min-width: 340px;
                min-height: 460px;
                max-width: calc(100vw - 24px);
                max-height: calc(100vh - 152px);
                border-radius: 18px;
                overflow: hidden;
                border: 1px solid var(--gfs-border);
                box-shadow: 0 14px 40px rgba(0, 0, 0, 0.6);
                background: #0f172a;
                display: flex;
                flex-direction: column;
            }
            #gfs-map-wrapper.panel-hidden {
                display: none !important;
            }
            #gfs-leaflet-map {
                width: 100%;
                height: 100%;
                flex: 1;
                background: #1e293b;
            }
            .gfs-map-region-badge {
                position: absolute;
                top: 10px;
                right: 10px;
                z-index: 1001;
                background: rgba(15, 23, 42, 0.85);
                backdrop-filter: blur(8px);
                color: #f8fafc;
                border: 1px solid rgba(148, 163, 184, 0.35);
                border-radius: 999px;
                padding: 4px 10px;
                font-size: 11px;
                font-weight: 700;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                pointer-events: none;
            }

            /* Bottom Dock Below Right-Hand Map (Volvo XC60 Speedometer + Wallet) */
            #gfs-bottom-dock {
                position: fixed;
                bottom: 12px;
                right: 12px;
                z-index: 10001;
                width: 16cm;
                min-width: 340px;
                max-width: calc(100vw - 24px);
                background: var(--gfs-glass-bg);
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                border: 1px solid var(--gfs-border);
                border-radius: 18px;
                padding: 10px 14px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #gfs-bottom-dock.panel-hidden {
                display: none !important;
            }

            /* Volvo XC60 Circular Instrument Cluster Speedometer */
            .gfs-xc60-cluster {
                position: relative;
                width: 108px;
                height: 108px;
                border-radius: 50%;
                background: radial-gradient(circle at 50% 45%, #162032 0%, #090d16 78%, #04070d 100%);
                border: 2.5px solid rgba(148, 163, 184, 0.45);
                box-shadow: inset 0 0 14px rgba(0, 0, 0, 0.85), 0 4px 14px rgba(0, 0, 0, 0.5);
                flex-shrink: 0;
                transition: opacity 0.35s ease, filter 0.35s ease, border-color 0.35s ease;
            }
            .gfs-xc60-cluster.engine-off {
                background: #05070b;
                border-color: rgba(71, 85, 105, 0.25);
                box-shadow: inset 0 0 16px #000000;
            }
            .gfs-xc60-cluster.engine-off .gfs-xc60-dial-active {
                opacity: 0.05;
                filter: grayscale(1);
            }
            .gfs-xc60-cluster.engine-off .gfs-xc60-off-badge {
                opacity: 1;
            }
            .gfs-xc60-off-badge {
                position: absolute;
                inset: 0;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 10px;
                font-weight: 800;
                letter-spacing: 1px;
                color: rgba(148, 163, 184, 0.45);
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.35s ease;
            }
            .gfs-xc60-dial-active {
                width: 100%;
                height: 100%;
                transition: opacity 0.35s ease, filter 0.35s ease;
            }
            #gfs-xc60-needle {
                transform-origin: 60px 60px;
                transform: rotate(-130deg);
                transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
            }
            #gfs-speedo-value {
                font-size: 18px;
                font-weight: 800;
                fill: #f8fafc;
                font-variant-numeric: tabular-nums;
            }
            #gfs-speedo-value.over-limit {
                fill: #f87171;
            }
            .gfs-fine-status-text {
                font-size: 11px;
                color: var(--gfs-text-muted);
                max-width: 195px;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .gfs-wallet-summary {
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                gap: 6px;
            }
            .gfs-wallet-balance-pill {
                background: rgba(16, 185, 129, 0.16);
                border: 1px solid rgba(52, 211, 153, 0.4);
                color: #6ee7b7;
                font-size: 12px;
                font-weight: 800;
                padding: 4px 10px;
                border-radius: 999px;
            }
            #gfs-open-wallet-btn {
                background: linear-gradient(135deg, #2563eb, #1d4ed8);
                color: #ffffff;
                border: none;
                border-radius: 10px;
                padding: 7px 12px;
                font-size: 12px;
                font-weight: 700;
                cursor: pointer;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.4);
            }

            /* Wallet & Ad Modal */
            #gfs-wallet-modal {
                position: fixed;
                inset: 0;
                z-index: 10010;
                background: rgba(2, 6, 23, 0.78);
                backdrop-filter: blur(8px);
                display: none;
                align-items: center;
                justify-content: center;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #gfs-wallet-modal.open {
                display: flex;
            }
            .gfs-modal-card {
                width: 440px;
                max-width: 94vw;
                max-height: 88vh;
                overflow-y: auto;
                background: #0f172a;
                border: 1px solid rgba(148, 163, 184, 0.3);
                border-radius: 20px;
                padding: 20px;
                color: #f8fafc;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.75);
            }
            .gfs-modal-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 14px;
            }
            .gfs-topup-box {
                background: rgba(30, 41, 59, 0.75);
                border: 1px solid rgba(148, 163, 184, 0.22);
                border-radius: 14px;
                padding: 12px;
                margin-bottom: 14px;
            }
            .gfs-preset-row {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                margin: 8px 0;
            }
            .gfs-preset-btn {
                background: rgba(51, 65, 85, 0.9);
                border: 1px solid rgba(148, 163, 184, 0.3);
                color: #e2e8f0;
                border-radius: 8px;
                padding: 5px 9px;
                font-size: 11px;
                font-weight: 700;
                cursor: pointer;
            }
            .gfs-preset-btn:hover {
                background: #2563eb;
                border-color: #60a5fa;
            }
            .gfs-fine-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                background: rgba(30, 41, 59, 0.65);
                border: 1px solid rgba(148, 163, 184, 0.18);
                border-radius: 12px;
                padding: 10px;
                margin-bottom: 8px;
            }
            .gfs-ad-overlay {
                background: linear-gradient(135deg, #1e1b4b, #312e81);
                border: 1px solid #818cf8;
                border-radius: 14px;
                padding: 14px;
                margin-bottom: 14px;
                text-align: center;
                display: none;
            }
            .gfs-ad-overlay.active {
                display: block;
            }

            /* Toast Banner */
            #gfs-toast {
                position: fixed;
                bottom: 145px;
                right: 20px;
                z-index: 10009;
                background: rgba(15, 23, 42, 0.94);
                border-left: 4px solid #38bdf8;
                color: #f8fafc;
                padding: 10px 14px;
                border-radius: 10px;
                font-size: 12px;
                font-weight: 600;
                box-shadow: 0 10px 25px rgba(0, 0, 0, 0.5);
                opacity: 0;
                pointer-events: none;
                transform: translateY(8px);
                transition: opacity 0.25s ease, transform 0.25s ease;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #gfs-toast.visible {
                opacity: 1;
                transform: translateY(0);
            }

            /* Speed Radar Camera Flash Overlay */
            #gfs-radar-flash {
                position: fixed;
                inset: 0;
                z-index: 10025;
                pointer-events: none;
                opacity: 0;
                background: radial-gradient(circle at center, rgba(255, 255, 255, 0.98) 0%, rgba(254, 202, 202, 0.85) 55%, rgba(220, 38, 38, 0.65) 100%);
            }
            #gfs-radar-flash.flashing {
                animation: gfsRadarFlashAnim 0.75s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            }
            @keyframes gfsRadarFlashAnim {
                0% { opacity: 0.96; }
                18% { opacity: 0.25; }
                32% { opacity: 0.92; }
                100% { opacity: 0; }
            }

            /* License Plate Mini Preview Badge */
            .gfs-plate-preview-badge {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                background: #f8fafc;
                color: #0f172a;
                border: 2px solid #0f172a;
                border-radius: 5px;
                padding: 2px 7px;
                font-family: "Courier New", monospace;
                font-size: 11px;
                font-weight: 900;
                letter-spacing: 0.8px;
                box-shadow: 0 2px 6px rgba(0,0,0,0.4);
            }
            .gfs-plate-country-tag {
                background: #1d4ed8;
                color: #ffffff;
                padding: 1px 4px;
                border-radius: 3px;
                font-size: 9px;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            }

            /* Authority Impound Lockout Banner */
            #gfs-impound-banner {
                position: fixed;
                top: 116px;
                left: 170px;
                z-index: 10008;
                display: none;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                min-width: 470px;
                max-width: 620px;
                background: linear-gradient(135deg, rgba(127, 29, 29, 0.96), rgba(153, 27, 27, 0.94));
                border: 2px solid #f87171;
                border-radius: 14px;
                padding: 10px 16px;
                color: #fef2f2;
                box-shadow: 0 12px 32px rgba(127, 29, 29, 0.65);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #gfs-impound-banner.active {
                display: flex;
            }
        `);
    }

    function showToast(message, accentColor = '#38bdf8') {
        const toastEl = document.getElementById('gfs-toast');
        if (!toastEl) return;
        toastEl.textContent = message;
        toastEl.style.borderLeftColor = accentColor;
        toastEl.classList.add('visible');
        safeSetTimeout(() => {
            toastEl.classList.remove('visible');
        }, 4200);
    }

    // =========================================================================
    // 6. UI CONSTRUCTION
    // =========================================================================
    function buildUI() {
        // 1. Top-Left Master Toggle
        const toggleBtn = safeCreateElement('button');
        toggleBtn.id = 'gfs-nav-toggle-btn';
        toggleBtn.type = 'button';
        toggleBtn.textContent = '🗺️ Hide NAV Map';
        safeAppendChild(document.body, toggleBtn);

        // 2. Top Route Input Bar
        const topBar = safeCreateElement('div');
        topBar.id = 'gfs-top-route-bar';
        topBar.innerHTML = `
            <input id="gfs-start-input" class="gfs-route-input" type="text" placeholder="Start (blank = live aircraft)" />
            <input id="gfs-dest-input" class="gfs-route-input" type="text" placeholder="Destination (e.g., Hatta, DXB)" />
            <button id="gfs-start-route-btn" class="gfs-btn gfs-btn-primary" style="background:#059669;" type="button">▶ Start</button>
            <button id="gfs-go-route-btn" class="gfs-btn gfs-btn-primary" type="button">Route</button>
            <button id="gfs-clear-route-btn" class="gfs-btn gfs-btn-secondary" type="button">Clear</button>
            <button id="gfs-open-plate-btn" class="gfs-btn gfs-btn-secondary" type="button" title="Configure Country & Aircraft Nose/Hood License Plate">🚘 Plate</button>
        `;
        safeAppendChild(document.body, topBar);

        // 2b. Authority Impound Alert Banner
        const impoundBanner = safeCreateElement('div');
        impoundBanner.id = 'gfs-impound-banner';
        impoundBanner.innerHTML = `
            <div>
                <div id="gfs-impound-title" style="font-size:13px;font-weight:900;letter-spacing:0.3px;">🚨 VEHICLE IMPOUNDED BY AUTHORITY</div>
                <div id="gfs-impound-sub" style="font-size:11px;color:#fecaca;margin-top:2px;">Insufficient balance for violation. Engine & wheels locked until release fee is paid.</div>
            </div>
            <button id="gfs-impound-pay-btn" class="gfs-btn gfs-btn-primary" style="background:#f59e0b;color:#0f172a;white-space:nowrap;" type="button">Pay Release</button>
        `;
        safeAppendChild(document.body, impoundBanner);

        // 3. Green Liquid Glass Navigation HUD
        const greenHud = safeCreateElement('div');
        greenHud.id = 'gfs-green-hud';
        greenHud.innerHTML = `
            <div>
                <div id="gfs-hud-instruction" class="gfs-hud-turn-title">Ready for Navigation</div>
                <div id="gfs-hud-subtext" class="gfs-hud-subtext">Set a destination for exact road-by-road blue routing</div>
            </div>
            <div class="gfs-hud-right">
                <div id="gfs-hud-plate-badge" class="gfs-plate-preview-badge" title="Active Vehicle License Plate" style="cursor:pointer;"><span class="gfs-plate-country-tag">AE</span><span>DXB 7742</span></div>
                <button id="gfs-faster-route-btn" type="button" title="Search OSRM for faster alternative routes">⚡ Faster Route</button>
                <div class="gfs-speed-sign" title="Current OSM Road Speed Limit">
                    <div id="gfs-hud-limit-val">100</div>
                    <span>LIMIT</span>
                </div>
            </div>
        `;
        safeAppendChild(document.body, greenHud);

        // 4. Right-Hand Side 16cm x 32cm Leaflet Map Wrapper
        const mapWrapper = safeCreateElement('div');
        mapWrapper.id = 'gfs-map-wrapper';
        mapWrapper.innerHTML = `
            <div id="gfs-region-badge" class="gfs-map-region-badge">AE • Dubai (Exempt Zone)</div>
            <div id="gfs-leaflet-map"></div>
        `;
        safeAppendChild(document.body, mapWrapper);

        // 5. Bottom Dock Below Map (Volvo XC60 Circular Speedometer & Wallet)
        const bottomDock = safeCreateElement('div');
        bottomDock.id = 'gfs-bottom-dock';
        bottomDock.innerHTML = `
            <div style="display:flex; align-items:center; gap:10px;">
                <div id="gfs-xc60-cluster" class="gfs-xc60-cluster" title="Volvo XC60 Speedometer (Turns off when engine is off)">
                    <svg class="gfs-xc60-dial-active" viewBox="0 0 120 120">
                        <defs>
                            <linearGradient id="gfs-xc60-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.85"/>
                                <stop offset="70%" stop-color="#e2e8f0" stop-opacity="0.65"/>
                                <stop offset="100%" stop-color="#ef4444" stop-opacity="0.9"/>
                            </linearGradient>
                        </defs>
                        <path d="M 22 92 A 50 50 0 1 1 98 92" fill="none" stroke="url(#gfs-xc60-ring)" stroke-width="2.5" stroke-linecap="round"/>
                        <g id="gfs-xc60-ticks"></g>
                        <circle cx="60" cy="60" r="23" fill="rgba(9, 13, 22, 0.92)" stroke="rgba(148, 163, 184, 0.3)" stroke-width="1"/>
                        <text id="gfs-speedo-value" x="60" y="61" text-anchor="middle" dominant-baseline="middle">0</text>
                        <text x="60" y="73" text-anchor="middle" font-size="6.5" font-weight="700" fill="#94a3b8" letter-spacing="0.6">KM/H</text>
                        <g id="gfs-xc60-needle">
                            <polygon points="58.6,64 60,15 61.4,64" fill="#ef4444"/>
                            <circle cx="60" cy="60" r="4.5" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.2"/>
                        </g>
                    </svg>
                    <div class="gfs-xc60-off-badge">ENGINE OFF</div>
                </div>
                <div>
                    <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
                        <div id="gfs-engine-status-label" style="font-size:11px; font-weight:800; color:#34d399;">⚡ IGNITION ON</div>
                        <div id="gfs-dock-plate-badge" class="gfs-plate-preview-badge"><span class="gfs-plate-country-tag">AE</span><span>DXB 7742</span></div>
                    </div>
                    <div id="gfs-latest-fine-detail" class="gfs-fine-status-text">No fines or tolls yet</div>
                </div>
            </div>
            <div class="gfs-wallet-summary">
                <div id="gfs-wallet-pill" class="gfs-wallet-balance-pill">Wallet: AED 25.00</div>
                <button id="gfs-open-wallet-btn" type="button">💳 Wallet / Pay</button>
            </div>
        `;
        safeAppendChild(document.body, bottomDock);
        buildXc60DialTicks();

        // 6. Wallet, Plate Generator & Ad-Gated Payment Modal
        const walletModal = safeCreateElement('div');
        walletModal.id = 'gfs-wallet-modal';
        walletModal.innerHTML = `
            <div class="gfs-modal-card">
                <div class="gfs-modal-header">
                    <div>
                        <div style="font-size:16px; font-weight:800;">💳 Digital NAV Wallet, Plate & Fines</div>
                        <div id="gfs-modal-balance-sub" style="font-size:12px; color:#6ee7b7; font-weight:700;">Balance: AED 25.00 (Max 190,000 AED)</div>
                    </div>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button id="gfs-signout-plate-btn" class="gfs-btn gfs-btn-danger" type="button" title="Sign out of current plate account">Sign Out</button>
                        <button id="gfs-close-wallet-btn" class="gfs-btn gfs-btn-secondary" type="button">✕</button>
                    </div>
                </div>

                <!-- Plate ID Login Recovery Screen (Shown when signed out) -->
                <div id="gfs-plate-login-box" class="gfs-topup-box" style="display:none; border:1px solid #38bdf8;">
                    <div style="font-size:13px; font-weight:800; color:#38bdf8; margin-bottom:4px;">🔑 Identify Your Plate Number to Log Back In</div>
                    <div style="font-size:11px; color:#cbd5e1; margin-bottom:10px;">
                        Enter your registered country, state/emirate, and plate number to restore your wallet balance, fines ledger, and vehicle status.
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                        <select id="gfs-login-country-select" class="gfs-route-input" style="width:155px;">
                            ${buildAllCountriesSelectOptions('AE')}
                        </select>
                        <input id="gfs-login-state-input" class="gfs-route-input" style="width:110px;" type="text" maxlength="20" placeholder="State / Emirate" />
                        <input id="gfs-login-plate-input" class="gfs-route-input" style="flex:1; min-width:110px; width:auto; text-transform:uppercase;" type="text" maxlength="12" placeholder="Plate Number" />
                        <button id="gfs-login-plate-submit-btn" class="gfs-btn gfs-btn-primary" type="button">Log In</button>
                    </div>
                    <div id="gfs-saved-plates-list" style="margin-top:8px;"></div>
                </div>

                <!-- Active Account Content (Shown when logged in) -->
                <div id="gfs-account-active-body">

                <!-- Country, State & Nose/Hood License Plate Generator + Buyable Plate Code -->
                <div class="gfs-topup-box">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:6px; flex-wrap:wrap;">
                        <span style="font-size:12px; font-weight:800;">🚘 193-Country Plate, State &amp; Buyable Code</span>
                        <div id="gfs-modal-plate-preview" class="gfs-plate-preview-badge"><span class="gfs-plate-country-tag">AE</span><span>DUBAI • DXB 7742 • CODE-1</span></div>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                        <select id="gfs-plate-country-select" class="gfs-route-input" style="flex:1; min-width:160px; width:auto;">
                            ${buildAllCountriesSelectOptions('AE')}
                        </select>
                        <input id="gfs-plate-state-input" class="gfs-route-input" style="width:125px;" type="text" maxlength="20" value="Dubai" placeholder="Country State" />
                    </div>
                    <div style="display:flex; gap:8px; margin-bottom:8px;">
                        <input id="gfs-plate-number-input" class="gfs-route-input" style="flex:1; width:auto; text-transform:uppercase;" type="text" maxlength="12" value="DXB 7742" placeholder="Plate Number" />
                        <button id="gfs-apply-plate-btn" class="gfs-btn gfs-btn-primary" type="button">Mount</button>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; background:rgba(15,23,42,0.7); padding:8px 10px; border-radius:10px; border:1px solid rgba(148,163,184,0.2);">
                        <div>
                            <div id="gfs-active-plate-code-label" style="font-size:11px; font-weight:800; color:#38bdf8;">Active Plate Code: CODE-1</div>
                            <div id="gfs-buy-plate-code-cost" style="font-size:10px; color:#94a3b8;">Buy a custom plate code (e.g. CODE-5 / VIP): AED 250.00</div>
                        </div>
                        <button id="gfs-buy-plate-code-btn" class="gfs-btn gfs-btn-primary" style="background:#059669; white-space:nowrap;" type="button">🏷️ Buy Code</button>
                    </div>
                    <div style="font-size:10px; color:#94a3b8; margin-top:5px;">
                        Displays your selected country, state, plate number &amp; code live on the navigation HUD.
                    </div>
                </div>

                <!-- Sponsored Ad Player Box -->
                <div id="gfs-ad-overlay" class="gfs-ad-overlay">
                    <div style="font-size:12px; font-weight:800; color:#c7d2fe;">📺 SPONSORED REWARDED AD PLAYING</div>
                    <div id="gfs-ad-desc" style="font-size:11px; color:#e0e7ff; margin:4px 0;">Please wait for countdown to complete...</div>
                    <div id="gfs-ad-countdown" style="font-size:22px; font-weight:900; color:#ffffff;">5s</div>
                </div>

                <!-- Top-Up Counter (Max 190,000 AED) -->
                <div class="gfs-topup-box">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-size:12px; font-weight:800;">Add Funds (Base AED, Max 190,000)</span>
                        <span id="gfs-topup-local-preview" style="font-size:11px; color:#38bdf8; font-weight:700;">= AED 100.00</span>
                    </div>
                    <div class="gfs-preset-row">
                        <button class="gfs-preset-btn" data-aed="10" type="button">+10 AED</button>
                        <button class="gfs-preset-btn" data-aed="500" type="button">+500 AED</button>
                        <button class="gfs-preset-btn" data-aed="2500" type="button">+2,500 AED</button>
                        <button class="gfs-preset-btn" data-aed="50000" type="button">+50,000 AED</button>
                        <button class="gfs-preset-btn" data-aed="190000" type="button">Max 190k</button>
                    </div>
                    <div style="display:flex; gap:8px; margin-top:6px;">
                        <input id="gfs-topup-input" class="gfs-route-input" style="flex:1; width:auto;" type="number" min="1" max="190000" value="100" />
                        <button id="gfs-watch-ad-topup-btn" class="gfs-btn gfs-btn-primary" type="button">▶ Watch Ad & Add</button>
                    </div>
                    <div style="font-size:10px; color:#94a3b8; margin-top:5px;">
                        • Up to DHS 1,000: 5s ad • Above DHS 1,000: 40s ad
                    </div>
                </div>

                <!-- Fines & Tolls Ledger -->
                <div style="font-size:12px; font-weight:800; margin-bottom:8px;">Active Violations & Toll Deductions</div>
                <div id="gfs-fines-list"></div>
                </div>
            </div>
        `;
        safeAppendChild(document.body, walletModal);

        // 7. Toast Notification & Radar Camera Flash
        const toast = safeCreateElement('div');
        toast.id = 'gfs-toast';
        safeAppendChild(document.body, toast);

        const radarFlash = safeCreateElement('div');
        radarFlash.id = 'gfs-radar-flash';
        safeAppendChild(document.body, radarFlash);

        // Bind UI Events
        bindEvents();
    }

    function buildXc60DialTicks() {
        const ticksGroup = document.getElementById('gfs-xc60-ticks');
        if (!ticksGroup) return;

        const maxSpeed = 260;
        const startAngleDeg = -130;
        const sweepAngleDeg = 260;
        let svgMarkup = '';

        for (let spd = 0; spd <= maxSpeed; spd += 10) {
            const ratio = spd / maxSpeed;
            const deg = startAngleDeg + ratio * sweepAngleDeg;
            const rad = ((deg - 90) * Math.PI) / 180;
            const isMajor = spd % 20 === 0;
            const isRedZone = spd >= 200;

            const rOuter = 47;
            const rInner = isMajor ? 41.5 : 44;
            const x1 = (60 + rInner * Math.cos(rad)).toFixed(1);
            const y1 = (60 + rInner * Math.sin(rad)).toFixed(1);
            const x2 = (60 + rOuter * Math.cos(rad)).toFixed(1);
            const y2 = (60 + rOuter * Math.sin(rad)).toFixed(1);

            const strokeColor = isRedZone ? '#ef4444' : (isMajor ? '#f8fafc' : '#64748b');
            const strokeW = isMajor ? '1.3' : '0.8';
            svgMarkup += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${strokeColor}" stroke-width="${strokeW}" stroke-linecap="round"/>`;

            if (spd % 40 === 0 || spd === 260) {
                const rText = 33.5;
                const tx = (60 + rText * Math.cos(rad)).toFixed(1);
                const ty = (60 + rText * Math.sin(rad)).toFixed(1);
                const textColor = isRedZone ? '#fca5a5' : '#cbd5e1';
                svgMarkup += `<text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle" font-size="6.4" font-weight="700" fill="${textColor}">${spd}</text>`;
            }
        }

        ticksGroup.innerHTML = svgMarkup;
    }

    function bindEvents() {
        const toggleBtn = document.getElementById('gfs-nav-toggle-btn');
        safeAddEventListener(toggleBtn, 'click', () => {
            state.panelVisible = !state.panelVisible;
            const ids = ['gfs-top-route-bar', 'gfs-green-hud', 'gfs-map-wrapper', 'gfs-bottom-dock'];
            ids.forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.classList.toggle('panel-hidden', !state.panelVisible);
            });
            toggleBtn.textContent = state.panelVisible ? '🗺️ Hide NAV Map' : '🗺️ Show NAV Map';
            if (state.panelVisible && state.map) {
                safeSetTimeout(() => state.map.invalidateSize(), 150);
            }
        });

        safeAddEventListener(document.getElementById('gfs-go-route-btn'), 'click', () => {
            planRouteFromInputs(false);
        });

        safeAddEventListener(document.getElementById('gfs-start-route-btn'), 'click', () => {
            const startInput = document.getElementById('gfs-start-input');
            const destInput = document.getElementById('gfs-dest-input');
            const greenHud = document.getElementById('gfs-green-hud');
            if (greenHud) greenHud.classList.remove('panel-hidden');
            if (destInput && !destInput.value.trim() && !state.destCoords) {
                destInput.value = 'Hatta, UAE';
            }
            if (startInput && !startInput.value.trim()) {
                const pos = getAircraftState();
                startInput.value = `${pos.lat.toFixed(4)}, ${pos.lon.toFixed(4)}`;
            }
            planRouteFromInputs(false);
        });

        safeAddEventListener(document.getElementById('gfs-faster-route-btn'), 'click', () => {
            if (!state.destCoords) {
                showToast('Enter a destination first to search for faster routes.', '#f59e0b');
                return;
            }
            planRouteFromInputs(true);
        });

        safeAddEventListener(document.getElementById('gfs-clear-route-btn'), 'click', clearCurrentRoute);

        safeAddEventListener(document.getElementById('gfs-open-wallet-btn'), 'click', () => {
            renderWalletModal();
            const modal = document.getElementById('gfs-wallet-modal');
            if (modal) modal.classList.add('open');
        });

        safeAddEventListener(document.getElementById('gfs-open-plate-btn'), 'click', () => {
            renderWalletModal();
            const modal = document.getElementById('gfs-wallet-modal');
            if (modal) modal.classList.add('open');
        });

        safeAddEventListener(document.getElementById('gfs-hud-plate-badge'), 'click', () => {
            renderWalletModal();
            const modal = document.getElementById('gfs-wallet-modal');
            if (modal) modal.classList.add('open');
        });

        safeAddEventListener(document.getElementById('gfs-impound-pay-btn'), 'click', () => {
            renderWalletModal();
            const modal = document.getElementById('gfs-wallet-modal');
            if (modal) modal.classList.add('open');
        });

        safeAddEventListener(document.getElementById('gfs-apply-plate-btn'), 'click', () => {
            const countrySel = document.getElementById('gfs-plate-country-select');
            const stateInp = document.getElementById('gfs-plate-state-input');
            const numInp = document.getElementById('gfs-plate-number-input');
            const nextCountry = countrySel ? countrySel.value : 'AE';
            const nextState = (stateInp && stateInp.value.trim()) || 'National';
            const nextPlate = (numInp && numInp.value.trim().toUpperCase()) || 'DXB 7742';
            saveCurrentPlateAccount();
            loginWithPlateId(nextCountry, nextPlate, nextState);
        });

        safeAddEventListener(document.getElementById('gfs-buy-plate-code-btn'), 'click', () => {
            if (!state.isLoggedIn) {
                showToast('Please log into a plate account first.', '#f59e0b');
                return;
            }
            const nextCodeNum = (state.purchasedPlateCodes ? state.purchasedPlateCodes.length : 1) + 1;
            const newCode = `CODE-${nextCodeNum}`;
            const codeCostAed = nextCodeNum >= 5 ? 1200 : 250;

            const finalizeCodePurchase = () => {
                state.walletBalanceAed = Math.max(0, state.walletBalanceAed - codeCostAed);
                state.plateCode = newCode;
                if (!Array.isArray(state.purchasedPlateCodes)) state.purchasedPlateCodes = [];
                state.purchasedPlateCodes.push(newCode);
                state.finesAndTolls.unshift({
                    id: 'code-' + Date.now(),
                    title: `Purchased Plate Code (${newCode} • ${state.plateCountry} ${state.plateState})`,
                    amountAed: codeCostAed,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    paid: true
                });
                saveCurrentPlateAccount();
                updatePlateBadges();
                updateWalletHUD();
                renderWalletModal();
                showToast(`🏷️ Bought & mounted plate code ${newCode} for ${formatLocalMoney(codeCostAed)}!`, '#10b981');
            };

            if (state.walletBalanceAed < codeCostAed) {
                const deficitAed = codeCostAed - state.walletBalanceAed;
                const adSec = deficitAed > 1000 ? 40 : 5;
                startSponsoredAd(adSec, `Cover ${formatLocalMoney(deficitAed)} for ${newCode}`, () => {
                    state.walletBalanceAed += deficitAed;
                    finalizeCodePurchase();
                });
                return;
            }

            if (codeCostAed > 1000) {
                startSponsoredAd(40, `Confirm High-Tier Plate Code ${newCode}`, finalizeCodePurchase);
            } else {
                finalizeCodePurchase();
            }
        });

        safeAddEventListener(document.getElementById('gfs-signout-plate-btn'), 'click', () => {
            logoutCurrentPlateAccount();
        });

        safeAddEventListener(document.getElementById('gfs-login-plate-submit-btn'), 'click', () => {
            const cSel = document.getElementById('gfs-login-country-select');
            const sInp = document.getElementById('gfs-login-state-input');
            const pInp = document.getElementById('gfs-login-plate-input');
            loginWithPlateId(cSel ? cSel.value : 'AE', pInp ? pInp.value : '', sInp ? sInp.value : '');
        });

        safeAddEventListener(document.getElementById('gfs-close-wallet-btn'), 'click', () => {
            const modal = document.getElementById('gfs-wallet-modal');
            if (modal) modal.classList.remove('open');
        });

        const topupInput = document.getElementById('gfs-topup-input');
        safeAddEventListener(topupInput, 'input', () => {
            let val = parseFloat(topupInput.value) || 0;
            if (val > CONFIG.maxWalletAed) {
                val = CONFIG.maxWalletAed;
                topupInput.value = String(val);
            }
            state.selectedTopupAed = Math.max(0, val);
            updateTopupPreview();
        });

        document.querySelectorAll('.gfs-preset-btn').forEach((btn) => {
            safeAddEventListener(btn, 'click', () => {
                const aedVal = Math.min(CONFIG.maxWalletAed, parseFloat(btn.getAttribute('data-aed')) || 100);
                state.selectedTopupAed = aedVal;
                if (topupInput) topupInput.value = String(aedVal);
                updateTopupPreview();
            });
        });

        safeAddEventListener(document.getElementById('gfs-watch-ad-topup-btn'), 'click', () => {
            const addAed = Math.min(CONFIG.maxWalletAed, Math.max(1, parseFloat(topupInput.value) || 0));
            if (state.walletBalanceAed >= CONFIG.maxWalletAed) {
                showToast('Wallet is already at the 190,000 AED maximum limit!', '#f59e0b');
                return;
            }
            const allowedAddAed = Math.min(addAed, CONFIG.maxWalletAed - state.walletBalanceAed);
            const adSeconds = allowedAddAed > 1000 ? 40 : 5;
            startSponsoredAd(adSeconds, `Top up ${formatLocalMoney(allowedAddAed)}`, () => {
                state.walletBalanceAed = Math.min(CONFIG.maxWalletAed, state.walletBalanceAed + allowedAddAed);
                saveCurrentPlateAccount();
                updateWalletHUD();
                renderWalletModal();
                showToast(`Credited ${formatLocalMoney(allowedAddAed)} to your wallet!`, '#10b981');
            });
        });

        // Prevent GeoFS keyboard flight shortcuts while typing in inputs
        const inputs = [
            document.getElementById('gfs-start-input'),
            document.getElementById('gfs-dest-input'),
            document.getElementById('gfs-plate-state-input'),
            document.getElementById('gfs-plate-number-input'),
            document.getElementById('gfs-login-state-input'),
            document.getElementById('gfs-login-plate-input'),
            topupInput
        ];
        inputs.forEach((inp) => {
            if (!inp) return;
            ['keydown', 'keyup', 'keypress'].forEach((evt) => {
                safeAddEventListener(inp, evt, (e) => e.stopPropagation(), true);
            });
        });
    }

    // =========================================================================
    // 6B. HUD LICENSE PLATE PREVIEW & RADAR FLASH / IMPOUND
    // =========================================================================
    function updatePlateBadges() {
        const countryObj = ALL_193_COUNTRIES.find((c) => c.code === state.plateCountry);
        const stripBg = state.isLoggedIn ? ((countryObj && countryObj.color) || '#1d4ed8') : '#64748b';
        const stateTag = state.plateState ? `${state.plateState.toUpperCase()} • ` : '';
        const codeTag = state.plateCode ? ` • ${state.plateCode}` : '';
        const html = state.isLoggedIn
            ? `<span class="gfs-plate-country-tag" style="background:${stripBg};">${state.plateCountry}</span><span>${stateTag}${state.plateNumber}${codeTag}</span>`
            : `<span class="gfs-plate-country-tag" style="background:#64748b;">ID</span><span>LOG IN</span>`;
        const hudBadge = document.getElementById('gfs-hud-plate-badge');
        const dockBadge = document.getElementById('gfs-dock-plate-badge');
        const modalBadge = document.getElementById('gfs-modal-plate-preview');
        if (hudBadge) hudBadge.innerHTML = html;
        if (dockBadge) dockBadge.innerHTML = html;
        if (modalBadge) modalBadge.innerHTML = html;

        const codeLbl = document.getElementById('gfs-active-plate-code-label');
        const costLbl = document.getElementById('gfs-buy-plate-code-cost');
        const nextCodeNum = (state.purchasedPlateCodes ? state.purchasedPlateCodes.length : 1) + 1;
        const nextCostAed = nextCodeNum >= 5 ? 1200 : 250;
        if (codeLbl) codeLbl.textContent = `Active Plate Code: ${state.plateCode || 'CODE-1'}`;
        if (costLbl) costLbl.textContent = `Buy CODE-${nextCodeNum}: ${formatLocalMoney(nextCostAed)}`;
    }

    function triggerRadarCameraFlash() {
        const flashEl = document.getElementById('gfs-radar-flash');
        if (!flashEl) return;
        flashEl.classList.remove('flashing');
        void flashEl.offsetWidth; // Reflow to restart animation
        flashEl.classList.add('flashing');
    }

    function getLocalAuthorityName() {
        if (state.inExemptDubaiZone || state.countryCode === 'AE') {
            return 'Dubai Police / RTA Traffic Authority';
        }
        const authorities = {
            SA: 'Saudi Traffic Police (Muroor)',
            OM: 'Royal Oman Police (ROP)',
            QA: 'Qatar Traffic Department',
            KW: 'Kuwait General Traffic Dept',
            BH: 'Bahrain General Directorate of Traffic',
            YE: 'Socotra / Yemen Traffic Authority',
            US: 'State Highway Patrol',
            GB: 'UK Metropolitan / Highway Police',
            DE: 'Polizei Autobahn Patrol',
            FR: 'Gendarmerie Nationale',
            JP: 'National Police Agency',
            IN: 'Regional Transport Office (RTO)'
        };
        return authorities[state.countryCode] || `${state.regionName} Highway Authority`;
    }

    function triggerVehicleImpound(reasonText, owedAmountAed) {
        if (state.isImpounded) return;
        state.isImpounded = true;
        state.impoundAuthority = getLocalAuthorityName();
        state.impoundReason = reasonText;
        state.impoundReleaseFeeAed = Math.max(250, Math.round(owedAmountAed));

        const banner = document.getElementById('gfs-impound-banner');
        const titleEl = document.getElementById('gfs-impound-title');
        const subEl = document.getElementById('gfs-impound-sub');
        const payBtn = document.getElementById('gfs-impound-pay-btn');

        if (titleEl) {
            titleEl.textContent = `🚨 IMPOUNDED BY ${state.impoundAuthority.toUpperCase()}`;
        }
        if (subEl) {
            subEl.textContent = `Plate [${state.plateCountry} ${state.plateNumber}] seized due to insufficient balance (${reasonText}).`;
        }
        if (payBtn) {
            payBtn.textContent = `Release (${formatLocalMoney(state.impoundReleaseFeeAed)})`;
        }
        if (banner) {
            banner.classList.add('active');
        }

        // Record impound release fee in ledger
        state.finesAndTolls.unshift({
            id: 'impound-' + Date.now(),
            title: `Impound Release Fee — ${state.impoundAuthority}`,
            amountAed: state.impoundReleaseFeeAed,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            paid: false,
            isImpoundRelease: true
        });
        saveCurrentPlateAccount();

        showToast(`🚨 Vehicle impounded by ${state.impoundAuthority} due to insufficient balance!`, '#dc2626');
    }

    function enforceImpoundVehicleLock() {
        if (!state.isImpounded) return;
        try {
            const g = pageWin.geofs;
            if (g && g.aircraft && g.aircraft.instance) {
                const inst = g.aircraft.instance;
                if (typeof inst.groundSpeed === 'number') inst.groundSpeed = 0;
                if (g.animation && g.animation.values) {
                    g.animation.values.throttle = 0;
                }
            }
        } catch (err) {
            // Ignore lock errors
        }
    }

    // =========================================================================
    // 7. LEAFLET LOADER & MAP INITIALIZATION
    // =========================================================================
    function loadLeafletFromCdns() {
        return new Promise((resolve, reject) => {
            if (pageWin.L && typeof pageWin.L.map === 'function') {
                resolve(pageWin.L);
                return;
            }
            if (window.L && typeof window.L.map === 'function') {
                resolve(window.L);
                return;
            }

            const cssUrls = [
                'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
                'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
                'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'
            ];
            const jsUrls = [
                'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
                'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
                'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'
            ];

            const link = safeCreateElement('link');
            link.rel = 'stylesheet';
            link.href = cssUrls[0];
            safeAppendChild(document.head || document.documentElement, link);

            let idx = 0;
            function tryNextScript() {
                if (idx >= jsUrls.length) {
                    reject(new Error('All Leaflet CDNs failed to load'));
                    return;
                }
                const script = safeCreateElement('script');
                script.src = jsUrls[idx++];
                script.async = true;
                script.onload = () => {
                    const leafletLib = pageWin.L || window.L;
                    if (leafletLib && typeof leafletLib.map === 'function') {
                        resolve(leafletLib);
                    } else {
                        tryNextScript();
                    }
                };
                script.onerror = () => tryNextScript();
                safeAppendChild(document.head || document.documentElement, script);
            }

            tryNextScript();
        });
    }

    async function initLeafletMap() {
        const mapContainer = document.getElementById('gfs-leaflet-map');
        if (!mapContainer) return;

        try {
            const L = await loadLeafletFromCdns();
            pageWin.L = L;
            const pos = getAircraftState();

            state.map = L.map('gfs-leaflet-map', {
                center: [pos.lat, pos.lon],
                zoom: 14,
                zoomControl: true,
                attributionControl: false
            });

            state.tileLayerPrimary = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19
            }).addTo(state.map);

            state.tileLayerBackup = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
                maxZoom: 19
            });

            state.tileLayerPrimary.on('tileerror', () => {
                if (state.map && !state.map.hasLayer(state.tileLayerBackup)) {
                    state.tileLayerBackup.addTo(state.map);
                }
            });

            const carIcon = L.divIcon({
                className: 'gfs-car-marker',
                html: `<div id="gfs-car-arrow" style="width:24px;height:24px;background:#2563eb;border:3px solid #ffffff;border-radius:50%;box-shadow:0 0 12px rgba(37,99,235,0.9);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:900;">▲</div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });

            state.carMarker = L.marker([pos.lat, pos.lon], { icon: carIcon }).addTo(state.map);

            safeSetTimeout(() => state.map && state.map.invalidateSize(), 250);
            safeSetTimeout(() => state.map && state.map.invalidateSize(), 1000);
            safeAddEventListener(pageWin, 'resize', () => {
                if (state.map) state.map.invalidateSize();
            });
        } catch (err) {
            mapContainer.innerHTML = `<div style="padding:20px;color:#f87171;font-size:13px;font-weight:700;">Map offline: Unable to load Leaflet tiles (${err.message}).</div>`;
        }
    }

    // =========================================================================
    // 8. GEOCODING, OSRM ROAD-BY-ROAD ROUTING & PASSED GRAY / REMAINING BLUE PATH
    // =========================================================================
    async function geocodePlace(query) {
        if (!safeFetch || !query) return null;
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
        const res = await safeFetch(url, { headers: { 'Accept-Language': 'en' } });
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
            return {
                lat: parseFloat(data[0].lat),
                lon: parseFloat(data[0].lon),
                name: data[0].display_name.split(',')[0]
            };
        }
        return null;
    }

    async function planRouteFromInputs(forceAlternative = false) {
        const startInput = document.getElementById('gfs-start-input');
        const destInput = document.getElementById('gfs-dest-input');
        const startText = startInput ? startInput.value.trim() : '';
        const destText = destInput ? destInput.value.trim() : '';

        if (!destText && !state.destCoords) {
            showToast('Please type a destination first.', '#f59e0b');
            return;
        }

        try {
            const livePos = getAircraftState();
            let startPoint = { lat: livePos.lat, lon: livePos.lon, name: 'Live Vehicle' };

            if (startText) {
                const geoStart = await geocodePlace(startText);
                if (geoStart) startPoint = geoStart;
            }

            let destPoint = state.destCoords;
            if (destText && (!destPoint || destText.toLowerCase() !== state.destLabel.toLowerCase())) {
                destPoint = await geocodePlace(destText);
                if (!destPoint) {
                    showToast(`Destination "${destText}" not found.`, '#ef4444');
                    return;
                }
                state.destLabel = destText;
            }

            state.startCoords = startPoint;
            state.destCoords = destPoint;

            await fetchOsrmDrivingRoute(startPoint, destPoint, forceAlternative);
        } catch (err) {
            showToast('Routing error: ' + err.message, '#ef4444');
        }
    }

    async function fetchOsrmDrivingRoute(startPt, destPt, pickFasterAlternative = false) {
        if (!safeFetch) return;
        const url = `https://router.project-osrm.org/route/v1/driving/${startPt.lon},${startPt.lat};${destPt.lon},${destPt.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
        const res = await safeFetch(url);
        const data = await res.json();

        if (!data || data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length === 0) {
            showToast('No road route found between these coordinates.', '#ef4444');
            return;
        }

        // Sort routes by shortest duration (fastest route)
        const sortedRoutes = [...data.routes].sort((a, b) => a.duration - b.duration);
        const chosenRoute = pickFasterAlternative && sortedRoutes.length > 1 ? sortedRoutes[1] : sortedRoutes[0];

        // Convert GeoJSON [lon, lat] to Leaflet [lat, lon]
        state.routeCoords = chosenRoute.geometry.coordinates.map((c) => [c[1], c[0]]);
        state.closestRouteIndex = 0;
        state.routeSteps = (chosenRoute.legs && chosenRoute.legs[0] && chosenRoute.legs[0].steps) || [];

        drawRoutePolylines();
        scanRouteForTollGates(state.routeCoords);

        const distKm = (chosenRoute.distance / 1000).toFixed(1);
        const mins = Math.max(1, Math.round(chosenRoute.duration / 60));
        const firstStep = state.routeSteps[0];
        const instrEl = document.getElementById('gfs-hud-instruction');
        const subEl = document.getElementById('gfs-hud-subtext');

        if (instrEl) {
            instrEl.textContent = firstStep
                ? `${firstStep.maneuver.type.toUpperCase()} onto ${firstStep.name || 'Road'}`
                : `Route to ${destPt.name}`;
        }
        if (subEl) {
            subEl.textContent = `${distKm} km • ~${mins} min ${pickFasterAlternative ? '(Faster Alt)' : '(Fastest)'}`;
        }

        const L = pageWin.L || window.L;
        if (state.map && L && state.routeCoords.length > 1) {
            if (state.destMarker) state.map.removeLayer(state.destMarker);
            state.destMarker = L.marker([destPt.lat, destPt.lon])
                .addTo(state.map)
                .bindPopup(`Destination: ${destPt.name}`);
            state.map.fitBounds(L.latLngBounds(state.routeCoords), { padding: [36, 36] });
        }

        showToast(`Route active: ${distKm} km (${mins} min) to ${destPt.name}`, '#10b981');
    }

    function drawRoutePolylines() {
        const L = pageWin.L || window.L;
        if (!state.map || !L || state.routeCoords.length < 2) return;

        if (state.routePassedLine) state.map.removeLayer(state.routePassedLine);
        if (state.routeRemainingLine) state.map.removeLayer(state.routeRemainingLine);

        const splitIdx = Math.min(state.routeCoords.length - 1, Math.max(0, state.closestRouteIndex));
        const passedSlice = state.routeCoords.slice(0, splitIdx + 1);
        const remainingSlice = state.routeCoords.slice(splitIdx);

        // Gray path for kilometers already passed
        state.routePassedLine = L.polyline(passedSlice, {
            color: '#94a3b8',
            weight: 6,
            opacity: 0.85
        }).addTo(state.map);

        // Blue path for exact remaining road turns toward destination
        state.routeRemainingLine = L.polyline(remainingSlice, {
            color: '#2563eb',
            weight: 7,
            opacity: 0.95
        }).addTo(state.map);
    }

    function clearCurrentRoute() {
        state.destCoords = null;
        state.routeCoords = [];
        state.routeSteps = [];
        state.closestRouteIndex = 0;
        if (state.map) {
            if (state.routePassedLine) state.map.removeLayer(state.routePassedLine);
            if (state.routeRemainingLine) state.map.removeLayer(state.routeRemainingLine);
            if (state.destMarker) state.map.removeLayer(state.destMarker);
        }
        const instrEl = document.getElementById('gfs-hud-instruction');
        const subEl = document.getElementById('gfs-hud-subtext');
        if (instrEl) instrEl.textContent = 'Navigation Cleared';
        if (subEl) subEl.textContent = 'Set a destination for exact road-by-road blue routing';
    }

    function updateRouteProgress(lat, lon) {
        if (!state.routeCoords || state.routeCoords.length < 2) return;

        let bestIdx = state.closestRouteIndex;
        let minDistKm = Infinity;

        // Search forward and slightly backward along the polyline
        const searchStart = Math.max(0, state.closestRouteIndex - 5);
        const searchEnd = Math.min(state.routeCoords.length - 1, state.closestRouteIndex + 80);

        for (let i = searchStart; i <= searchEnd; i++) {
            const d = haversineKm(lat, lon, state.routeCoords[i][0], state.routeCoords[i][1]);
            if (d < minDistKm) {
                minDistKm = d;
                bestIdx = i;
            }
        }

        // Auto-reroute if vehicle strays off planned road
        const now = Date.now();
        if (minDistKm > CONFIG.offRouteThresholdKm && state.destCoords && now - state.lastRerouteTs > 12000) {
            state.lastRerouteTs = now;
            showToast('Off route — recalculating faster road path...', '#38bdf8');
            fetchOsrmDrivingRoute({ lat, lon, name: 'Current' }, state.destCoords, false);
            return;
        }

        if (bestIdx !== state.closestRouteIndex) {
            state.closestRouteIndex = bestIdx;
            drawRoutePolylines();
        }

        // Update remaining distance & next turn in Green HUD
        let remainingKm = 0;
        for (let i = bestIdx; i < state.routeCoords.length - 1; i++) {
            remainingKm += haversineKm(
                state.routeCoords[i][0],
                state.routeCoords[i][1],
                state.routeCoords[i + 1][0],
                state.routeCoords[i + 1][1]
            );
        }

        const subEl = document.getElementById('gfs-hud-subtext');
        const instrEl = document.getElementById('gfs-hud-instruction');
        if (remainingKm < 0.08) {
            if (instrEl) instrEl.textContent = `🏁 Arrived at ${state.destCoords ? state.destCoords.name : 'Destination'}`;
            if (subEl) subEl.textContent = '0.0 km remaining • Route completed';
        } else if (subEl) {
            const etaMins = Math.max(1, Math.round((remainingKm / Math.max(35, state.currentSpeedKmh || 65)) * 60));
            subEl.textContent = `${remainingKm.toFixed(1)} km left • ~${etaMins} min`;
        }
    }

    // =========================================================================
    // 9. OVERPASS ROAD SPEED LIMITS, TOLL GATES & BORDER CROSSINGS
    // =========================================================================
    async function pollOsmRoadAndTolls(lat, lon) {
        if (!safeFetch) return;
        const query = `
            [out:json][timeout:8];
            (
                way(around:120,${lat},${lon})["highway"];
                node(around:180,${lat},${lon})["barrier"="toll_booth"];
                node(around:250,${lat},${lon})["barrier"="border_control"];
            );
            out body;
        `;
        try {
            const res = await safeFetch('https://overpass-api.de/api/interpreter', {
                method: 'POST',
                body: query
            });
            const data = await res.json();
            if (!data || !Array.isArray(data.elements)) return;

            let detectedLimit = null;
            let roadName = null;
            const now = Date.now();

            for (const el of data.elements) {
                if (el.type === 'way' && el.tags) {
                    if (el.tags.name && !roadName) roadName = el.tags.name;
                    if (el.tags.maxspeed && !detectedLimit) {
                        const parsed = parseInt(el.tags.maxspeed, 10);
                        if (!isNaN(parsed) && parsed > 0) {
                            detectedLimit = el.tags.maxspeed.toLowerCase().includes('mph')
                                ? Math.round(parsed * 1.60934)
                                : parsed;
                        }
                    }
                }

                // Toll booth deduction
                if (el.type === 'node' && el.tags && el.tags.barrier === 'toll_booth') {
                    if (now - state.lastTollTs > CONFIG.tollCooldownMs) {
                        state.lastTollTs = now;
                        const tollName = el.tags.name || 'Salik / Highway Toll Gate';
                        deductAccountFee(tollName, CONFIG.defaultTollFeeAed);
                    }
                }

                // Border control node deduction (800 AED base)
                if (el.type === 'node' && el.tags && el.tags.barrier === 'border_control') {
                    if (now - state.lastBorderTs > CONFIG.borderCooldownMs) {
                        state.lastBorderTs = now;
                        const borderName = el.tags.name || 'International / Emirate Border Crossing';
                        deductAccountFee(borderName, CONFIG.borderCrossingFeeAed);
                    }
                }
            }

            if (detectedLimit) state.speedLimitKmh = detectedLimit;
            if (roadName) state.currentRoadName = roadName;
        } catch (err) {
            // Retain last known road limit silently on rate limit
        }
    }

    async function scanRouteForTollGates(coords) {
        if (!safeFetch || !coords || coords.length < 2) return;
        const mid = coords[Math.floor(coords.length / 2)];
        try {
            const q = `[out:json][timeout:6];node(around:3000,${mid[0]},${mid[1]})["barrier"="toll_booth"];out body;`;
            const res = await safeFetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: q });
            const data = await res.json();
            state.knownTollsNearRoute = (data && data.elements) || [];
        } catch (err) {
            state.knownTollsNearRoute = [];
        }
    }

    async function pollReverseGeocodeRegion(lat, lon) {
        if (!safeFetch) return;
        try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=10`;
            const res = await safeFetch(url, { headers: { 'Accept-Language': 'en' } });
            const data = await res.json();
            if (!data || !data.address) return;

            const addr = data.address;
            const newCountry = (addr.country_code || 'ae').toUpperCase();
            const newRegion = addr.city || addr.state || addr.county || addr.country || 'Unknown';
            const displayStr = data.display_name || `${newRegion} ${newCountry}`;

            // Detect country border crossing -> deduct 800 AED base
            const now = Date.now();
            if (state.lastCountryCode && newCountry !== state.lastCountryCode && now - state.lastBorderTs > CONFIG.borderCooldownMs) {
                state.lastBorderTs = now;
                deductAccountFee(`Border Crossing (${state.lastCountryCode} → ${newCountry})`, CONFIG.borderCrossingFeeAed);
            }

            state.lastCountryCode = newCountry;
            state.lastRegionName = newRegion;
            state.countryCode = newCountry;
            state.regionName = newRegion;
            state.inExemptDubaiZone = checkExemptDubaiZones(lat, lon, displayStr);

            const badge = document.getElementById('gfs-region-badge');
            if (badge) {
                badge.textContent = state.inExemptDubaiZone
                    ? `${newCountry} • ${newRegion} (Exempt Zone)`
                    : `${newCountry} • ${newRegion} (Strict Radar)`;
            }

            updateWalletHUD();
            updateTopupPreview();
        } catch (err) {
            // Keep existing region on transient error
        }
    }

    // =========================================================================
    // 10. WALLET DEDUCTIONS, FINES & SPONSORED AD PLAYER
    // =========================================================================
    function deductAccountFee(label, amountAed) {
        const id = 'tx-' + Date.now() + '-' + Math.floor(Math.random() * 999);
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        if (state.walletBalanceAed >= amountAed) {
            state.walletBalanceAed -= amountAed;
            state.finesAndTolls.unshift({
                id,
                title: `${label} (Auto-Deducted)`,
                amountAed,
                timestamp: timeStr,
                paid: true
            });
            showToast(`Deducted ${formatLocalMoney(amountAed)} for ${label}`, '#f59e0b');
        } else {
            state.finesAndTolls.unshift({
                id,
                title: `${label} (Unpaid Balance Due)`,
                amountAed,
                timestamp: timeStr,
                paid: false
            });
            showToast(`Insufficient balance! ${formatLocalMoney(amountAed)} due for ${label}`, '#ef4444');
            triggerVehicleImpound(`Unpaid ${label}`, amountAed);
        }

        const latestEl = document.getElementById('gfs-latest-fine-detail');
        if (latestEl) {
            latestEl.textContent = `${label}: -${formatLocalMoney(amountAed)}`;
        }
        saveCurrentPlateAccount();
        updateWalletHUD();
    }

    function issueSpeedingFine(actualSpeedKmh, limitKmh) {
        const fineAed = calculateSpeedingFineAed(actualSpeedKmh, limitKmh);
        const id = 'fine-' + Date.now();
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const plateTag = `[${state.plateCountry} ${state.plateNumber}]`;
        const title = `Speeding ${Math.round(actualSpeedKmh)} km/h in ${limitKmh} zone (${state.regionName}) • ${plateTag}`;

        // Play radar flash animation whenever a fine is imposed
        triggerRadarCameraFlash();

        // Auto-deduct fine directly from the active plate account (no ad required for fines)
        const canAutoDeduct = state.isLoggedIn && state.walletBalanceAed >= fineAed;
        if (canAutoDeduct) {
            state.walletBalanceAed -= fineAed;
        }

        state.finesAndTolls.unshift({
            id,
            title: canAutoDeduct ? `${title} (Auto-Deducted)` : `${title} (Unpaid Balance Due)`,
            amountAed: fineAed,
            timestamp: timeStr,
            paid: canAutoDeduct
        });

        const latestEl = document.getElementById('gfs-latest-fine-detail');
        if (latestEl) {
            latestEl.textContent = canAutoDeduct
                ? `Auto-Deducted ${formatLocalMoney(fineAed)} on ${plateTag}`
                : `Fine ${formatLocalMoney(fineAed)} on ${plateTag}: Insufficient Funds`;
        }
        saveCurrentPlateAccount();
        updateWalletHUD();
        renderWalletModal();

        if (canAutoDeduct) {
            showToast(`📸 FLASH! ${plateTag} auto-deducted ${formatLocalMoney(fineAed)} for speeding!`, '#f59e0b');
        } else {
            showToast(`📸 FLASH! Speeding Fine ${formatLocalMoney(fineAed)} on ${plateTag} — insufficient balance!`, '#ef4444');
            triggerVehicleImpound(`Unpaid Speeding Fine on ${plateTag}`, fineAed);
        }
    }

    function updateWalletHUD() {
        const pill = document.getElementById('gfs-wallet-pill');
        if (pill) {
            pill.textContent = state.isLoggedIn
                ? `Wallet: ${formatLocalMoney(state.walletBalanceAed)}`
                : 'Signed Out • Tap to Log In';
        }
        const modalSub = document.getElementById('gfs-modal-balance-sub');
        if (modalSub) {
            modalSub.textContent = state.isLoggedIn
                ? `Plate [${state.plateCountry} ${state.plateNumber}] • Balance: ${formatLocalMoney(state.walletBalanceAed)}`
                : 'Account Signed Out — Identify Plate Number to Continue';
        }
    }

    function updateWalletHUD() {
        const pill = document.getElementById('gfs-wallet-pill');
        if (pill) {
            pill.textContent = `Wallet: ${formatLocalMoney(state.walletBalanceAed)}`;
        }
        const modalSub = document.getElementById('gfs-modal-balance-sub');
        if (modalSub) {
            modalSub.textContent = `Balance: ${formatLocalMoney(state.walletBalanceAed)} (Max ${formatLocalMoney(CONFIG.maxWalletAed)})`;
        }
    }

    function updateTopupPreview() {
        const prevEl = document.getElementById('gfs-topup-local-preview');
        if (prevEl) {
            prevEl.textContent = `= ${formatLocalMoney(state.selectedTopupAed)}`;
        }
    }

    function startSponsoredAd(durationSeconds, purposeLabel, onComplete) {
        if (state.adPlaying) return;
        state.adPlaying = true;

        const overlay = document.getElementById('gfs-ad-overlay');
        const descEl = document.getElementById('gfs-ad-desc');
        const countEl = document.getElementById('gfs-ad-countdown');

        let remaining = durationSeconds;
        if (overlay) overlay.classList.add('active');
        if (descEl) descEl.textContent = `Unlocking: ${purposeLabel} (${durationSeconds}s ad)`;
        if (countEl) countEl.textContent = `${remaining}s`;

        state.adTimerId = safeSetInterval(() => {
            remaining -= 1;
            if (countEl) countEl.textContent = `${Math.max(0, remaining)}s`;
            if (remaining <= 0) {
                safeClearInterval(state.adTimerId);
                state.adTimerId = null;
                state.adPlaying = false;
                if (overlay) overlay.classList.remove('active');
                if (typeof onComplete === 'function') onComplete();
            }
        }, 1000);
    }

    function renderWalletModal() {
        updateWalletHUD();
        updateTopupPreview();

        const loginBox = document.getElementById('gfs-plate-login-box');
        const activeBody = document.getElementById('gfs-account-active-body');
        const signoutBtn = document.getElementById('gfs-signout-plate-btn');

        if (!state.isLoggedIn) {
            if (loginBox) loginBox.style.display = 'block';
            if (activeBody) activeBody.style.display = 'none';
            if (signoutBtn) signoutBtn.style.display = 'none';

            const savedListEl = document.getElementById('gfs-saved-plates-list');
            if (savedListEl) {
                const accounts = Object.values(loadAllPlateAccounts());
                if (accounts.length === 0) {
                    savedListEl.innerHTML = `<div style="font-size:11px;color:#94a3b8;">No saved plates yet. Enter any plate number above to create or access your account.</div>`;
                } else {
                    savedListEl.innerHTML = `<div style="font-size:11px;font-weight:700;color:#94a3b8;margin-bottom:6px;">Saved Plate Profiles (Click to Identify & Log In):</div>`;
                    accounts.forEach((acc) => {
                        const row = safeCreateElement('div');
                        row.className = 'gfs-fine-row';
                        row.style.cursor = 'pointer';
                        const stLabel = acc.plateState ? ` • ${acc.plateState}` : '';
                        const cdLabel = acc.plateCode ? ` • ${acc.plateCode}` : '';
                        row.innerHTML = `
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                <span class="gfs-plate-preview-badge"><span class="gfs-plate-country-tag">${acc.plateCountry}</span><span>${acc.plateNumber}${stLabel}${cdLabel}</span></span>
                                <span style="font-size:11px;color:#6ee7b7;font-weight:700;">${formatLocalMoney(acc.walletBalanceAed || 0)}</span>
                            </div>
                            <button class="gfs-btn gfs-btn-primary" type="button">Log In</button>
                        `;
                        safeAddEventListener(row, 'click', () => {
                            loginWithPlateId(acc.plateCountry, acc.plateNumber, acc.plateState || '');
                        });
                        safeAppendChild(savedListEl, row);
                    });
                }
            }
            return;
        }

        if (loginBox) loginBox.style.display = 'none';
        if (activeBody) activeBody.style.display = 'block';
        if (signoutBtn) signoutBtn.style.display = 'inline-block';

        const listEl = document.getElementById('gfs-fines-list');
        if (!listEl) return;

        if (state.finesAndTolls.length === 0) {
            listEl.innerHTML = `<div style="font-size:12px;color:#94a3b8;padding:10px;text-align:center;">No fines or toll deductions recorded yet.</div>`;
            return;
        }

        listEl.innerHTML = '';
        state.finesAndTolls.forEach((item) => {
            const row = safeCreateElement('div');
            row.className = 'gfs-fine-row';

            row.innerHTML = `
                <div>
                    <div style="font-size:12px;font-weight:700;">${item.title}</div>
                    <div style="font-size:11px;color:#94a3b8;">${item.timestamp} • ${formatLocalMoney(item.amountAed)}</div>
                </div>
                <div>
                    ${
                        item.paid
                            ? `<span style="font-size:11px;font-weight:800;color:#34d399;">✓ AUTO-DEDUCTED</span>`
                            : `<button class="gfs-btn gfs-btn-primary gfs-pay-fine-btn" data-id="${item.id}" type="button">Deduct Now</button>`
                    }
                </div>
            `;
            safeAppendChild(listEl, row);
        });

        listEl.querySelectorAll('.gfs-pay-fine-btn').forEach((btn) => {
            safeAddEventListener(btn, 'click', () => {
                const fineId = btn.getAttribute('data-id');
                const target = state.finesAndTolls.find((f) => f.id === fineId);
                if (!target || target.paid) return;

                if (!state.isLoggedIn) {
                    showToast('Log into your plate account first to deduct fines.', '#f59e0b');
                    return;
                }

                if (state.walletBalanceAed < target.amountAed) {
                    showToast('Insufficient plate balance! Add funds first.', '#ef4444');
                    return;
                }

                // Direct deduction from plate balance without watching an ad
                state.walletBalanceAed -= target.amountAed;
                target.paid = true;

                const hasRemainingUnpaid = state.finesAndTolls.some((f) => !f.paid);
                if (state.isImpounded && !hasRemainingUnpaid) {
                    state.isImpounded = false;
                    const banner = document.getElementById('gfs-impound-banner');
                    if (banner) banner.classList.remove('active');
                    showToast(`✅ Vehicle released by ${state.impoundAuthority}!`, '#10b981');
                }

                saveCurrentPlateAccount();
                updateWalletHUD();
                renderWalletModal();
                showToast(`Deducted ${formatLocalMoney(target.amountAed)} from plate [${state.plateCountry} ${state.plateNumber}]!`, '#10b981');
            });
        });
    }

    // =========================================================================
    // 11. LIVE GEOFS TELEMETRY & NAVIGATION LOOP
    // =========================================================================
    function getAircraftState() {
        try {
            const g = pageWin.geofs;
            if (g && g.aircraft && g.aircraft.instance) {
                const inst = g.aircraft.instance;
                const lla = inst.llaLocation || g.aircraft.llaLocation || [25.2532, 55.3657, 0];
                const lat = typeof lla[0] === 'number' ? lla[0] : 25.2532;
                const lon = typeof lla[1] === 'number' ? lla[1] : 55.3657;
                const altMeters = typeof lla[2] === 'number' ? lla[2] : 0;

                const groundSpeedMps =
                    typeof inst.groundSpeed === 'number'
                        ? inst.groundSpeed
                        : g.animation && g.animation.values && typeof g.animation.values.groundSpeedKts === 'number'
                        ? g.animation.values.groundSpeedKts * 0.514444
                        : 0;

                const headingDeg =
                    typeof inst.htr === 'number'
                        ? inst.htr
                        : Array.isArray(inst.htr) && typeof inst.htr[0] === 'number'
                        ? inst.htr[0]
                        : 0;

                let engineRunning = true;
                if (inst.engine && typeof inst.engine.on === 'boolean') {
                    engineRunning = inst.engine.on;
                } else if (Array.isArray(inst.engines) && inst.engines.length > 0) {
                    engineRunning = inst.engines.some(
                        (eng) => eng && (eng.on === true || (typeof eng.rpm === 'number' && eng.rpm > 50))
                    );
                } else if (g.animation && g.animation.values && typeof g.animation.values.rpm === 'number') {
                    engineRunning = g.animation.values.rpm > 50;
                }

                return {
                    lat,
                    lon,
                    altMeters,
                    speedKmh: Math.max(0, groundSpeedMps * CONFIG.mpsToKmh),
                    heading: ((headingDeg % 360) + 360) % 360,
                    engineOn: engineRunning
                };
            }
        } catch (err) {
            // Fallback coordinates while GeoFS initializes
        }

        return {
            lat: 25.2532,
            lon: 55.3657,
            altMeters: 0,
            speedKmh: 0,
            heading: 0,
            engineOn: true
        };
    }

    function startNavigationLoop() {
        state.loopId = safeSetInterval(() => {
            try {
                const pos = getAircraftState();
                state.currentSpeedKmh = pos.speedKmh;
                state.currentHeading = pos.heading;
                state.engineOn = pos.engineOn;

                // Enforce authority impound immobilization if balance was insufficient
                if (state.isImpounded) {
                    enforceImpoundVehicleLock();
                }

                const now = Date.now();
                if (now - state.lastOsmCheckTs > CONFIG.osmPollIntervalMs) {
                    state.lastOsmCheckTs = now;
                    pollOsmRoadAndTolls(pos.lat, pos.lon);
                }
                if (now - state.lastGeoCheckTs > CONFIG.geoPollIntervalMs) {
                    state.lastGeoCheckTs = now;
                    pollReverseGeocodeRegion(pos.lat, pos.lon);
                }

                // Check speeding rules:
                // Exempt in Dubai, Dubai emirate borders, Hatta, DXB Airport, and Dubai office firms in Socotra.
                // Everywhere else: exceeding speed limit triggers DHS 50 (lowest) up to DHS 700 (>= 200 km/h).
                const isExempt = state.inExemptDubaiZone || checkExemptDubaiZones(pos.lat, pos.lon, state.regionName);
                state.isOverSpeed = !isExempt && pos.speedKmh > state.speedLimitKmh + 1;

                if (state.isOverSpeed && now - state.lastFineTs > CONFIG.fineCooldownMs) {
                    state.lastFineTs = now;
                    issueSpeedingFine(pos.speedKmh, state.speedLimitKmh);
                }

                // Update Map Car Marker & Route Progress (Passed Gray / Remaining Blue)
                if (state.map && state.carMarker) {
                    state.carMarker.setLatLng([pos.lat, pos.lon]);
                    const arrowEl = document.getElementById('gfs-car-arrow');
                    if (arrowEl) {
                        arrowEl.style.transform = `rotate(${pos.heading.toFixed(0)}deg)`;
                    }
                    if (!state.destCoords) {
                        state.map.panTo([pos.lat, pos.lon], { animate: true, duration: 0.4 });
                    }
                }
                updateRouteProgress(pos.lat, pos.lon);

                // Update Volvo XC60 Circular Speedometer (Turns off when engine is off)
                const clusterEl = document.getElementById('gfs-xc60-cluster');
                const needleEl = document.getElementById('gfs-xc60-needle');
                const speedoEl = document.getElementById('gfs-speedo-value');
                const engineLabelEl = document.getElementById('gfs-engine-status-label');

                if (clusterEl) {
                    clusterEl.classList.toggle('engine-off', !state.engineOn);
                }
                if (engineLabelEl) {
                    engineLabelEl.textContent = state.engineOn ? '⚡ IGNITION ON' : '🔌 ENGINE OFF';
                    engineLabelEl.style.color = state.engineOn ? '#34d399' : '#94a3b8';
                }
                if (speedoEl) {
                    speedoEl.textContent = state.engineOn ? Math.round(pos.speedKmh).toString() : '';
                    speedoEl.classList.toggle('over-limit', state.engineOn && state.isOverSpeed);
                }
                if (needleEl) {
                    const clampedSpeed = state.engineOn ? Math.min(260, Math.max(0, pos.speedKmh)) : 0;
                    const needleAngle = -130 + (clampedSpeed / 260) * 260;
                    needleEl.style.transform = `rotate(${needleAngle.toFixed(1)}deg)`;
                }

                // Update Green HUD Speed Limit Sign
                const limitValEl = document.getElementById('gfs-hud-limit-val');
                if (limitValEl) {
                    limitValEl.textContent = String(state.speedLimitKmh);
                }
            } catch (err) {
                // Keep telemetry loop resilient
            }
        }, CONFIG.navTickMs);
    }

    // =========================================================================
    // 12. BOOTSTRAP
    // =========================================================================
    function init() {
        buildStyles();
        buildUI();
        // Restore last active plate profile if present in localStorage
        const savedAccounts = Object.values(loadAllPlateAccounts());
        if (savedAccounts.length > 0) {
            savedAccounts.sort((a, b) => (b.lastLoginTs || 0) - (a.lastLoginTs || 0));
            loginWithPlateId(savedAccounts[0].plateCountry, savedAccounts[0].plateNumber, savedAccounts[0].plateState || '');
        } else {
            saveCurrentPlateAccount();
            updatePlateBadges();
            updateWalletHUD();
        }
        initLeafletMap();
        startNavigationLoop();
    }

    if (document.readyState === 'loading') {
        safeAddEventListener(document, 'DOMContentLoaded', init);
    } else {
        init();
    }
})();
