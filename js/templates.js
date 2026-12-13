/*
 * Fundy Footsteps & Flavours: a fully custom skin for the Simplified Travel widget (kiosk mode).
 *
 * Every visible piece of the widget is replaced here, so the mockup's markup and CSS (css/mockup.css) apply
 * directly. The widget still does the work: sign-in, creating the plan, streaming it in, regenerate, stop, share
 * and restart. We keep the hooks the guide says a replacement template must keep (`data-st="survey"`,
 * `name="arrive"`, `data-st-cancel`, `data-st-regenerate`, `data-st-action`, `data-st="restart"`, `data-st-key`).
 *
 * Must run after vendor/plan-widget.js and before the widget is mounted.
 */
(function () {
    var html = SimplifiedTravel.html;
    var raw = SimplifiedTravel.raw;
    var safeUrl = SimplifiedTravel.safeUrl;

    /* ---------- Driftscape experiences ---------- */

    // An activity that is one of the planner's experiences carries an `experience_id`. site.js looks those up
    // (GET /experiences) and keeps them here by id: { title, externalUrl, synchronizationSource }. A stop whose
    // experience came from Driftscape gets the banner, linked to the experience's external URL when it has one.
    // The platform puts the stop's experience on the stop itself: { id, title, external_url, synchronization_source, image_url }
    function driftscapeExperience(activity) {
        var exp = activity.experience;
        return exp && exp.synchronization_source === 'driftscape' ? exp : null;
    }

    /* ---------- The day's map ---------- */

    // With a Google Maps key in config.js the day gets an interactive map (js/site.js fills the placeholder, as the app does);
    // without one it falls back to the widget's static map image. The widget draws no map while a plan is still streaming in.
    function dayMap(day, ctx) {
        if (!ctx.media.mapUrl || (ctx.planner && ctx.planner.features.showMaps === false)) return '';
        var config = window.DRIFTSCAPE_CONFIG || {};
        if (!config.googleMapsKey) return ctx.part('map', day);
        var points = day.activities.reduce(function (list, a) {
            var at = a.location && a.location.location;
            if (at && typeof at.latitude === 'number' && typeof at.longitude === 'number') {
                list.push({ lat: at.latitude, lng: at.longitude, label: String(a.id), title: a.activity || a.title || '' });
            }
            return list;
        }, []);
        if (!points.length) return '';
        return html`<div class="ds-map" role="region" aria-label="${ctx.t('map of day')} ${day.number}" data-ds-map="${day.date}" data-points="${JSON.stringify(points)}"></div>`;
    }

    /* ---------- Shared pieces ---------- */

    // The "Explore the region" card beside the form (and beside the progress while a plan is made)
    var regionCard = html`
        <aside class="side">
            <a class="maplink" href="https://www.fundyfootstepsflavours.ca/explore-fundy" aria-label="Explore Fundy's regional map">
                <img alt="Regional map of the Fundy Coast and Foothills" src="assets/map-fundy-region.jpg">
            </a>
            <div class="side-body">
                <span class="over">Fundy Coast &amp; Foothills</span>
                <h3>Explore the region</h3>
                <p>Browse the destination’s map for local food, artists’ studios and places along the coast.</p>
                <a class="textlink" href="https://www.fundyfootstepsflavours.ca/explore-fundy">Open the Fundy map</a>
            </div>
        </aside>
    `;

    function shell(left) {
        return html`<div class="wrap body-grid">${left}${regionCard}</div>`;
    }

    // The questions beyond the dates. The budget levels are the platform's 1 (frugal) to 5 (luxury); their words come
    // from the widget's 'budget N' texts. The transport modes are spelled the way the platform spells them.
    var BUDGETS = ['1', '2', '3', '4', '5'];
    var TRANSPORT = ['Walking', 'Public Transit', 'Car', 'Taxi', 'Uber', 'Train', 'Bicycle'];

    function today() {
        var d = new Date();
        var p = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    function regenerateMarkup(a, ctx, view, name) {
        var regen = ctx.regeneration;
        if (!regen.regenerable) return { button: '', form: '' };
        var where = html`data-st-target-date="${a.date}" data-st-target-id="${a.id}"`;
        var open = regen.asking && regen.asking.date === a.date && String(regen.asking.id || '') === String(a.id);
        if (open) {
            return {
                button: '',
                form: html`
                    <form class="regen" data-st-regenerate="ask" ${where} novalidate>
                        <label class="field" for="regen-${a.date}-${a.id}">${ctx.t('regenerate title')}</label>
                        <textarea id="regen-${a.date}-${a.id}" name="feedback" rows="2" placeholder="${ctx.t('regenerate placeholder')}"></textarea>
                        <div class="actionrow">
                            <button class="primary" type="submit">${ctx.t('regenerate go')}</button>
                            <button class="secondary" type="button" data-st-regenerate="close">${ctx.t('regenerate cancel')}</button>
                        </div>
                    </form>`,
            };
        }
        return {
            button: html`<button class="swap" type="button" data-st-regenerate="open" ${where} aria-label="${ctx.t('regenerate')}: ${name}">${ctx.t('regenerate')}</button>`,
            form: '',
        };
    }

    function dateRange(ctx, arrive, depart) {
        return depart && depart !== arrive ? ctx.formatDate(arrive) + ' to ' + ctx.formatDate(depart) : ctx.formatDate(arrive);
    }

    function timeRange(a) {
        return a.start_time ? (a.end_time ? a.start_time + ' – ' + a.end_time : a.start_time) : '';
    }

    /* ---------- The templates ---------- */

    SimplifiedTravel.configure({
        // This site says "plan", never "itinerary", and the generator's text (thoughts, details, lists) says otherwise:
        // the SDK passes all of it through here before any template sees it.
        transformText: function (text) {
            return text.replace(/itineraries/gi, 'plans').replace(/itinerary/gi, 'plan');
        },
        messages: {
            'start again': 'Restart',
            'try again': 'Try again',
            regenerate: 'Replace stop',
            'regenerate title': 'Replace this stop',
            'create plan': 'Build my plan',
            creating: 'Starting…',
            'plan not found': 'This plan could not be loaded.',
            'generation failed': 'Something went wrong building your plan. Please try again.',
        },
        templates: {
            // Before a plan exists: only the form (dates), beside the regional map. The destination is locked by
            // the planner, so there is no field for it and the widget sends the planner's answer.
            survey: function (view, ctx) {
                var invalid = view.errors.dates ? 'true' : 'false';
                return shell(html`
                    <form id="builder" class="builder" data-st="survey" novalidate>
                        <span class="over">Plan builder</span>
                        <h2>Plan your Fundy visit</h2>
                        <p class="intro">Tell us when you’re coming, who’s travelling and how you like to get around. We’ll shape a plan around the Bay of Fundy.</p>
                        <div class="row">
                            <div>
                                <label class="field" for="arrive">Arrive</label>
                                <input class="date" id="arrive" name="arrive" type="date" min="${today()}" value="${view.values.arrive}" aria-invalid="${invalid}" aria-describedby="dates-error">
                            </div>
                            <div>
                                <label class="field" for="depart">Depart</label>
                                <input class="date" id="depart" name="depart" type="date" min="${today()}" value="${view.values.depart}" aria-invalid="${invalid}" aria-describedby="dates-error">
                            </div>
                        </div>
                        <p id="dates-error" class="form-error" role="alert">${view.errors.dates ? ctx.t(view.errors.dates) : ''}</p>
                        <fieldset>
                            <legend>Number of travelers</legend>
                            <div class="row counts">
                                ${[['adults', 'Adults', 1], ['children', 'Children', 0], ['infants', 'Infants', 0], ['pets', 'Pets', 0]].map(function (c) {
                                    return html`<div>
                                        <label for="${c[0]}">${c[1]}</label>
                                        <input id="${c[0]}" name="${c[0]}" type="number" min="${c[2]}" max="20" inputmode="numeric" value="${view.values[c[0]]}" aria-invalid="${c[0] === 'adults' && view.errors.adults ? 'true' : 'false'}" aria-describedby="people-error">
                                    </div>`;
                                })}
                            </div>
                        </fieldset>
                        <div class="row">
                            <div>
                                <label class="field" for="budget">Budget</label>
                                <div class="sel">
                                    <select id="budget" name="budget" aria-invalid="${view.errors.budget ? 'true' : 'false'}" aria-describedby="people-error">
                                        ${BUDGETS.map(function (level) {
                                            return html`<option value="${level}" ${String(view.values.budget) === level ? 'selected' : ''}>${ctx.t('budget ' + level)}</option>`;
                                        })}
                                    </select>
                                </div>
                            </div>
                        </div>
                        <p id="people-error" class="form-error" role="alert">${view.errors.adults ? ctx.t(view.errors.adults) : view.errors.budget ? ctx.t(view.errors.budget) : ''}</p>
                        <fieldset>
                            <legend>Preferred ways to get around</legend>
                            <div class="choices">
                                ${TRANSPORT.map(function (mode) {
                                    var chosen = (view.values.transport || []).indexOf(mode) !== -1;
                                    return html`<label class="choice"><input type="checkbox" name="transport" value="${mode}" ${chosen ? 'checked' : ''}><span>${mode}</span></label>`;
                                })}
                            </div>
                        </fieldset>
                        <div class="actionrow">
                            <button class="primary" type="submit" ${view.submitting ? 'disabled' : ''}>${ctx.t(view.submitting ? 'creating' : 'create plan')}</button>
                            <span class="byline">Sample planner by Simplified.Travel</span>
                        </div>
                    </form>
                `);
            },

            // While the plan is being made: the same place on the page, now with the progress and the thoughts.
            progress: function (view, ctx) {
                var known = typeof view.percent === 'number' && isFinite(view.percent);
                var percent = known ? Math.max(0, Math.min(100, Math.round(view.percent))) : 0;
                var thoughts = view.thoughts && view.thoughts.length ? view.thoughts : view.thought ? [view.thought] : [];
                return shell(html`
                    <div class="making" data-st="progress" role="status">
                        <span class="over">Plan builder</span>
                        <h2>${ctx.t(view.label || 'generating')}</h2>
                        ${view.values && view.values.arrive
                            ? html`<p class="byline">Building your plan for ${dateRange(ctx, view.values.arrive, view.values.depart)}</p>`
                            : ''}
                        ${known
                            ? html`<div class="meter">
                                  ${view.indeterminate
                                      // The platform has only said it started (10), then says nothing for about 30 s: a moving bar, no number
                                      ? html`<progress max="100" aria-label="Plan progress"></progress>`
                                      : html`<progress max="100" value="${percent}" aria-label="Plan progress">${percent}%</progress>
                                  <span class="pct">${percent}%</span>`}
                              </div>`
                            : ''}
                        ${thoughts.length
                            ? html`<ul class="thoughts">
                                  ${thoughts.map(function (text, age) {
                                      return html`<li data-st-age="${age}">${text}</li>`;
                                  })}
                              </ul>`
                            : ''}
                        ${view.note ? html`<p class="byline">${view.note}</p>` : ''}
                        ${view.cancelable
                            ? html`<div class="actionrow stoprow"><button class="stoplink" type="button" data-st-cancel>${ctx.t('cancel')}</button></div>`
                            : ''}
                    </div>
                `);
            },

            // Share and Restart (no Print: this site does not offer it), inside the plan's own section (the plan template places it), with the widget's "link copied" note (a screen-reader-only note for 'copied': site.js shows it on the Share button instead).
            actions: function (view, ctx) {
                return html`
                    <div class="toolbar" data-st="actions">
                        ${view.share ? html`<button type="button" data-st-action="share" data-copied="${ctx.t('link copied')}">${ctx.t('share')}</button>` : ''}
                        <button type="button" class="restart-top" data-st="restart"${ctx.regeneration.pending ? ' disabled' : ''}>${ctx.t('start again')}</button>
                        <span id="notice" role="status" class="${view.note === 'copied' ? 'visually' : ''}">${view.note === 'copied' ? ctx.t('link copied') : view.note === 'manual' ? ctx.t('copy link') : ''}</span>
                        ${view.note === 'manual' && view.link
                            ? html`<input class="date" readonly value="${view.link}" aria-label="${ctx.t('link label')}" onfocus="this.select()">`
                            : ''}
                    </div>
                `;
            },

            plan: function (view, ctx) {
                if (view.days.length === 0 && view.lists.length === 0) return '';
                var stops = view.days.reduce(function (n, d) { return n + d.activities.length; }, 0);
                var dates = view.request && view.request.attributes && view.request.attributes.travel_dates;
                var summary = [
                    view.days.length + (view.days.length === 1 ? ' day' : ' days'),
                    stops + (stops === 1 ? ' stop' : ' stops'),
                    dates && dates.arrive ? dateRange(ctx, dates.arrive, dates.depart) : '',
                    'Self-drive',
                ].filter(Boolean).join(' · ');

                return html`
                    <section class="result" data-st="plan">
                        <div class="wrap">
                            ${view.actions || (view.status && view.status !== 'processing') ? ctx.render('actions', view.actions || { share: false }) : ''}
                            <div class="dayhead">
                                <div>
                                    <span class="over">Your sample plan</span>
                                    <h2>Your Fundy plan</h2>
                                    <p>${summary}</p>
                                </div>
                            </div>
                            <div class="days">
                                ${view.days.map(function (day) { return ctx.render('day', day); })}
                                ${view.lists.map(function (list) { return ctx.render('list', list); })}
                            </div>
                            <p class="hint">Planning ideas for a seasonal visit. Check opening dates directly with each host. For coastal stops, check the park’s tide and access information for your travel date.</p>
                            <p class="hint">${ctx.t('ai disclaimer')}</p>
                        </div>
                    </section>
                `;
            },

            day: function (day, ctx) {
                var stops = day.activities.map(function (activity) {
                    return ctx.render('activity', Object.assign({}, activity, { dayNumber: day.number }));
                });
                // A stop being made again: its progress and thoughts stand where it was (the widget draws them; the focus goes to this block)
                var pending = ctx.regeneration.pending;
                if (pending && pending.date === day.date) {
                    stops.splice(pending.index, 0, html`<div class="stop pending" data-st="pending" data-st-key="pending-${day.date}" tabindex="-1"><span class="cap">Stop ${pending.id}</span><div>${raw(pending.progress)}</div></div>`);
                }
                return html`
                    <article class="day" data-st="day" data-st-key="day-${day.date}" data-st-date="${day.date}">
                        <span class="over">${ctx.t('day')} ${day.number}</span>
                        <h3>${ctx.formatDate(day.date)}</h3>
                        ${dayMap(day, ctx)}
                        ${stops}
                    </article>
                `;
            },

            activity: function (a, ctx) {
                var name = a.activity || a.title || '';
                var place = a.location && a.location.displayName && a.location.displayName.text;
                var time = timeRange(a);
                var meta = [place && place !== name ? place : '', time].filter(Boolean).join(' · ');
                var loc = a.location || {};
                var links = ctx.planner && ctx.planner.features.showGoogleLinks === false ? [] : [
                    safeUrl(loc.googleMapsUri) ? html`<a class="textlink" href="${safeUrl(loc.googleMapsUri)}" target="_blank" rel="noopener">${ctx.t('open in maps')}</a>` : '',
                    safeUrl(loc.websiteUri) ? html`<a class="textlink" href="${safeUrl(loc.websiteUri)}" target="_blank" rel="noopener">${ctx.t('website')}</a>` : '',
                ].filter(Boolean);

                var banner = '';
                var experience = driftscapeExperience(a);
                if (experience) {
                    var href = safeUrl(experience.external_url);
                    var img = html`<img src="assets/driftscape-banner.png" alt="${href ? 'Explore ' + name + ' with Driftscape (opens a new tab)' : 'Driftscape'}">`;
                    banner = href
                        ? html`<a class="dslink" href="${href}" target="_blank" rel="noopener">${img}</a>`
                        : html`<div class="dslink">${img}</div>`;
                }

                var regen = regenerateMarkup(a, ctx, a, name);
                return html`
                    <div class="stop" data-st="activity" data-st-key="activity-${a.date}-${a.id}" data-st-activity-id="${a.id}">
                        <span class="cap">Stop ${a.id}</span>
                        <div>
                            <div class="stop-body">
                                <div class="stop-text">
                                    <h4>${name}</h4>
                                    ${meta ? html`<span class="byline">${meta}</span>` : ''}
                                    <p>${a.details || ''}</p>
                                    ${typeof loc.rating === 'number'
                                        ? html`<p class="byline">★ ${loc.rating}${loc.userRatingCount ? ' (' + Number(loc.userRatingCount).toLocaleString(ctx.locale) + ' ' + ctx.t('reviews') + ')' : ''}</p>`
                                        : ''}
                                    ${links.length ? html`<p class="links">${links}</p>` : ''}
                                </div>
                                ${ctx.part('photo', a)}
                            </div>
                            ${banner}
                            ${regen.form}
                        </div>
                        ${regen.button}
                    </div>
                `;
            },

            // Packing list, checklist, points of interest and notes: plain cards in the mockup's style
            list: function (list, ctx) {
                return html`
                    <article class="day" data-st="list" data-st-key="list-${list.key}" data-st-list="${list.key}">
                        <h3>${ctx.t(list.key)}</h3>
                        <ul class="notes">${list.items.map(function (item) { return html`<li>${item}</li>`; })}</ul>
                    </article>
                `;
            },

            // After a failed run: try again. After a finished plan the toolbar above the plan has Restart. Also drawn after a run
            // that was stopped before anything came in: there is no plan, so no toolbar, and the visitor would have no way to start
            // again. css/skin.css hides this one whenever the toolbar is there.
            restart: function (view, ctx) {
                return html`
                    <div class="result result-foot">
                        <div class="wrap">
                            <button class="secondary" type="button" data-st="restart">${ctx.t(view.failed ? 'try again' : 'start again')}</button>
                        </div>
                    </div>
                `;
            },
        },
    });
})();
