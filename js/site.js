/*
 * Fundy Footsteps & Flavours: plan builder.
 *
 * The widget runs in kiosk mode against the platform in config.js (planner "bayoffundy"; its destination is locked in the
 * planner, so the visitor only chooses dates). It owns everything under <main id="plan">: the date form, the
 * progress, the finished plan, regenerate and share. js/templates.js is its markup. This file only mounts the
 * widget and runs the page's own menu and search.
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var site = 'https://www.fundyfootstepsflavours.ca';

    function el(tag, txt) {
        var node = document.createElement(tag);
        if (txt) node.textContent = txt;
        return node;
    }

    /* ---------- Page chrome: menu and search (from the mockup) ---------- */

    function wireChrome() {
        var navPages = [['Home', ''], ['Crafted Experiences', '/experience-fundy'], ['Featured Stories', '/featured-stories'], ['Explore Fundy', '/explore-fundy'], ['Fundy Inspired Tour · Artists and artisans', '/fundy-inspired-tour'], ['Fundy Flavours Trail', '/fundy-flavours-trail'], ['Plans', '#builder'], ['Pledge', '/pledge'], ['Friends of Fundy', '/friends-of-fundy'], ['The Work', '/the-work'], ['Programs & Initiatives', '/programs-initiatives'], ['Shop', 'https://shop.fundyfootstepsflavours.ca/']];

        function showMatches() {
            var q = $('query').value.trim().toLowerCase();
            var links = navPages.filter(function (p) { return p[0].toLowerCase().includes(q); }).map(function (p) {
                var li = el('li'), a = el('a', p[0]);
                a.href = p[1].startsWith('#') || p[1].startsWith('https:') ? p[1] : site + p[1];
                a.onclick = function () { $('searchBox').close(); };
                li.append(a);
                return li;
            });
            if (!links.length) links.push(el('li', 'No matching pages. Try “Fundy” or “flavours”.'));
            $('matches').replaceChildren.apply($('matches'), links);
        }

        document.querySelectorAll('.search').forEach(function (b) {
            b.onclick = function () { $('query').value = ''; showMatches(); $('searchBox').showModal(); $('query').focus(); };
        });
        $('query').oninput = showMatches;
        $('closeSearch').onclick = function () { $('searchBox').close(); };

        function menu(open) {
            $('mobilelinks').classList.toggle('show', open);
            $('menubtn').setAttribute('aria-expanded', String(open));
        }
        $('menubtn').onclick = function () { menu(!$('mobilelinks').classList.contains('show')); };
        $('mobilelinks').onclick = function () { menu(false); };
        document.addEventListener('click', function (e) {
            document.querySelectorAll('nav details[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            document.querySelectorAll('nav details[open]').forEach(function (d) { d.open = false; d.querySelector('summary').focus(); });
            if ($('mobilelinks').classList.contains('show')) { menu(false); $('menubtn').focus(); }
        });
    }

    /* ---------- Interactive day maps (Google Maps JavaScript API) ---------- */

    // templates.js leaves <div data-ds-map data-points> for each day. The widget redraws its DOM as a plan streams in, which would
    // empty a map placed inside it, so each map lives in an element we keep (by day) and put back into whichever placeholder is current.
    var googleReady;
    var dayMaps = {};

    function loadGoogle(config) {
        if (!googleReady) {
            googleReady = new Promise(function (resolve, reject) {
                window.__dsMapsReady = resolve;
                var script = document.createElement('script');
                script.async = true;
                script.onerror = reject;
                script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(config.googleMapsKey) +
                    '&v=weekly&loading=async&language=en&region=CA&callback=__dsMapsReady';
                document.head.appendChild(script);
            });
        }
        return googleReady;
    }

    async function drawMap(element, points, config) {
        await loadGoogle(config);
        var maps = await google.maps.importLibrary('maps');
        var marker = await google.maps.importLibrary('marker');
        var map = new maps.Map(element, {
            center: { lat: points[0].lat, lng: points[0].lng },
            zoom: 12,
            mapId: config.googleMapId || 'DEMO_MAP_ID', // advanced markers need a map id; Google's demo id works for development
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
        });
        var bounds = new google.maps.LatLngBounds();
        points.forEach(function (point) {
            bounds.extend({ lat: point.lat, lng: point.lng });
            new marker.AdvancedMarkerElement({
                map: map,
                position: { lat: point.lat, lng: point.lng },
                title: point.title,
                content: new marker.PinElement({ glyphText: point.label, glyphColor: 'white', background: '#476b4c', borderColor: '#284e39' }).element,
            });
        });
        map.fitBounds(bounds, 48);
        google.maps.event.addListenerOnce(map, 'idle', function () { if (map.getZoom() > 16) map.setZoom(16); });
    }

    function hydrateMaps(config) {
        document.querySelectorAll('#plan [data-ds-map]').forEach(function (placeholder) {
            var day = placeholder.getAttribute('data-ds-map');
            var signature = placeholder.getAttribute('data-points');
            var saved = dayMaps[day];
            if (saved && saved.signature === signature) {
                if (saved.element.parentNode !== placeholder) placeholder.appendChild(saved.element);
                return;
            }
            var points;
            try { points = JSON.parse(signature); } catch (e) { return; }
            if (saved && saved.element.parentNode) saved.element.parentNode.removeChild(saved.element);
            var element = document.createElement('div');
            element.className = 'ds-map-canvas';
            placeholder.appendChild(element);
            dayMaps[day] = { element: element, signature: signature };
            drawMap(element, points, config).catch(function (error) {
                console.warn('Day map could not be drawn:', error);
                element.textContent = 'The map could not be loaded.';
            });
        });
    }

    function watchMaps(config) {
        if (!config.googleMapsKey) return;
        var queued = false;
        new MutationObserver(function () {
            if (queued) return;
            queued = true;
            requestAnimationFrame(function () { queued = false; hydrateMaps(config); });
        }).observe($('plan'), { childList: true, subtree: true });
        // A shared plan can be drawn before the observer starts, so look once now too
        hydrateMaps(config);
    }

    /* ---------- Start up ---------- */

    async function start() {
        wireChrome();

        var config = window.DRIFTSCAPE_CONFIG;
        if (!config) {
            $('plan').innerHTML = '<p class="wrap form-error">Missing config.js: copy config.example.js and fill it in.</p>';
            return;
        }

        var widget = await SimplifiedTravel.mount($('plan'), {
            mode: 'kiosk',
            flow: 'survey',
            apiUrl: config.apiUrl,
            planner: config.planner,
            supabaseUrl: config.supabaseUrl,
            supabaseKey: config.supabaseKey,
            realtimeUrl: config.realtimeUrl,
            locale: 'en',
        });

        watchMaps(config);

        // After a plan finishes or the visitor starts again, keep the page where they are looking
        widget.on('plan.created', function () { $('plan').scrollIntoView({ behavior: 'smooth' }); });

        // Share copied the link: the Share button itself says so for two seconds, then goes back (a screen reader hears the
        // hidden #notice). The widget redraws the toolbar after the event, so look the button up afterwards; a redraw
        // in the meantime puts the plain label back, which is fine.
        var shareTimer;
        widget.on('plan.shared', function (shared) {
            if (shared && shared.method !== 'copy') return;
            setTimeout(function () {
                var button = $('plan').querySelector('[data-st-action="share"]');
                if (!button) return;
                if (!button.classList.contains('confirmed')) button.setAttribute('data-label', button.textContent);
                button.textContent = button.getAttribute('data-copied') || button.textContent;
                button.classList.add('confirmed');
                clearTimeout(shareTimer);
                shareTimer = setTimeout(function () {
                    var again = $('plan').querySelector('[data-st-action="share"].confirmed');
                    if (!again) return;
                    again.textContent = again.getAttribute('data-label') || again.textContent;
                    again.classList.remove('confirmed');
                }, 2000);
            }, 0);
        });
    }

    start();
})();
