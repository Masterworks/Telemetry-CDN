/* -------------------------------------------------------------------------- */
/*                                   Errors                                   */
/* -------------------------------------------------------------------------- */



class MasterworksTelemetryError extends Error {
	constructor(message, data, originalStack = undefined) {
		super(message);
		this.data = data;
		console.log(data);

		if (typeof originalStack !== "undefined") {
			this.stack = originalStack;
		}

		const lineNumber = this.stack.split("\n")[1].split("/")[this.stack.split("\n")[1].split("/").length - 1].split(":")[1];

		if (typeof lineNumber !== "undefined") {
			this.line_number = parseInt(lineNumber);

			if (isNaN(this.line_number)) {
				this.line_number = undefined;
			}
		}
	}

	reportError() {
		return new Promise((resolve, reject) => {
			try {
				if (typeof mw_telemetry_settings === "undefined") {
					throw new Error("mw_telemetry_settings is undefined");
				}

				if (typeof mw_telemetry_settings.client_name === "undefined") {
					throw new Error("client_name is undefined");
				}

				if (typeof mw_telemetry_settings.client_abbreviation === "undefined") {
					throw new Error("client_abbreviation is undefined");
				}

				if (mw_telemetry_settings.disable_error_reporting) {
					return;
				}

				if (typeof this.message !== "string") {
					throw new Error("invalid error message. Must be string.");
				}

				const body = {
					client_name: mw_telemetry_settings.client_name,
					client_abbreviation: mw_telemetry_settings.client_abbreviation,
					message: this.message,
					line_number: this.line_number,
					location: window.location.href,
				};

				const piwikCookieId = getPiwikCookieId();
				if (piwikCookieId) {
					body.piwik_id = piwikCookieId;
				}

				if (this.data) {
					body.data = this.data;
				}

				if (this.stack) {
					body.stack = this.stack;
				}

				fetch("https://telmon.masterworks.digital/log/error", {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify(body),
				})
					.then((response) => {
						if (response.ok) {
							resolve();
						} else {
							reject(new Error("Failed to report error"));
						}
					})
					.catch((error) => {
						reject(error);
					});
			} catch (err) {
				console.error(err);
				reject(err);
			}
		});
	}
}

/* -------------------------------------------------------------------------- */
/*                                  Triggers                                  */
/* -------------------------------------------------------------------------- */

// To add a new trigger condition, add a new function to mw_trigger_types and add a callback for that trigger type to use (ex: element_exists function)
const mw_trigger_types = {
	element_exists: (trigger, callback) => {
		validateTriggerFields(trigger, ["selector"]);
		mw_trigger_element_exists(trigger.selector, callback);
	},
	element_contains_text: (trigger, callback) => {
		validateTriggerFields(trigger, ["selector", "text"]);
		mw_trigger_element_contains_text(trigger.selector, trigger.text, callback);
	},
	dataLayer_event: (trigger, callback) => {
		validateTriggerFields(trigger, ["event_name"]);
		mw_trigger_detect_dataLayer_event(trigger.event_name, callback);
	},
	dataLayer_event_interval: (trigger, callback) => {
		validateTriggerFields(trigger, ["event_name"]);
		mw_trigger_detect_dataLayer_event_interval(trigger.event_name, callback);
	},
	// Like dataLayer_event_interval, but matches dataLayer entries pushed as gtag.js
	// `arguments` objects (numeric-keyed: {"0":"event","1":"<event_name>","2":{...}}),
	// e.g. sites with `function gtag(){dataLayer.push(arguments);}` calling
	// gtag('event', 'purchase', {...}) directly, rather than a plain {event: "..."} literal.
	dataLayer_args_interval: (trigger, callback) => {
		validateTriggerFields(trigger, ["event_name"]);
		mw_trigger_detect_dataLayer_args_interval(trigger.event_name, callback);
	},
	parameter_equals: (trigger, callback) => {
		validateTriggerFields(trigger, ["parameter_key", "parameter_value"]);
		mw_trigger_parameter_equals(trigger.parameter_key, trigger.parameter_value, callback);
	},
	url_contains_all: (trigger, callback) => {
		validateTriggerFields(trigger, ["strings"]);
		mw_trigger_url_contains_all(trigger.strings, callback);
	},
	url_exact_match: (trigger, callback) => {
		validateTriggerFields(trigger, ["url"]);
		mw_trigger_url_exact_match(trigger.url, callback);
	},
	element_mousedown: (trigger, callback) => {
		validateTriggerFields(trigger, ["selector"]);
		mw_trigger_element_mousedown(trigger.selector, callback);
	},
	element_trigger_event: (trigger, callback) => {
		validateTriggerFields(trigger, ["selector", "trigger_event"]);
		mw_trigger_element_trigger_event(trigger.selector, trigger.trigger_event, callback);
	},
	element_trigger_event_v2: (trigger, callback) => {
		validateTriggerFields(trigger, ["selector", "trigger_event"]);
		mw_trigger_element_trigger_event_v2(trigger.selector, trigger.trigger_event, callback);
	},
	pathname_exact_match: (trigger, callback) => {
		validateTriggerFields(trigger, ["pathname"]);
		mw_trigger_pathname_exact_match(trigger.pathname, callback);
	},
	javascript_message_contains_text: (trigger, callback) => {
		validateTriggerFields(trigger, ["text"]);
		mw_trigger_javascript_message_contains_text(trigger.text, callback);
	},
	referrer_url_matches_regex: (trigger, callback) => {
		validateTriggerFields(trigger, ["regex"]);
		mw_trigger_referrer_url_matches_regex(trigger.regex, callback);
	},
	referrer_url_not_matches_regex: (trigger, callback) => {
		validateTriggerFields(trigger, ["regex"]);
		mw_trigger_referrer_url_not_matches_regex(trigger.regex, callback);
	},
	page_view: (trigger, callback) => {
		callback();
	},
};

function validateTriggerFields(trigger, fields) {
	fields.forEach((field) => {
		if (!trigger[field]) {
			throw new MasterworksTelemetryError("Missing trigger field: " + field, { trigger: trigger }).reportError();
		}
	});
}

function set_mw_trigger(trigger, callback) {
	if (!trigger.type) {
		throw new MasterworksTelemetryError("Missing trigger.type", { trigger: trigger }).reportError();
	}

	if (!mw_trigger_types[trigger.type]) {
		throw new MasterworksTelemetryError("Invalid trigger.type: " + trigger.type, { trigger: trigger }).reportError();
	}

	if (trigger.timeout && typeof trigger.timeout !== "number") {
		throw new MasterworksTelemetryError("Invalid trigger.timeout", { trigger: trigger }).reportError();
	}

	if (trigger.urls) {
		if (!Array.isArray(trigger.urls)) {
			throw new MasterworksTelemetryError("Invalid trigger.urls", { trigger: trigger }).reportError();
		}

		if (!trigger.urls.every((url) => typeof url === "string")) {
			throw new MasterworksTelemetryError("Invalid trigger.urls", { trigger: trigger }).reportError();
		}

		if (!trigger.urls.some((url) => matches_current_url(url))) {
			return;
		}
	}

	if (trigger.exclude_urls) {
		if (!Array.isArray(trigger.exclude_urls)) {
			throw new MasterworksTelemetryError("Invalid trigger.exclude_urls", { trigger: trigger }).reportError();
		}

		if (!trigger.exclude_urls.every((url) => typeof url === "string")) {
			throw new MasterworksTelemetryError("Invalid trigger.exclude_urls", { trigger: trigger }).reportError();
		}

		if (trigger.exclude_urls.some((url) => matches_current_url(url))) {
			return;
		}
	}

	if (trigger.timeout) {
		setTimeout(() => {
			mw_trigger_types[trigger.type](trigger, callback);
		}, trigger.timeout);
	} else {
		mw_trigger_types[trigger.type](trigger, callback);
	}
}

/* ----------------------- All trigger type functions ----------------------- */
function mw_trigger_element_exists(selector, callback) {
	const elementExistsInterval = setInterval(function () {
		if (document.querySelector(selector)) {
			clearInterval(elementExistsInterval);
			callback();
		}
	}, 100);
}

function mw_trigger_element_contains_text(selector, text, callback) {
	const elementContainsTextInterval = setInterval(function () {
		const elements = document.querySelectorAll(selector);
		for (let i = 0; i < elements.length; i++) {
			if (elements[i].textContent.includes(text)) {
				clearInterval(elementContainsTextInterval);
				callback();
				break;
			}
		}
	}, 100);
}

function mw_trigger_detect_dataLayer_event(event_name, callback) {
	// Wrap dataLayer.push exactly once per page, no matter how many dataLayer_event
	// triggers are registered. Re-wrapping caused one dispatch per registered trigger,
	// double-firing every dataLayer-triggered event on sites with 2+ such triggers.
	if (!window.dataLayer.__mw_push_wrapped) {
		const originalPush = dataLayer.push.bind(dataLayer);
		dataLayer.push = function (obj) {
			const result = originalPush(obj);
			window.dispatchEvent(new CustomEvent("mw_dataLayer_detection", { detail: obj }));
			return result;
		};
		// Non-enumerable flag on the array instance: invisible to GTM/client code that
		// iterates or serializes dataLayer; a replaced dataLayer array gets wrapped fresh.
		Object.defineProperty(window.dataLayer, "__mw_push_wrapped", { value: true });
	}

	window.addEventListener("mw_dataLayer_detection", function (e) {
		if (e.detail.event === event_name) {
			callback();
		}
	});
}

function mw_trigger_detect_dataLayer_event_interval(event_name, callback) {
	const intervalDataLayerProcessID = Math.random().toString(36).substring(2, 15);
	setInterval(function () {

		for (let i = 0; i < dataLayer.length; i++) {
			const entry = dataLayer[i];
			if (entry == null) {
				continue;
			}

			if (entry[`mw_processed_${intervalDataLayerProcessID}`]) {
				continue;
			}

			entry[`mw_processed_${intervalDataLayerProcessID}`] = true;

			if (entry.event === event_name) {
				callback();
			}
		}
	}, 250);
}

function mw_trigger_detect_dataLayer_args_interval(event_name, callback) {
	// Same polling/mark-processed pattern as mw_trigger_detect_dataLayer_event_interval,
	// but reads a gtag.js-style `arguments` object instead of a plain {event: "..."} literal:
	// dataLayer.push(arguments) serializes as {"0": "event", "1": "<name>", "2": {...params}}.
	const intervalDataLayerProcessID = Math.random().toString(36).substring(2, 15);
	setInterval(function () {

		for (let i = 0; i < dataLayer.length; i++) {
			const entry = dataLayer[i];
			if (entry == null) {
				continue;
			}

			if (entry[`mw_processed_${intervalDataLayerProcessID}`]) {
				continue;
			}

			entry[`mw_processed_${intervalDataLayerProcessID}`] = true;

			if (entry["0"] === "event" && entry["1"] === event_name) {
				callback();
			}
		}
	}, 250);
}

function mw_trigger_parameter_equals(parameter_key, parameter_value, callback) {
	const urlParameterEqualsInterval = setInterval(() => {
		const urlsParams = new URLSearchParams(window.location.search);
		if (urlsParams.get(parameter_key) === parameter_value) {
			clearInterval(urlParameterEqualsInterval);
			callback();
		}
	}, 500);
}

function mw_trigger_url_contains_all(strings, callback) {
	if (!Array.isArray(strings)) {
		throw new MasterworksTelemetryError("Invalid ecommerce_configuration.trigger.strings", {
			strings: strings,
		}).reportError();
	}

	const urlContainsAllInterval = setInterval(() => {
		if (strings.every((string) => matches_current_url(string))) {
			clearInterval(urlContainsAllInterval);
			callback();
		}
	}, 500);
}

function mw_trigger_url_exact_match(url, callback) {
	if (window.location.href === url) {
		callback();
	}
}

function mw_trigger_element_mousedown(selector, callback) {
	document.addEventListener("mousedown", function (event) {
		if (event.target.matches(selector)) {
			callback();
		}
	});
}

function mw_trigger_element_trigger_event(selector, trigger_event, callback) {
	document.querySelectorAll(selector).forEach((element) => {
		element.addEventListener(trigger_event, callback);
	});
}

function mw_trigger_element_trigger_event_v2(selector, trigger_event, callback) {
	document.addEventListener(trigger_event, function (event) {
		const targetElement = event.target.closest(selector);
		if (targetElement) {
			callback.call(targetElement, event);
		}
	});
}

function mw_trigger_pathname_exact_match(pathname, callback) {
	if (window.location.pathname === pathname) {
		callback();
	}
}

function mw_trigger_javascript_message_contains_text(text, callback) {
	window.addEventListener("message", function (event) {
		if (event.data.includes(text)) {
			callback();
		}
	});
}

function mw_trigger_referrer_url_matches_regex(regex, callback) {
	if (document.referrer.match(regex)) {
		callback();
	}
}

function mw_trigger_referrer_url_not_matches_regex(regex, callback) {
	if (!document.referrer.match(regex)) {
		callback();
	}
}


/* ---------------------------- Helper Functions ---------------------------- */
function matches_current_url(url) {
	return window.location.href.includes(url);
}

// Rudderstack is optional. With the base tag removed, `rudderanalytics` never
// exists — do not call, queue, or read the SDK in that case.
function rudderstackMethod(methodName) {
	if (typeof rudderanalytics === "undefined" || rudderanalytics === null) {
		return null;
	}
	const method = rudderanalytics[methodName];
	if (typeof method !== "function") {
		return null;
	}
	return method.bind(rudderanalytics);
}

function getRudderstackUserTraits() {
	const getUserTraits = rudderstackMethod("getUserTraits");
	if (!getUserTraits) {
		return {};
	}
	const traits = getUserTraits();
	if (!traits || typeof traits !== "object" || Array.isArray(traits)) {
		return {};
	}
	return traits;
}

/* -------------------------------------------------------------------------- */
/*                              Custom Dimensions                             */
/* -------------------------------------------------------------------------- */
const MW_CUSTOM_DIMENSIONS_INTERVAL_DURATION = 50;
const MW_CUSTOM_DIMENSIONS_INTERVAL_LIMIT = 10000;

function SetMWCustomDimensions() {
	var mwsc = getUrlParameter("mwsc");
	var mwm_id = getUrlParameter("mwm_id");
	var csc = getUrlParameter("refcd");
	var seid = getUrlParameter("seid");
	var rudd_id = "";
	const getAnonymousId = rudderstackMethod("getAnonymousId");
	if (getAnonymousId) {
		rudd_id = getAnonymousId();
	}

	if (mw_telemetry_settings.matomo_conflict) {
		window._ppas = window._ppas || [];
	} else {
		window._paq = window._paq || [];
	}

	if (mwsc) {
		if (mw_telemetry_settings.matomo_conflict) {
			_ppas.push(["setCustomDimension", 1, mwsc]);
		} else {
			_paq.push(["setCustomDimension", 1, mwsc]);
		}
	}
	if (mwm_id) {
		if (mw_telemetry_settings.matomo_conflict) {
			_ppas.push(["setCustomDimension", 2, mwm_id]);
		} else {
			_paq.push(["setCustomDimension", 2, mwm_id]);
		}
	}
	if (rudd_id) {
		if (mw_telemetry_settings.matomo_conflict) {
			_ppas.push(["setCustomDimension", 3, rudd_id]);
		} else {
			_paq.push(["setCustomDimension", 3, rudd_id]);
		}
	}
	if (csc) {
		if (mw_telemetry_settings.matomo_conflict) {
			_ppas.push(["setCustomDimension", 5, csc]);
		} else {
			_paq.push(["setCustomDimension", 5, csc]);
		}
	}
	if (seid) {
		if (mw_telemetry_settings.matomo_conflict) {
			_ppas.push(["setCustomDimension", 6, seid]);
		} else {
			_paq.push(["setCustomDimension", 6, seid]);
		}
	}

	if (mw_telemetry_settings.matomo_conflict) {
		_ppas.push(["ping"]);
	} else {
		_paq.push(["ping"]);
	}
}

function InitiateMWCustomDimensions() {
	let mwCustomDimensionsIntervalCleared = false;
	let publishedWithoutRudderstack = false;

	function publishCustomDimensions() {
		// Stop polling before the call so a thrown error cannot leave the interval running
		clearInterval(mwCustomDimensionsInterval);
		mwCustomDimensionsIntervalCleared = true;
		SetMWCustomDimensions();
	}

	let mwCustomDimensionsInterval = setInterval(function () {
		const getAnonymousId = rudderstackMethod("getAnonymousId");
		if (!getAnonymousId || mwCustomDimensionsIntervalCleared) {
			return;
		}
		const rudderstackAnonymousID = getAnonymousId();
		if (typeof rudderstackAnonymousID !== "undefined") {
			publishCustomDimensions();
		}
	}, MW_CUSTOM_DIMENSIONS_INTERVAL_DURATION);

	// No base tag: publish the other custom dimensions now. The interval only
	// reads the SDK if getAnonymousId appears later (base tag injected after this script).
	if (typeof rudderanalytics === "undefined") {
		SetMWCustomDimensions();
		publishedWithoutRudderstack = true;
	}

	// If the interval is not cleared after the limit, clear it and set the custom dimensions
	setTimeout(function () {
		if (!mwCustomDimensionsIntervalCleared) {
			clearInterval(mwCustomDimensionsInterval);
			mwCustomDimensionsIntervalCleared = true;
			if (!publishedWithoutRudderstack) {
				SetMWCustomDimensions();
			}
		}
	}, MW_CUSTOM_DIMENSIONS_INTERVAL_LIMIT);
}

// Call the function
InitiateMWCustomDimensions();

/* ---------------------------- Helper Functions ---------------------------- */
function getUrlParameter(name, url = window.location.href) {
	name = name.replace(/[\[\]]/g, "\\$&");
	var regex = new RegExp("[?&]" + name + "(=([^&#]*)|&|#|$)", "i"),
		results = regex.exec(url);
	if (!results) return null;
	if (!results[2]) return "";
	var value = results[2].replace(/\+/g, " ");
	try {
		return decodeURIComponent(value);
	} catch (e) {
		// Unsubstituted ad macros (e.g. %%TTD_CREATIVEID%%) are not valid percent-encoding
		return value;
	}
}

/* -------------------------------------------------------------------------- */
/*                           Piwik ID to Rudderstack                          */
/* -------------------------------------------------------------------------- */
const PIWIK_ID_CHECK_INTERVAL_DURATION = 100;
const PIWIK_ID_CHECK_INTERVAL_LIMIT = 10000;

function initiatePiwikIdToRudderstack() {
	let piwikIdCheckIntervalCleared = false;
	let piwikIdCheckInterval = setInterval(() => {
		var piwikCookieId = getPiwikCookieId();
		const identify = rudderstackMethod("identify");
		if (identify && piwikCookieId) {
			identify("", { piwik_id: piwikCookieId });
			clearInterval(piwikIdCheckInterval);
			piwikIdCheckIntervalCleared = true;
		}
	}, PIWIK_ID_CHECK_INTERVAL_DURATION);

	// If the interval is not cleared after the limit, clear it
	setTimeout(() => {
		if (!piwikIdCheckIntervalCleared) {
			clearInterval(piwikIdCheckInterval);
			piwikIdCheckIntervalCleared = true;
		}
	}, PIWIK_ID_CHECK_INTERVAL_LIMIT);
}

function getPiwikCookieId() {
	const piwikCookieRegex = /_pk_id\.[a-z0-9]+(?:-[a-z0-9]+)+\.[a-z0-9]+=([^;]+);?/;
	const match = document.cookie.match(piwikCookieRegex);

	if (match) {
		const cookieValue = match[1];
		const firstPortion = cookieValue.split(".")[0];
		return firstPortion;
	} else {
		return null; // or handle the case when the cookie is not found
	}
}

// Call the function
initiatePiwikIdToRudderstack();

/* -------------------------------------------------------------------------- */
/*                                  Ecommerce                                 */
/* -------------------------------------------------------------------------- */

/* -------------------- Set Triggers for Ecommerce Events ------------------- */
if (mw_telemetry_settings.ecommerce_configurations && mw_telemetry_settings.ecommerce_configurations.length > 0 && !mw_telemetry_settings.events_disabled) {
	mw_telemetry_settings.ecommerce_configurations.forEach((configuration) => {
		if (!Array.isArray(configuration.triggers)) {
			throw new MasterworksTelemetryError("Invalid ecommerce_configuration.triggers", {
				configuration: configuration,
			}).reportError();
		}

		configuration.triggers.forEach((trigger) => {
			const initializeInterval = setInterval(() => {
				if (typeof set_mw_trigger !== "undefined") {
					try {
						set_mw_trigger(trigger, () => {
							triggerMWEcommerceEvent(configuration);
						});
					} catch (error) {
						console.error(error);
					} finally {
						clearInterval(initializeInterval);
					}
				}
			}, 100);
		});
	});
}

/* ------------------------ Ecommerce Event Functions ----------------------- */

function triggerMWEcommerceEvent(configuration) {
	try {
		const ecommerce_data = getMWEcommerceData(configuration.configuration_name);
		if (ecommerce_data === null) {
			return;
		}
		if (typeof ecommerce_data === "undefined" || isNaN(ecommerce_data.total_transaction_amount) || !Array.isArray(ecommerce_data.items) || ecommerce_data.items.length < 1) {
			throw new MasterworksTelemetryError("Invalid ecommerce_data", {
				ecommerce_data: ecommerce_data,
			}).reportError();
		}

		if (isTransactionEventADuplicate(ecommerce_data)) {
			return;
		}

		fireEcommerceEvents(configuration, ecommerce_data);
		writeTransactionEventCookie(ecommerce_data);
	} catch (error) {
		console.error(error);
	}
}

function isTransactionEventADuplicate(ecommerce_data) {
	const transactionCookie = getCookie("mw_transaction");
	const generatedTransactionCookieValue = generateTransactionCookieValue(ecommerce_data);
	if (transactionCookie && transactionCookie.includes(generatedTransactionCookieValue)) {
		return true;
	}
	return false;
}

/* -------------------------------------------------------------------------- */
/*                         Remarketing consent gate                           */
/* -------------------------------------------------------------------------- */

// Platforms that are analytics / on-site tools and never carry ad-platform data. Every other platform is treated as
// an advertising platform and is blocked unless remarketing consent was granted, so a platform added to telemetry.js
// later is gated by default instead of leaking until someone remembers to gate it.
const MW_NON_AD_PLATFORMS = ["piwik", "rudderstack", "vwo", "optimonk"];

// "none"    - the site's Piwik container does not have consent enabled (or consent_gating is false): behavior is unchanged
// "granted" - consent enabled and the visitor's recorded remarketing consent is granted (status 1)
// "denied"  - consent enabled and remarketing is denied (0), undecided (-1), missing, or unreadable
function mwRemarketingConsentState() {
	if (mw_telemetry_settings.consent_gating === false) {
		return "none";
	}

	// ppms.cm ships in every Piwik container, so it does not mean the site uses consent. The container's own
	// consentSettings.consent_enabled is the per-site switch (on for only a few sites). Unreadable means "none".
	const consentSettings = typeof sevenTag !== "undefined" && sevenTag ? sevenTag.consentSettings : null;
	if (!consentSettings || consentSettings.consent_enabled !== true) {
		return "none";
	}

	// Piwik stores consent in ppms_privacy_<container id>. Other sites' cookies can be visible here too (shared parent
	// domains, a client's previous site id), so only this container's own cookie counts, matching what Piwik honors.
	const containerId = sevenTag.configuration && sevenTag.configuration.id;
	const cookieName = "ppms_privacy_" + containerId;
	let foundCookie = false;
	let granted = true;

	document.cookie.split(";").forEach((pair) => {
		const separator = pair.indexOf("=");
		if (!containerId || separator < 0 || pair.slice(0, separator).trim() !== cookieName) {
			return;
		}

		foundCookie = true;

		try {
			const value = JSON.parse(decodeURIComponent(pair.slice(separator + 1).trim()));
			const remarketing = value && value.consents && value.consents.remarketing;
			if (!remarketing || remarketing.status !== 1) {
				granted = false;
			}
		} catch (error) {
			granted = false;
		}
	});

	return foundCookie && granted ? "granted" : "denied";
}

function mwPlatformAllowed(platform_name) {
	if (MW_NON_AD_PLATFORMS.indexOf(platform_name) !== -1) {
		return true;
	}

	return mwRemarketingConsentState() !== "denied";
}

// Adds the visitor's remarketing consent to dataLayer pushes only when the site has consent enabled, so existing
// payloads are unchanged on every other site.
function mwConsentDataLayerFields() {
	const state = mwRemarketingConsentState();
	return state === "none" ? {} : { mw_remarketing_consent: state === "granted" };
}

function fireEcommerceEvents(configuration, ecommerce_data) {
	if (!Array.isArray(configuration.platforms) || configuration.platforms.length < 1) {
		throw new MasterworksTelemetryError("Invalid ecommerce_configuration.platforms", { configuration: configuration }).reportError();
	}

	// generate transaction id if one is not provided
	if (!ecommerce_data.transaction_id) {
		ecommerce_data.transaction_id = generateTransactionID();
	}

	// write transaction data to dataLayer
	writeTransactionDataLayerEvent(ecommerce_data);

	configuration.platforms.forEach((platform) => {
		if (!mwPlatformAllowed(platform.name)) {
			return;
		}

		try {
			switch (platform.name) {
				case "rudderstack":
					triggerRudderstackEcommerceEvent(ecommerce_data, platform.options, platform.event_type, configuration.configuration_name);
					break;
				case "piwik":
					triggerPiwikEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "facebook":
					triggerFacebookEcommerceEvents(ecommerce_data, platform.options, platform.event_type);
					break;
				case "adform":
					triggerAdformEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "zemanta":
					triggerZemantaEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "google_ads":
					triggerGoogleAdsEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "tiktok":
					triggerTikTokEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "mntn":
					triggerMNTNEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "taboola":
					triggerTaboolaEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "pinterest":
					triggerPinterestEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "illumin":
					triggerIlluminEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "stackadapt":
					triggerStackAdaptEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "bing":
					triggerBingEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "tradedesk":
					triggerTradeDeskEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "linkedin":
					triggerLinkedInEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "twitter":
					triggerTwitterEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "vwo":
					triggerVwoEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "reddit":
					triggerRedditEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "optimonk":
					triggerOptimonkEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "magellan":
					triggerMagellanEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "doubleclick":
					triggerDoubleClickEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "moment_science":
					triggerMomentScienceEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "podscribe":
					triggerPodscribeEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				case "tatari":
					triggerTatariEcommerceEvent(ecommerce_data, platform.options, platform.event_type);
					break;
				default:
					throw new MasterworksTelemetryError("Invalid ecommerce_configuration.platform: " + platform.name).reportError();
			}
		} catch (error) {
			console.error(error);
		}
	});
}

function generateTransactionID() {
	return (+new Date()).toString(36);
}

// ** Rudderstack ** //
function triggerRudderstackEcommerceEvent(ecommerce_data, options = {}, event_type = "Order Completed", configuration_name) {
	const track = rudderstackMethod("track");
	if (!track) {
		return;
	}

	track(event_type, {
		order_id: ecommerce_data.transaction_id,
		currency: "USD",
		revenue: ecommerce_data.total_transaction_amount,
		products: ecommerce_data.items,
		configuration_name: configuration_name,
	});
}

// ** Piwik ** //
function triggerPiwikEcommerceEvent(ecommerce_data, options = {}, event_type = "trackEcommerceOrder") {
	if (options.matomo_conflict || mw_telemetry_settings.matomo_conflict) {
		if (typeof _ppas === "undefined") {
			throw new MasterworksTelemetryError("_ppas is undefined", {
				ecommerce_data: ecommerce_data,
				event_type: event_type,
				options: options,
			}).reportError();
		}

		ecommerce_data.items.forEach((item) => {
			_ppas.push(["addEcommerceItem", item.sku, item.name, item.category, item.price, item.quantity]);
		});

		_ppas.push([event_type, ecommerce_data.transaction_id, ecommerce_data.total_transaction_amount]);
		return;
	}

	if (typeof _paq === "undefined") {
		throw new MasterworksTelemetryError("_paq is undefined", {
			ecommerce_data: ecommerce_data,
			event_type: event_type,
			options: options,
		}).reportError();
	}

	ecommerce_data.items.forEach((item) => {
		_paq.push(["addEcommerceItem", item.sku, item.name, item.category, item.price, item.quantity]);
	});

	_paq.push([event_type, ecommerce_data.transaction_id, ecommerce_data.total_transaction_amount]);
	return;
}

// ** Facebook ** //
function triggerFacebookEcommerceEvents(ecommerce_data, options = {}, event_type = "Purchase") {
	const interval = setInterval(() => {
		if (typeof fbq !== "undefined") {
			clearInterval(interval);

			// Non-standard event names (e.g. ProductPurchase) should be sent as custom events
			const track_method = options.facebook_track_custom ? "trackSingleCustom" : "trackSingle";

			if (!options.sustainer_only) {
				if (options.facebook_pixel_ids && options.facebook_pixel_ids.length > 0) {
					for (let i = 0; i < options.facebook_pixel_ids.length; i++) {
						fbq(track_method, options.facebook_pixel_ids[i].toString(), event_type, {
							value: ecommerce_data.total_transaction_amount,
							currency: "USD",
							content_ids: ecommerce_data.items.map((item) => item.sku),
							content_name: ecommerce_data.items.map((item) => item.name).join(","),
						});
					}
				} else {

					const facebookPixelIds = fbq.getState().pixels.map(pixel => pixel.id)

					for (let i = 0; i < facebookPixelIds.length; i++) {
						fbq(track_method, facebookPixelIds[i].toString(), event_type, {
							value: ecommerce_data.total_transaction_amount,
							currency: "USD",
							content_ids: ecommerce_data.items.map((item) => item.sku),
							content_name: ecommerce_data.items.map((item) => item.name).join(","),
						});
					}
				}
			}

			ecommerce_data.items.forEach((item) => {
				if (item.category === "sustainer") {
					if (options.facebook_pixel_ids && options.facebook_pixel_ids.length > 0) {
						for (let i = 0; i < options.facebook_pixel_ids.length; i++) {
							fbq("trackSingleCustom", options.facebook_pixel_ids[i].toString(), "SustainerDonation", {
								value: item.price,
								currency: "USD",
								content_ids: item.sku,
								content_name: item.name,
							});
						}
					} else {
						const facebookPixelIds = fbq.getState().pixels.map(pixel => pixel.id)
						for (let i = 0; i < facebookPixelIds.length; i++) {
							fbq("trackSingleCustom", facebookPixelIds[i].toString(), "SustainerDonation", {
								value: item.price,
								currency: "USD",
								content_ids: item.sku,
								content_name: item.name,
							});
						}
					}
				}
			});
		}
	}, 250);

	setTimeout(() => {
		if (typeof fbq === "undefined") {
			clearInterval(interval);
			throw new MasterworksTelemetryError("fbq is still undefined after 30 seconds", {
				ecommerce_data: ecommerce_data,
				event_type: event_type,
				options: options,
			}).reportError();
		}
	}, 30000);
}

// ** Adform ** //
function triggerAdformEcommerceEvent(ecommerce_data, options = {}, event_type = "Donation") {
    if (typeof mw_telemetry_settings.adform_pixel_id === "undefined") {
        throw new MasterworksTelemetryError("_adftrack is undefined", {
            ecommerce_data: ecommerce_data,
            event_type: event_type,
        }).reportError();
    }

    // Function to create and push tracking event
    const pushAdformTrackingEvent = (type) => {
        window._adftrack = Array.isArray(window._adftrack) ? window._adftrack : window._adftrack ? [window._adftrack] : [];
        window._adftrack.push({
            pm: mw_telemetry_settings.adform_pixel_id,
            divider: encodeURIComponent("|"),
            pagename: encodeURIComponent("MW-" + type),
            order: {
                orderid: ecommerce_data.transaction_id,
                sales: ecommerce_data.total_transaction_amount,
                currency: "USD",
                itms: ecommerce_data.items.map((item) => {
                    return {
                        productname: item.name,
                        categoryname: item.category,
                        productsales: item.price,
                        productcount: item.quantity,
                    };
                }),
            },
        });
    };

    // Push original event
    pushAdformTrackingEvent(event_type);

    // Check if any item has 'sustainer' category and push additional sustainer event
    const hasSustainer = ecommerce_data.items.some(item => 
        item.category && item.category.toLowerCase() === 'sustainer'
    );
    
    if (hasSustainer) {
        pushAdformTrackingEvent("Sustainer");
    }

    // Load tracking script
    var s = document.createElement("script");
    s.type = "text/javascript";
    s.async = true;
    s.src = "https://a2.adform.net/serving/scripts/trackpoint/async/";
    var x = document.getElementsByTagName("script")[0];
    x.parentNode.insertBefore(s, x);
}

// ** Zemanta ** //
function triggerZemantaEcommerceEvent(ecommerce_data, options = {}, event_type = "PURCHASE") {
	if (typeof zemApi === "undefined") {
		throw new MasterworksTelemetryError("zemApi is undefined", {
			ecommerce_data: ecommerce_data,
			event_type: event_type,
		}).reportError();
	}
	zemApi("track", event_type, { value: ecommerce_data.total_transaction_amount, currency: "USD" });
}

// ** Google Ads ** //
function triggerGoogleAdsEcommerceEvent(ecommerce_data, options = {}, event_type = "conversion") {
	if (typeof gtag === "undefined") {
		throw new MasterworksTelemetryError("gtag is undefined", {
			ecommerce_data: ecommerce_data,
			event_type: event_type,
			options: options,
		}).reportError();
	}

	if (!options || !options.google_ads_send_to_ids || options.google_ads_send_to_ids.length < 1) {
		throw new MasterworksTelemetryError("Invalid options.google_ads_send_to_ids: " + options.google_ads_send_to_ids).reportError();
	}

	options.google_ads_send_to_ids.forEach((google_ads_send_to_id) => {
		if (options.use_google_ads_enhanced_user_data) {
			getGAEnhancedUserData().then((data) => {
				gtag("event", event_type, {
					send_to: google_ads_send_to_id,
					value: ecommerce_data.total_transaction_amount,
					currency: "USD",
					transaction_id: ecommerce_data.transaction_id,
					user_data: data,
				});
			});
			return;
		}

		gtag("event", event_type, {
			send_to: google_ads_send_to_id,
			value: ecommerce_data.total_transaction_amount,
			currency: "USD",
			transaction_id: ecommerce_data.transaction_id,
		});
	});

	// Fire a single parallel sustainer event with the sum total of sustainer item values
	if (options.google_ads_sustainer_send_to_ids && options.google_ads_sustainer_send_to_ids.length > 0) {
		const sustainerItems = ecommerce_data.items.filter((item) => item.category === "sustainer");
		if (sustainerItems.length > 0) {
			const sustainerTotal = sustainerItems.reduce((sum, item) => sum + Number(item.price), 0);
			const sustainerTransactionId = ecommerce_data.transaction_id + "-sustainer";

			options.google_ads_sustainer_send_to_ids.forEach((google_ads_sustainer_send_to_id) => {
				if (options.use_google_ads_enhanced_user_data) {
					getGAEnhancedUserData().then((data) => {
						gtag("event", event_type, {
							send_to: google_ads_sustainer_send_to_id,
							value: sustainerTotal,
							currency: "USD",
							transaction_id: sustainerTransactionId,
							user_data: data,
						});
					});
					return;
				}

				gtag("event", event_type, {
					send_to: google_ads_sustainer_send_to_id,
					value: sustainerTotal,
					currency: "USD",
					transaction_id: sustainerTransactionId,
				});
			});
		}
	}
}

// ** TikTok ** //
function triggerTikTokEcommerceEvent(ecommerce_data, options = {}, event_type = "Purchase") {
	if (typeof ttq === "undefined") {
		throw new MasterworksTelemetryError("ttq is undefined", {
			ecommerce_data: ecommerce_data,
			event_type: event_type,
		}).reportError();
	}

	ttq.track(event_type, {
		content_name: "donation",
		value: ecommerce_data.total_transaction_amount,
		currency: "USD",
	});
}

// ** Taboola ** //
function triggerTaboolaEcommerceEvent(ecommerce_data, options = {}, event_type = "Purchase") {
	if (typeof mw_telemetry_settings.taboola_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("taboola_pixel_id is undefined", { ecommerce_data: ecommerce_data, event_type: event_type }).reportError();
	}

	_tfa.push({
		notify: "event",
		name: event_type,
		id: mw_telemetry_settings.taboola_pixel_id,
		revenue: ecommerce_data.total_transaction_amount,
	});
}

// ** MNTN ** //
function triggerMNTNEcommerceEvent(ecommerce_data, options = {}, event_type = "Purchase") {
	if (typeof mw_telemetry_settings.mntn_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("mntn_pixel_id is undefined", { ecommerce_data: ecommerce_data, event_type: event_type }).reportError();
	}

	(function () {
		var x = null,
			p,
			q,
			m,
			o = mw_telemetry_settings.mntn_pixel_id.toString(),
			l = ecommerce_data.transaction_id,
			i = ecommerce_data.total_transaction_amount,
			c = "",
			k = "",
			g = "",
			j = "",
			u = "",
			shadditional = "";
		try {
			p = top.document.referer !== "" ? encodeURIComponent(top.document.referrer.substring(0, 512)) : "";
		} catch (n) {
			p = document.referrer !== null ? document.referrer.toString().substring(0, 512) : "";
		}
		try {
			q =
				window && window.top && document.location && window.top.location === document.location
					? document.location
					: window && window.top && window.top.location && "" !== window.top.location
					? window.top.location
					: document.location;
		} catch (b) {
			q = document.location;
		}
		try {
			m = parent.location.href !== "" ? encodeURIComponent(parent.location.href.toString().substring(0, 512)) : "";
		} catch (z) {
			try {
				m = q !== null ? encodeURIComponent(q.toString().substring(0, 512)) : "";
			} catch (h) {
				m = "";
			}
		}
		var A,
			y = document.createElement("script"),
			w = null,
			v = document.getElementsByTagName("script"),
			t = Number(v.length) - 1,
			r = document.getElementsByTagName("script")[t];
		if (typeof A === "undefined") {
			A = Math.floor(Math.random() * 100000000000000000);
		}
		w =
			"dx.mountain.com/spx?conv=1&shaid=" +
			o +
			"&tdr=" +
			p +
			"&plh=" +
			m +
			"&cb=" +
			A +
			"&shoid=" +
			l +
			"&shoamt=" +
			i +
			"&shocur=" +
			c +
			"&shopid=" +
			k +
			"&shoq=" +
			g +
			"&shoup=" +
			j +
			"&shpil=" +
			u +
			"&conversion_type=" +
			event_type +
			shadditional;
		y.type = "text/javascript";
		y.src = ("https:" === document.location.protocol ? "https://" : "http://") + w;
		r.parentNode.insertBefore(y, r);
	})();

	// Fire a single parallel sustainer event with the sum total of sustainer item values
	const sustainerItems = ecommerce_data.items.filter((item) => item.category === "sustainer");
	if (sustainerItems.length > 0) {
		const sustainerTotal = sustainerItems.reduce((sum, item) => sum + Number(item.price), 0);
		fireMNTNSustainerEvent(sustainerTotal, ecommerce_data.transaction_id);
	}
}

function fireMNTNSustainerEvent(sustainer_total, transaction_id) {
	(function () {
		var x = null,
			p,
			q,
			m,
			o = mw_telemetry_settings.mntn_pixel_id.toString(),
			l = transaction_id + "-sustainer",
			i = sustainer_total,
			c = "",
			k = "",
			g = "",
			j = "",
			u = "",
			shadditional = "";
		try {
			p = top.document.referer !== "" ? encodeURIComponent(top.document.referrer.substring(0, 512)) : "";
		} catch (n) {
			p = document.referrer !== null ? document.referrer.toString().substring(0, 512) : "";
		}
		try {
			q =
				window && window.top && document.location && window.top.location === document.location
					? document.location
					: window && window.top && window.top.location && "" !== window.top.location
					? window.top.location
					: document.location;
		} catch (b) {
			q = document.location;
		}
		try {
			m = parent.location.href !== "" ? encodeURIComponent(parent.location.href.toString().substring(0, 512)) : "";
		} catch (z) {
			try {
				m = q !== null ? encodeURIComponent(q.toString().substring(0, 512)) : "";
			} catch (h) {
				m = "";
			}
		}
		var A,
			y = document.createElement("script"),
			w = null,
			v = document.getElementsByTagName("script"),
			t = Number(v.length) - 1,
			r = document.getElementsByTagName("script")[t];
		if (typeof A === "undefined") {
			A = Math.floor(Math.random() * 100000000000000000);
		}
		w =
			"dx.mountain.com/spx?conv=1&shaid=" +
			o +
			"&tdr=" +
			p +
			"&plh=" +
			m +
			"&cb=" +
			A +
			"&shoid=" +
			l +
			"&shoamt=" +
			i +
			"&shocur=" +
			c +
			"&shopid=" +
			k +
			"&shoq=" +
			g +
			"&shoup=" +
			j +
			"&shpil=" +
			u +
			"&conversion_type=SustainerDonation" +
			shadditional;
		y.type = "text/javascript";
		y.src = ("https:" === document.location.protocol ? "https://" : "http://") + w;
		r.parentNode.insertBefore(y, r);
	})();
}

//  ** Pinterest ** //
function triggerPinterestEcommerceEvent(ecommerce_data, options = {}, event_type = "checkout") {
	if (typeof pintrk === "undefined") {
		throw new MasterworksTelemetryError("pintrk is undefined", { ecommerce_data: ecommerce_data, event_type: event_type }).reportError();
	}

	pintrk("track", event_type, {
		value: ecommerce_data.total_transaction_amount,
		currency: "USD",
		line_items: ecommerce_data.items.map((item) => ({
			value: item.price,
			product_name: item.name,
		})),
	});
}

// ** Illumin ** //
function triggerIlluminEcommerceEvent(ecommerce_data, options = {}, event_type = "donation") {
	if (typeof aap === "undefined") {
		throw new MasterworksTelemetryError("aap is undefined", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (typeof mw_telemetry_settings.illumin_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("illumin_pixel_id is undefined", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (!options.illumin_pg || typeof options.illumin_pg !== "number") {
		throw new MasterworksTelemetryError("Invalid options.illumin_pg", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	aap({
		pixelKey: mw_telemetry_settings.illumin_pixel_id,
		pg: options.illumin_pg,
		prodid: event_type,
		ordid: ecommerce_data.transaction_id,
		crev: ecommerce_data.total_transaction_amount,
		delay: 500,
	});
}

// ** StackAdapt ** //
// Masterworks-wide StackAdapt universal pixel ID (same value as the saq('ts', ...) page-view call in the StackAdapt base tag).
const STACKADAPT_UNIVERSAL_PIXEL_ID = "QVvWr0Is6xV_LSI1AGvhOQ";

// Standalone conversion pixels (saq 'conv') cannot be used as audiences. Every conversion pixel has an event retargeting
// "twin" in StackAdapt whose rule is: Event key "action" equals the conversion pixel's ID. Sending that ID as "action" on the
// universal pixel stream is what feeds the twin, so audiences (inclusion/exclusion) can be built from conversion events.
function fireStackAdaptAudienceEvent(conversion_id, data = {}) {
	saq("ts", STACKADAPT_UNIVERSAL_PIXEL_ID, { ...data, action: conversion_id });
}

function triggerStackAdaptEcommerceEvent(ecommerce_data, options = {}, event_type = "conv") {
	if (typeof saq === "undefined") {
		throw new MasterworksTelemetryError("saq is undefined", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (!options.conversion_id || typeof options.conversion_id !== "string") {
		throw new MasterworksTelemetryError("Invalid options.conversion_id", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	// Keys must match StackAdapt's macro names exactly ("revenue", "order_id") so they map to sa_conv_data_revenue / sa_conv_data_order_id.
	const conversionData = {
		revenue: ecommerce_data.total_transaction_amount,
		order_id: ecommerce_data.transaction_id,
	};

	// Match Facebook's pattern: the main (one-time) conversion pixel fires on every donation,
	// and the sustainer conversion pixel fires additionally on top of it when applicable —
	// so a sustainer donation fires both, not one or the other.
	saq(event_type, options.conversion_id, conversionData);
	if (event_type === "conv") {
		fireStackAdaptAudienceEvent(options.conversion_id, conversionData);
	}

	const hasSustainer = ecommerce_data.items.some((item) => item.category === "sustainer");
	if (hasSustainer && options.sustainer_conversion_id && typeof options.sustainer_conversion_id === "string") {
		saq(event_type, options.sustainer_conversion_id, conversionData);
		if (event_type === "conv") {
			fireStackAdaptAudienceEvent(options.sustainer_conversion_id, conversionData);
		}
	}
}

// ** BING ** //
function triggerBingEcommerceEvent(ecommerce_data, options = {}, event_type = "donation") {
	window.uetq = window.uetq || [];
	window.uetq.push("event", event_type, {
		event_category: `${event_type} submit`,
		event_label: `${event_type} : submit`,
		event_value: ecommerce_data.total_transaction_amount,
		revenue_value: ecommerce_data.total_transaction_amount,
		currency: "USD",
	});
}

// ** TradeDesk ** //
function triggerTradeDeskEcommerceEvent(ecommerce_data, options = {}, event_type = "donation") {
	if (mw_telemetry_settings.tradedesk_advertiser_id === undefined) {
		throw new MasterworksTelemetryError("mw_telemetry_settings.tradedesk_advertiser_id is undefined", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (options.tradedesk_tracking_tag_ids === undefined || !Array.isArray(options.tradedesk_tracking_tag_ids) || options.tradedesk_tracking_tag_ids.length === 0) {
		throw new MasterworksTelemetryError("Invalid options.tradedesk_tracking_tag_ids", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	for (let i = 0; i < options.tradedesk_tracking_tag_ids.length; i++) {
		var img = document.createElement("img");
		img.setAttribute("height", "1");
		img.setAttribute("width", "1");
		img.setAttribute("style", "border-style:none;");
		img.setAttribute("style", "display:none;");
		img.setAttribute("alt", "");
		img.setAttribute(
			"src",
			`https://insight.adsrvr.org/track/pxl/?adv=${mw_telemetry_settings.tradedesk_advertiser_id}&ct=${options.tradedesk_tracking_tag_ids[i]}&fmt=3&orderid=` +
				ecommerce_data.transaction_id +
				"&td1=" +
				event_type +
				"&v=" +
				ecommerce_data.total_transaction_amount +
				"&vf=" +
				"USD"
		);
		document.body.appendChild(img);
	}

	if (options.tradedesk_sustainer_tracking_tag_ids !== undefined && Array.isArray(options.tradedesk_sustainer_tracking_tag_ids) && options.tradedesk_sustainer_tracking_tag_ids.length > 0) {
		for (let i = 0; i < ecommerce_data.items.length; i++) {
			if (ecommerce_data.items[i].category === "sustainer") {
				for (let j = 0; j < options.tradedesk_sustainer_tracking_tag_ids.length; j++) {
					
					// random 10 character string to append to the order id
					const randomString = Math.random().toString(36).substring(2, 15);
					const orderId = ecommerce_data.transaction_id + "-" + randomString;

					var img = document.createElement("img");
					img.setAttribute("height", "1");
					img.setAttribute("width", "1");
					img.setAttribute("style", "border-style:none;");
					img.setAttribute("style", "display:none;");
					img.setAttribute("alt", "");
					img.setAttribute(
						"src",
						`https://insight.adsrvr.org/track/pxl/?adv=${mw_telemetry_settings.tradedesk_advertiser_id}&ct=${options.tradedesk_sustainer_tracking_tag_ids[j]}&fmt=3&orderid=` +
							orderId +
							"&td1=sustainer" +
							"&v=" +
							ecommerce_data.items[i].price +
							"&vf=" +
							"USD"
					);
					document.body.appendChild(img);
				}
			}
		}
	}
}

// ** LinkedIn ** //
function triggerLinkedInEcommerceEvent(ecommerce_data, options = {}, conversion_type = "purchase") {
	if (typeof options.linkedin_conversion_id === "undefined") {
		throw new MasterworksTelemetryError("options.linkedin_conversion_id is undefined", { ecommerce_data: ecommerce_data, conversion_type: conversion_type, options: options }).reportError();
	}

	const interval = setInterval(() => {
		if (typeof window.lintrk !== "undefined") {
			clearInterval(interval);
			window.lintrk("track", {
				conversion_id: options.linkedin_conversion_id,
				conversion_type: conversion_type,
			});
		}
	}, 250);

	setTimeout(() => {
		if (typeof window.lintrk === "undefined") {
			clearInterval(interval);
			throw new MasterworksTelemetryError("window.lintrk is still undefined after 30 seconds", {
				ecommerce_data: ecommerce_data,
				conversion_type: conversion_type,
				options: options,
			}).reportError();
		}
	}, 30000);
}

// ** Twitter ** //
function triggerTwitterEcommerceEvent(ecommerce_data, options = {}, event_type = "purchase") {
	if (typeof twq === "undefined") {
		throw new MasterworksTelemetryError("twq is undefined", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (!options.twitter_event_ids || !Array.isArray(options.twitter_event_ids) || options.twitter_event_ids.length === 0) {
		throw new MasterworksTelemetryError("Invalid options.twitter_event_ids", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	const userData = getRudderstackUserTraits();

	for (let i = 0; i < options.twitter_event_ids.length; i++) {
		twq("event", options.twitter_event_ids[i], {
			value: ecommerce_data.total_transaction_amount,
			currency: "USD",
			conversion_id: ecommerce_data.transaction_id,
			email_address: userData.email,
			phone_number: userData.phone,
		});
	}

	if (options.twitter_sustainer_event_ids && options.twitter_sustainer_event_ids.length > 0) {
		ecommerce_data.items.forEach((item) => {
			if (item.category === "sustainer") {
				for (let i = 0; i < options.twitter_sustainer_event_ids.length; i++) {
					twq("event", options.twitter_sustainer_event_ids[i], {
						value: item.price,
						currency: "USD",
						conversion_id: ecommerce_data.transaction_id + "-" + item.sku,
						email_address: userData.email,
						phone_number: userData.phone,
					});
				}
			}
		});
	}
}

// ** Vwo ** //
function triggerVwoEcommerceEvent(ecommerce_data, options = {}, event_type = "purchase") {
	window.VWO = window.VWO || [];
	VWO.event =
		VWO.event ||
		function () {
			VWO.push(["event"].concat([].slice.call(arguments)));
		};

	VWO.event(event_type, {
		revenue: ecommerce_data.total_transaction_amount,
		checkout: true,
	});
}

// ** Reddit ** //
function triggerRedditEcommerceEvent(ecommerce_data, options = {}, event_type = "Purchase") {
	if (typeof rdt === "undefined") {
		throw new MasterworksTelemetryError("rdt is undefined").reportError();
	}

	const redditOptions = {
		itemCount: ecommerce_data.items.length,
		value: ecommerce_data.total_transaction_amount,
		currency: "USD",
		conversionId: ecommerce_data.transaction_id,
	}

	if (options.custom_data) {
		redditOptions = {
			...redditOptions,
			...options.custom_data,
		}
	}

	rdt("track", event_type, redditOptions);
}

// ** Optimonk ** //
function triggerOptimonkEcommerceEvent(ecommerce_data, options = {}, event_type = "Donation") {
	if (typeof omEvents === "undefined") {
		return;
	}

	omEvents.push([event_type]);
}

// ** Magellan ** //
function triggerMagellanEcommerceEvent(ecommerce_data, options = {}, event_type = "purchase") {
	if (typeof MAI === "undefined") {
		throw new MasterworksTelemetryError("MAI is undefined").reportError();
	}

	MAI.emit(event_type, 
		ecommerce_data.total_transaction_amount, 
		"USD", 
		ecommerce_data.transaction_id, 
		{
			quantity: ecommerce_data.items.reduce((total, item) => total + item.quantity, 0),
			lineItems: ecommerce_data.items.map(item => ({
				quantity: item.quantity,
				productId: item.sku,
				productName: item.name,
				productType: item.category,
			}))
		}
	);
}

// ** DoubleClick ** //
function triggerDoubleClickEcommerceEvent(ecommerce_data, options = {}, event_type = "purch0") {
    if (typeof gtag === "undefined") {
        throw new MasterworksTelemetryError("gtag is undefined").reportError();
    }

	if (!options.doubleclick_advertiser_id || typeof options.doubleclick_advertiser_id !== "string") {
		throw new MasterworksTelemetryError("Invalid options.doubleclick_advertiser_id", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (!options.doubleclick_type || typeof options.doubleclick_type !== "string") {
		throw new MasterworksTelemetryError("Invalid options.doubleclick_type", { ecommerce_data: ecommerce_data, event_type: event_type, options: options }).reportError();
	}

	if (options.use_google_ads_enhanced_user_data){

		getGAEnhancedUserData().then(userData => {
			gtag('event', 'purchase', {
				'allow_custom_scripts': true,
				'value': ecommerce_data.total_transaction_amount,
				'transaction_id': ecommerce_data.transaction_id,
				'send_to': `DC-${options.doubleclick_advertiser_id}/${options.doubleclick_type}/${event_type}+transactions`,
				'user_data': userData,
			});

			ecommerce_data.items.forEach(item => {
				if (item.category === "sustainer") {
					gtag('event', 'purchase', {
						'allow_custom_scripts': true,
						'value': item.price,
						'transaction_id': ecommerce_data.transaction_id + "-" + item.sku,
						'send_to': `DC-${options.doubleclick_advertiser_id}/${options.doubleclick_type}/susta0+transactions`,
						'user_data': userData,
					});
				}
			});
			
		})
	} else {
		// Track regular purchase
		gtag('event', 'purchase', {
			'allow_custom_scripts': true,
			'value': ecommerce_data.total_transaction_amount,
			'transaction_id': ecommerce_data.transaction_id,
			'send_to': `DC-${options.doubleclick_advertiser_id}/${options.doubleclick_type}/${event_type}+transactions`
		});

		// Check if any items are sustainer donations and track separately
		ecommerce_data.items.forEach(item => {
			if (item.category === "sustainer") {
				gtag('event', 'purchase', {
					'allow_custom_scripts': true,
					'value': item.price,
					'transaction_id': ecommerce_data.transaction_id + "-" + item.sku,
					'send_to': `DC-${options.doubleclick_advertiser_id}/${options.doubleclick_type}/susta0+transactions`
				});
			}
		});
		
	}
}

// ** MoSci ** //
function triggerMomentScienceEcommerceEvent(ecommerce_data, options = {}, event_type = "purchase") {
	
	if (!mw_telemetry_settings.moment_science_pixel_id) {
		throw new MasterworksTelemetryError("mw_telemetry_settings.moment_science_pixel_id is undefined").reportError();
		return;
	}

	(async () => {
		const eventName = event_type;
		const sale_amount = ecommerce_data.total_transaction_amount;
		const mosciClickId = getCookie('mosci_click_id');
		await trackMoSciEvent(mosciClickId, eventName, sale_amount)   
			.then(() => console.log('Tracking successful'))
			.catch(error => console.error('Tracking failed:', error));        
		const adpxClickId = getCookie('adpx_click_id');
		await trackEvent(adpxClickId, sale_amount)   
			.then(() => console.log('Tracking successful'))
			.catch(error => console.error('Tracking failed:', error));
	})();
}

// ** Podscribe ** //
function triggerPodscribeEcommerceEvent(ecommerce_data, options = {}, event_type = "purchase") {
	if (typeof mw_telemetry_settings.podscribe_user_id === "undefined" || typeof mw_telemetry_settings.podscribe_advertiser === "undefined") {
		throw new MasterworksTelemetryError("mw_telemetry_settings.podscribe_user_id and mw_telemetry_settings.podscribe_advertiser are required", {
			ecommerce_data: ecommerce_data,
			event_type: event_type,
		}).reportError();
	}

	const numItems = ecommerce_data.items.reduce((total, item) => total + (item.quantity || 1), 0);
	const isSubscription = ecommerce_data.items.some((item) => item.category === "sustainer");

	const purchasePayload = {
		value: ecommerce_data.total_transaction_amount,
		order_number: ecommerce_data.transaction_id,
		num_items: numItems,
		currency: "USD",
		product: ecommerce_data.items.map((item) => (item.sku != null ? item.sku : item.name)).join(","),
		is_subscription: isSubscription,
	};

	const run = function () {
		if (typeof window.podscribe !== "function") {
			return;
		}
		window.podscribe("init", {
			user_id: mw_telemetry_settings.podscribe_user_id,
			advertiser: mw_telemetry_settings.podscribe_advertiser,
		});
		window.podscribe(event_type, purchasePayload);
	};

	if (typeof window.podscribe === "function") {
		run();
		return;
	}

	window.__podscribeReadyCallbacks = window.__podscribeReadyCallbacks || [];
	window.__podscribeReadyCallbacks.push(run);

	if (document.getElementById("podscribe-capture")) {
		return;
	}

	const e = document.createElement("script");
	e.id = "podscribe-capture";
	e.async = true;
	e.src = "https://d34r8q7sht0t9k.cloudfront.net/tag.js";
	const s = document.getElementsByTagName("script")[0];
	s.parentNode.insertBefore(e, s);
	e.addEventListener("load", function () {
		const cbs = window.__podscribeReadyCallbacks || [];
		window.__podscribeReadyCallbacks = [];
		cbs.forEach(function (cb) {
			try {
				cb();
			} catch (err) {
				console.error(err);
			}
		});
	});
}

// ** Tatari ** //
function triggerTatariEcommerceEvent(ecommerce_data, options = {}, event_type = "Purchase") {
	if (typeof tatari === "undefined") {
		throw new MasterworksTelemetryError("tatari is undefined", {
			ecommerce_data: ecommerce_data,
			event_type: event_type,
		}).reportError();
	}

	const purchasePayload = {
		total: ecommerce_data.total_transaction_amount,
		currency: "USD",
		orderId: ecommerce_data.transaction_id,
		items: ecommerce_data.items.map((item) => ({
			name: item.name,
			price: item.price,
			quantity: item.quantity,
			productId: item.sku,
			category: item.category,
		})),
	};

	if (options.new_purchase !== undefined) {
		purchasePayload.newPurchase = options.new_purchase;
	}

	tatari.purchase(purchasePayload);
}

/* ------------------------ Transaction Cookie Functions ----------------------- */

function generateTransactionCookieValue(ecommerce_data) {
	return ecommerce_data.items
		.map((item) => {
			return item.name + item.price + item.sku + item.category + item.quantity;
		})
		.join("");
}

function writeTransactionEventCookie(ecommerce_data) {
	const generatedTransactionCookieValue = generateTransactionCookieValue(ecommerce_data);
	const cookieExpiryTimeInMinutes = 5;
	writeCookie("mw_transaction", generatedTransactionCookieValue, cookieExpiryTimeInMinutes);
}

function getCookie(cname) {
	var name = cname + "=";
	var decodedCookie;
	try {
		decodedCookie = decodeURIComponent(document.cookie);
	} catch (e) {
		console.error("Error decoding URI component in cookies", e);
		return ""; // Return empty string if URI malformed
	}
	var ca = decodedCookie.split(";");
	for (var i = 0; i < ca.length; i++) {
		var c = ca[i];
		while (c.charAt(0) == " ") {
			c = c.substring(1);
		}
		if (c.indexOf(name) == 0) {
			return c.substring(name.length, c.length);
		}
	}
	return "";
}

function writeCookie(name, value, expiryTimeInMinutes) {
	const currentDate = new Date();
	const expiryDate = new Date();
	const expiryTimeInMilliseconds = expiryTimeInMinutes * 60 * 1000;
	expiryDate.setTime(currentDate.getTime() + expiryTimeInMilliseconds);
	document.cookie = name + "=" + value + ";" + "expires=" + expiryDate.toGMTString() + ";path=/";
}

function writeTransactionDataLayerEvent(ecommerce_data) {
	let dataLayer = window.dataLayer || [];
	dataLayer.push({
		event: "mw_ecommerce_transaction",
		data: ecommerce_data,
		...mwConsentDataLayerFields(),
	});
}

/* -------------------------------------------------------------------------- */
/*                                Custom Events                               */
/* -------------------------------------------------------------------------- */

if (mw_telemetry_settings.custom_event_configurations && mw_telemetry_settings.custom_event_configurations.length > 0 && !mw_telemetry_settings.events_disabled) {
	mw_telemetry_settings.custom_event_configurations.forEach((configuration) => {
		if (!configuration.event_name || typeof configuration.event_name !== "string") {
			throw new MasterworksTelemetryError("Invalid custom_event_configurations.event_name", { configuration: configuration }).reportError();
		}

		if (!configuration.triggers || !Array.isArray(configuration.triggers) || configuration.triggers.length === 0) {
			throw new MasterworksTelemetryError("Invalid custom_event_configurations.triggers", { configuration: configuration }).reportError();
		}

		if (!configuration.platforms || !Array.isArray(configuration.platforms) || configuration.platforms.length === 0) {
			throw new MasterworksTelemetryError("Invalid custom_event_configurations.platforms", { configuration: configuration }).reportError();
		}

		configuration.platforms.forEach((platform) => {
			if (!platform.name || typeof platform.name !== "string") {
				throw new MasterworksTelemetryError("Invalid custom_event_configurations.platforms.name", { configuration: configuration, platform_with_error: platform }).reportError();
			}

			if (!platform.event_type || typeof platform.event_type !== "string") {
				throw new MasterworksTelemetryError("Invalid custom_event_configurations.platforms.event_type", { configuration: configuration, platform_with_error: platform }).reportError();
			}

			if (platform.name === "illumin" && !platform.illumin_pg && typeof platform.illumin_pg !== number) {
				throw new MasterworksTelemetryError("Invalid custom_event_configurations.platforms.illumin_pg", { configuration: configuration, platform_with_error: platform }).reportError();
			}
		});

		configuration.triggers.forEach((trigger) => {
			const initializeInterval = setInterval(() => {
				if (typeof set_mw_trigger !== "undefined") {
					try {
						set_mw_trigger(trigger, () => {
							triggerMWCustomEvent(configuration);
						});
					} catch (error) {
						console.error(error);
					} finally {
						clearInterval(initializeInterval);
					}
				}
			}, 100);
		});
	});
}

function triggerMWCustomEvent(configuration) {
	configuration.platforms.forEach((platform) => {
		handlePlatformEvent(platform, configuration);
	});
}

function handlePlatformEvent(platform, configuration) {
	if (!mwPlatformAllowed(platform.name)) {
		return;
	}

	switch (platform.name) {
		case "rudderstack":
			fireRudderstackCustomEvent(platform.event_type, configuration.event_name, platform.options, configuration.metadata);
			break;
		case "piwik":
			firePiwikCustomEvent(platform.event_type, configuration.event_name, platform.options);
			break;
		case "facebook":
			fireFacebookCustomEvent(platform.event_type, configuration.event_name, platform.options, configuration.metadata);
			break;
		case "adform":
			fireAdformCustomEvent(platform.event_type, configuration.event_name);
			break;
		case "zemanta":
			fireZemantaCustomEvent(platform.event_type);
			break;
		case "tiktok":
			fireTiktokCustomEvent(platform.event_type, configuration.event_name, configuration.metadata);
			break;
		case "illumin":
			fireIlluminCustomEvent(platform.illumin_pg);
			break;
		case "stackadapt":
			fireStackAdaptCustomEvent(platform.event_type, platform.options);
			break;
		case "google_ads":
			fireGoogleAdsCustomEvent(platform.event_type, configuration.event_name, platform.options);
			break;
		case "taboola":
			fireTaboolaCustomEvent(platform.event_type, configuration.event_name);
			break;
		case "twitter":
			fireTwitterCustomEvent(platform.event_type, platform.options);
			break;
		case "reddit":
			fireRedditCustomEvent(platform.event_type, platform.options);
			break;
		case "pinterest":
			firePinterestCustomEvent(platform.event_type);
			break;
		case "tradedesk":
			fireTradedeskCustomEvent(platform.event_type, configuration.event_name, platform.options);
			break;
		case "linkedin":
			fireLinkedInCustomEvent(platform.options, platform.event_type);
			break;
		case "magellan":
			fireMagellanCustomEvent(platform.event_type, configuration.event_name, platform.options);
			break;
		case "doubleclick":
			fireDoubleClickCustomEvent(platform.event_type, configuration.event_name, platform.options);
			break;
		case "mntn":
			fireMNTNCustomEvent(platform.event_type, configuration.event_name, platform.options);
			break;
		case "intercom":
			fireIntercomCustomEvent(platform.event_type);
			break;
		case "tatari":
			fireTatariCustomEvent(platform.event_type, configuration.metadata);
			break;
		case "bing":
			fireBingCustomEvent(platform.event_type, configuration.event_name);
			break;
		default:
			throw new MasterworksTelemetryError("Invalid platform: " + platform.name).reportError().reportError();
	}
}

function fireRudderstackCustomEvent(event_type, event_name, options = {}, metadata = {}) {
	const track = rudderstackMethod("track");
	if (!track) {
		return;
	}

	// Merge metadata: platform-specific metadata takes precedence over configuration metadata
	const mergedMetadata = {
		...metadata,
		...(options.metadata || {}),
	};
	
	mergedMetadata.event_name = event_name;
	track(event_type, mergedMetadata);
}

function firePiwikCustomEvent(event_type, event_name, options = {}) {
	if ((options && options.matomo_conflict) || mw_telemetry_settings.matomo_conflict) {
		if (typeof _ppas === "undefined") {
			throw new MasterworksTelemetryError("_ppas is undefined").reportError();
		}

		_ppas.push(["trackEvent", "mw_cv", `mw_cv : ${event_type}`, `mw_cv : ${event_type} : ${event_name}`, 0]);
	} else {
		if (typeof _paq === "undefined") {
			throw new MasterworksTelemetryError("_paq is undefined", { event_type, event_name }).reportError();
		}

		_paq.push(["trackEvent", "mw_cv", `mw_cv : ${event_type}`, `mw_cv : ${event_type} : ${event_name}`, 0]);
	}
}

function fireFacebookCustomEvent(event_type, event_name, options = {}, metadata = {}) {
	const interval = setInterval(() => {
		if (typeof fbq !== "undefined") {
			clearInterval(interval);

			let facebookPixelIds = fbq.getState().pixels.map(pixel => pixel.id)
			if (options.facebook_pixel_ids && options.facebook_pixel_ids.length > 0) {
				facebookPixelIds = options.facebook_pixel_ids
			}

			for (let i = 0; i < facebookPixelIds.length; i++) {

				if (options.facebook_track_custom) {
					fbq("trackSingleCustom", facebookPixelIds[i].toString(), event_type, { content_name: event_name, ...metadata });
				} else {
					fbq("trackSingle", facebookPixelIds[i].toString(), event_type, { content_name: event_name, ...metadata });
				}

			}
		}
	}, 250);

	setTimeout(() => {
		if (typeof fbq === "undefined") {
			clearInterval(interval);
			throw new MasterworksTelemetryError("fbq is still undefined after 30 seconds", {
				event_type: event_type,
				event_name: event_name,
				options: options,
				metadata: metadata,
			}).reportError();
		}
	}, 30000);
}

function fireAdformCustomEvent(event_type, event_name) {
	if (typeof mw_telemetry_settings.adform_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("mw_telemetry_settings.adform_pixel_id is undefined").reportError();
	}

	window._adftrack = Array.isArray(window._adftrack) ? window._adftrack : window._adftrack ? [window._adftrack] : [];
	window._adftrack.push({
		pm: mw_telemetry_settings.adform_pixel_id,
		divider: encodeURIComponent("|"),
		pagename: encodeURIComponent(`MW-${event_type}`),
		order: {
			sv1: event_name,
			sv8: event_name,
			sv97: event_name,
		},
	});
	(function () {
		var s = document.createElement("script");
		s.type = "text/javascript";
		s.async = true;
		s.src = "https://a2.adform.net/serving/scripts/trackpoint/async/";
		var x = document.getElementsByTagName("script")[0];
		x.parentNode.insertBefore(s, x);
	})();
}

function fireZemantaCustomEvent(event_type) {
	if (typeof zemApi === "undefined") {
		throw new MasterworksTelemetryError("zemApi is undefined").reportError();
	}

	// Track Event
	zemApi("track", event_type);
}

function fireTiktokCustomEvent(event_type, event_name, metadata = {}) {
	if (typeof ttq === "undefined") {
		throw new MasterworksTelemetryError("ttq is undefined").reportError();
	}

	ttq.track(event_type, {
		content_name: event_name,
		...metadata,
	});
}

function fireIlluminCustomEvent(illumin_pg) {
	if (typeof aap === "undefined") {
		throw new MasterworksTelemetryError("aap is undefined").reportError();
	}

	if (typeof illumin_pg === "undefined") {
		throw new MasterworksTelemetryError("illumin_pg is undefined").reportError();
	}

	if (typeof mw_telemetry_settings.illumin_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("mw_telemetry_settings.illumin_pixel_id is undefined").reportError();
	}

	aap({
		pixelKey: mw_telemetry_settings.illumin_pixel_id,
		pg: illumin_pg,
	});
}

function fireStackAdaptCustomEvent(event_type, options = {}) {
	if (typeof saq === "undefined") {
		throw new MasterworksTelemetryError("saq is undefined").reportError();
	}

	if (!options.conversion_id || typeof options.conversion_id !== "string") {
		throw new MasterworksTelemetryError("Invalid options.conversion_id", { event_type: event_type, options: options }).reportError();
	}

	saq(event_type, options.conversion_id);
	if (event_type === "conv") {
		fireStackAdaptAudienceEvent(options.conversion_id);
	}
}

function fireGoogleAdsCustomEvent(event_type, event_name, options = {}) {
	const interval = setInterval(() => {
		if (typeof gtag !== "undefined") {
			clearInterval(interval);

			if (!options.google_ads_send_to_ids || !Array.isArray(options.google_ads_send_to_ids) || options.google_ads_send_to_ids.length === 0) {
				throw new MasterworksTelemetryError("Invalid options.google_ads_send_to_ids: " + options.google_ads_send_to_ids).reportError();
			}

			for (let i = 0; i < options.google_ads_send_to_ids.length; i++) {
				if (options.use_google_ads_enhanced_user_data) {
					getGAEnhancedUserData().then((data) => {
						gtag("event", event_type, {
							send_to: options.google_ads_send_to_ids[i],
							user_data: data,
						});
					});
					continue;
				} else {
					gtag("event", event_type, {
						send_to: options.google_ads_send_to_ids[i],
					});
				}
			}
		}
	}, 250);

	setTimeout(() => {
		if (typeof gtag === "undefined") {
			clearInterval(interval);
			throw new MasterworksTelemetryError("gtag is still undefined after 30 seconds", {
				event_type: event_type,
				event_name: event_name,
				options: options,
			}).reportError();
		}
	}, 30000);
}

function fireTaboolaCustomEvent(event_type, event_name) {
	if (typeof _tfa === "undefined") {
		throw new MasterworksTelemetryError("_tfa is undefined").reportError();
	}

	if (typeof mw_telemetry_settings.taboola_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("mw_telemetry_settings.taboola_pixel_id is undefined").reportError();
	}

	_tfa.push({ notify: "event", name: event_type, id: mw_telemetry_settings.taboola_pixel_id });
}

function fireTwitterCustomEvent(event_type, options = {}) {
	if (typeof twq === "undefined") {
		throw new MasterworksTelemetryError("twq is undefined").reportError();
	}

	if (!options.twitter_event_ids || !Array.isArray(options.twitter_event_ids) || options.twitter_event_ids.length === 0) {
		throw new MasterworksTelemetryError("Invalid options.twitter_event_ids: " + options.twitter_event_ids).reportError();
	}

	const userData = getRudderstackUserTraits();

	for (let i = 0; i < options.twitter_event_ids.length; i++) {
		twq("event", options.twitter_event_ids[i], {
			email_address: userData.email,
			phone_number: userData.phone,
		});
	}
}

function fireRedditCustomEvent(event_type, options = {}) {
	if (typeof rdt === "undefined") {
		throw new MasterworksTelemetryError("rdt is undefined").reportError();
	}

	let redditOptions = {}

	if (options.custom_data) {
		redditOptions = {
			...redditOptions,
			...options.custom_data,
		}
	}

	rdt("track", event_type, redditOptions);
}

function fireTradedeskCustomEvent(event_type, event_name, options = {}) {
	if (mw_telemetry_settings.tradedesk_advertiser_id === undefined) {
		throw new MasterworksTelemetryError("mw_telemetry_settings.tradedesk_advertiser_id is undefined").reportError();
	}

	if (options.tradedesk_tracking_tag_ids === undefined || !Array.isArray(options.tradedesk_tracking_tag_ids) || options.tradedesk_tracking_tag_ids.length === 0) {
		throw new MasterworksTelemetryError("Invalid options.tradedesk_tracking_tag_ids: " + options.tradedesk_tracking_tag_ids).reportError();
	}

	for (let i = 0; i < options.tradedesk_tracking_tag_ids.length; i++) {
		var img = document.createElement("img");
		img.setAttribute("height", "1");
		img.setAttribute("width", "1");
		img.setAttribute("style", "border-style:none;");
		img.setAttribute("style", "display:none;");
		img.setAttribute("alt", "");
		img.setAttribute(
			"src",
			`https://insight.adsrvr.org/track/pxl/?adv=${mw_telemetry_settings.tradedesk_advertiser_id}&ct=${options.tradedesk_tracking_tag_ids[i]}&fmt=3` + "&td1=" + event_type + "&td2=" + event_name
		);
		document.body.appendChild(img);
	}
}

function firePinterestCustomEvent(event_type) {
	if (typeof pintrk === "undefined") {
		throw new MasterworksTelemetryError("pintrk is undefined").reportError();
	}

	pintrk("track", event_type);
}

function fireLinkedInCustomEvent(options = {}, event_type = "lead") {
	if (typeof window.lintrk === "undefined") {
		throw new MasterworksTelemetryError("window.lintrk is undefined").reportError();
	}

	if (typeof options.linkedin_conversion_id === "undefined") {
		throw new MasterworksTelemetryError("options.linkedin_conversion_id is undefined").reportError();
	}

	if (!event_type) {
		throw new MasterworksTelemetryError("LinkedIn conversion_type (event_type) is required", { options: options }).reportError();
	}

	const interval = setInterval(() => {
		if (typeof window.lintrk !== "undefined") {
			clearInterval(interval);
			window.lintrk("track", {
				conversion_id: options.linkedin_conversion_id,
				conversion_type: event_type,
			});
		}
	}, 250);

	setTimeout(() => {
		if (typeof window.lintrk === "undefined") {
			clearInterval(interval);
			throw new MasterworksTelemetryError("window.lintrk is still undefined after 30 seconds", {
				options: options,
			}).reportError();
		}
	}, 30000);
}

function fireMagellanCustomEvent(event_type, event_name, options = {}) {
	if (typeof MAI === "undefined") {
		throw new MasterworksTelemetryError("MAI is undefined").reportError();
	}

	if (event_type === "addToCart") {
		MAI.emit(event_type, 1, 'USD', 1);
		return;
	}

	MAI.emit(event_type, 1, 'USD', {
		type: event_name
	});
}

function fireDoubleClickCustomEvent(event_type, event_name, options = {}) {
	if (typeof gtag === "undefined") {
		throw new MasterworksTelemetryError("gtag is undefined").reportError();
	}
	
	if (!options.doubleclick_advertiser_id || typeof options.doubleclick_advertiser_id !== "string") {
		throw new MasterworksTelemetryError("Invalid options.doubleclick_advertiser_id", { event_type: event_type, event_name: event_name, options: options }).reportError();
	}

	if (!options.doubleclick_type || typeof options.doubleclick_type !== "string") {
		throw new MasterworksTelemetryError("Invalid options.doubleclick_type", { event_type: event_type, event_name: event_name, options: options }).reportError();
	}

	if (options.use_google_ads_enhanced_user_data) {
		getGAEnhancedUserData().then(userData => {
			gtag('event', event_type, {
				'allow_custom_scripts': true,
				'send_to': `DC-${options.doubleclick_advertiser_id}/${options.doubleclick_type}/${event_type}`,
				'user_data': userData,
			});
		});
	} else {
		gtag('event', event_type, {
			'allow_custom_scripts': true,
			'send_to': `DC-${options.doubleclick_advertiser_id}/${options.doubleclick_type}/${event_type}`,
		});
	}
	
}

function fireMNTNCustomEvent(event_type, event_name, options = {}) {
	if (typeof mw_telemetry_settings.mntn_pixel_id === "undefined") {
		throw new MasterworksTelemetryError("mntn_pixel_id is undefined", { event_type: event_type, event_name: event_name, options: options }).reportError();
	}

	(function () {
		var x = null,
			p,
			q,
			m,
			o = mw_telemetry_settings.mntn_pixel_id.toString(),
			c = "",
			k = "",
			g = "",
			j = "",
			u = "",
			shadditional = "";
		try {
			p = top.document.referer !== "" ? encodeURIComponent(top.document.referrer.substring(0, 512)) : "";
		} catch (n) {
			p = document.referrer !== null ? document.referrer.toString().substring(0, 512) : "";
		}
		try {
			q =
				window && window.top && document.location && window.top.location === document.location
					? document.location
					: window && window.top && window.top.location && "" !== window.top.location
					? window.top.location
					: document.location;
		} catch (b) {
			q = document.location;
		}
		try {
			m = parent.location.href !== "" ? encodeURIComponent(parent.location.href.toString().substring(0, 512)) : "";
		} catch (z) {
			try {
				m = q !== null ? encodeURIComponent(q.toString().substring(0, 512)) : "";
			} catch (h) {
				m = "";
			}
		}
		var A,
			y = document.createElement("script"),
			w = null,
			v = document.getElementsByTagName("script"),
			t = Number(v.length) - 1,
			r = document.getElementsByTagName("script")[t];
		if (typeof A === "undefined") {
			A = Math.floor(Math.random() * 100000000000000000);
		}
		w =
			"dx.mountain.com/spx?conv=1&shaid=" +
			o +
			"&tdr=" +
			p +
			"&plh=" +
			m +
			"&cb=" +
			A +
			"&shocur=" +
			c +
			"&shopid=" +
			k +
			"&shoq=" +
			g +
			"&shoup=" +
			j +
			"&shpil=" +
			u +
			"&conversion_type=" +
			event_type +
			shadditional;
		y.type = "text/javascript";
		y.src = ("https:" === document.location.protocol ? "https://" : "http://") + w;
		r.parentNode.insertBefore(y, r);
	})();
}

function fireIntercomCustomEvent(event_type, event_name, options = {}) {
	if (typeof window.Intercom === "undefined") {
		throw new MasterworksTelemetryError("window.Intercom is undefined").reportError();
	}

	var metadata = {
		...options.metadata,
		event_name: event_name,
	}

	window.Intercom("trackEvent", event_type, metadata);
}

function fireTatariCustomEvent(event_type, metadata = {}) {
	if (typeof tatari === "undefined") {
		throw new MasterworksTelemetryError("tatari is undefined").reportError();
	}

	tatari.track(event_type, metadata);
}

// ** Bing custom event ** //
function fireBingCustomEvent(event_type, event_name) {
	window.uetq = window.uetq || [];
	window.uetq.push("event", event_type, {
		event_category: event_name,
		event_label: event_name,
	});
}

function writeEventToDataLayer(event_name, metadata = {}) {
	let dataLayer = window.dataLayer || [];
	dataLayer.push({
		event: "mw_custom_event_telemetry",
		event_name: event_name,
		metadata: metadata,
		...mwConsentDataLayerFields(),
	});
}

/* -------------------------------------------------------------------------- */
/*                              Engaged Session                               */
/* -------------------------------------------------------------------------- */

if (
    mw_telemetry_settings.engaged_session_configuration &&
    mw_telemetry_settings.engaged_session_configuration.enabled &&
    !mw_telemetry_settings.events_disabled
) {
    (function () {
        const config = mw_telemetry_settings.engaged_session_configuration;

        // Validate platforms
        if (!Array.isArray(config.platforms) || config.platforms.length === 0) {
            throw new MasterworksTelemetryError(
                "Invalid engaged_session_configuration.platforms",
                { configuration: config }
            ).reportError();
        }

        // Session dedup — exit before any listeners or cookies are touched
        if (getCookie("mw_eng_fired")) return;

        // URL exclusion
        const urlExcludes = config.url_excludes || [];
        if (
            urlExcludes.length > 0 &&
            urlExcludes.some(function (url) {
                return window.location.href.indexOf(url) !== -1;
            })
        ) {
            return;
        }

        // Thresholds with defaults
        const thresholds = config.thresholds || {};
        const pageViewCount = thresholds.page_view_count || 2;
        const sessionTimerSeconds = thresholds.session_timer_seconds || 45;
        const scrollDepthPercent = thresholds.scroll_depth_percent || 50;
        const minScrollPixels = thresholds.min_scroll_pixels || 1000;

        let eventFired = false;

        function fireEngagedSessionEvent(triggerSource) {
            if (eventFired) return;
            eventFired = true;

            writeCookie("mw_eng_fired", "1", 30);

            // Reuse existing custom event platform fan-out
            triggerMWCustomEvent({
                event_name: "Engaged Session",
                metadata: { trigger_source: triggerSource },
                platforms: config.platforms,
            });
        }

        /* ----------------------- Page View Count ----------------------- */
        if (pageViewCount) {
            let currentPvCount =
                parseInt(getCookie("mw_pv_cnt") || "0", 10) + 1;
            writeCookie("mw_pv_cnt", currentPvCount.toString(), 30);

            if (currentPvCount >= pageViewCount) {
                fireEngagedSessionEvent("page_view_count");
            }
        }

        /* -------------------- Session Timer (visibility-aware) --------- */
        if (sessionTimerSeconds && !eventFired) {
            let elapsedSeconds = 0;
            const timerInterval = setInterval(function () {
                if (eventFired) {
                    clearInterval(timerInterval);
                    return;
                }
                if (document.visibilityState === "visible") {
                    elapsedSeconds++;
                }
                if (elapsedSeconds >= sessionTimerSeconds) {
                    clearInterval(timerInterval);
                    fireEngagedSessionEvent("session_timer");
                }
            }, 1000);
        }

        /* ----------------------- Scroll Depth -------------------------- */
        if (scrollDepthPercent && !eventFired) {
            const handleScroll = function () {
                if (eventFired) {
                    window.removeEventListener("scroll", handleScroll);
                    return;
                }

                const scrollHeight = Math.max(
                    document.body.scrollHeight,
                    document.documentElement.scrollHeight
                );
                const clientHeight =
                    document.documentElement.clientHeight || window.innerHeight;
                const scrollTop =
                    window.pageYOffset ||
                    document.documentElement.scrollTop ||
                    0;

                const maxScroll = scrollHeight - clientHeight;
                const currentPercent =
                    maxScroll > 0 ? (scrollTop / maxScroll) * 100 : 0;

                if (
                    currentPercent >= scrollDepthPercent &&
                    scrollTop >= minScrollPixels
                ) {
                    fireEngagedSessionEvent("scroll_depth");
                    window.removeEventListener("scroll", handleScroll);
                }
            };

            handleScroll();
            window.addEventListener("scroll", handleScroll, { passive: true });
        }
    })();
}


/* -------------------------------------------------------------------------- */
/*                             User Identification                            */
/* -------------------------------------------------------------------------- */

class IdentificationConfiguration {
	constructor(configuration) {
		this.validate(configuration);
		this.configuration = configuration;
	}

	validate(configuration) {
		if (!configuration || typeof configuration !== "object") {
			throw new MasterworksTelemetryError("IdentificationConfiguration initialized with invalid or missing configuration", {
				configuration: configuration,
			}).reportError();
		}

		if (configuration.timeout && typeof configuration.timeout !== "number") {
			throw new MasterworksTelemetryError("IdentificationConfiguration initialized with invalid timeout", {
				configuration: configuration,
			}).reportError();
		}
	}

	setIdentificationEvents() {
		document.body.addEventListener(
			"blur",
			(event) => {
				// TODO outdated, need to remove once all telemetry settings are updated
				if (this.configuration.selectors) {
					for (let i = 0; i < this.configuration.selectors.length; i++) {
						if (!event.target.matches(this.configuration.selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;
						this.fireIdentificationEvent(fieldValue, "email");
						return;
					}
				}

				if (this.configuration.email_selectors && this.configuration.email_selectors.length > 0) {
					for (let i = 0; i < this.configuration.email_selectors.length; i++) {
						if (!event.target.matches(this.configuration.email_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;
						this.fireIdentificationEvent(fieldValue, "email");
						return;
					}
				}

				if (this.configuration.phone_selectors && this.configuration.phone_selectors.length > 0) {
					for (let i = 0; i < this.configuration.phone_selectors.length; i++) {
						if (!event.target.matches(this.configuration.phone_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						// Clean up phone number to only include numeric characters
						fieldValue = fieldValue.replace(/[^0-9]/g, "");

						this.fireIdentificationEvent(fieldValue, "phone");
						return;
					}
				}

				if (this.configuration.city_selectors && this.configuration.city_selectors.length > 0) {
					for (let i = 0; i < this.configuration.city_selectors.length; i++) {
						if (!event.target.matches(this.configuration.city_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						// Clean up city name to only include alphanumeric characters and spaces
						fieldValue = fieldValue.replace(/[^a-zA-Z0-9\s]/g, "");

						// To lower case
						fieldValue = fieldValue.toLowerCase();

						this.fireIdentificationEvent(fieldValue, "city");
						return;
					}
				}

				if (this.configuration.state_selectors && this.configuration.state_selectors.length > 0) {
					for (let i = 0; i < this.configuration.state_selectors.length; i++) {
						if (!event.target.matches(this.configuration.state_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						// Clean up state to only include alphanumeric characters and spaces
						fieldValue = fieldValue.replace(/[^a-zA-Z0-9\s]/g, "");

						// To lower case
						fieldValue = fieldValue.toLowerCase();

						this.fireIdentificationEvent(fieldValue, "state");
						return;
					}
				}

				if (this.configuration.zip_selectors && this.configuration.zip_selectors.length > 0) {
					for (let i = 0; i < this.configuration.zip_selectors.length; i++) {
						if (!event.target.matches(this.configuration.zip_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						// clean up zip code to only include digits and dashes
						fieldValue = fieldValue.replace(/[^0-9\-]/g, "");

						this.fireIdentificationEvent(fieldValue, "postalCode");
						return;
					}
				}

				if (this.configuration.first_name_selectors && this.configuration.first_name_selectors.length > 0) {
					for (let i = 0; i < this.configuration.first_name_selectors.length; i++) {
						if (!event.target.matches(this.configuration.first_name_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						this.fireIdentificationEvent(fieldValue, "firstName");
						return;
					}
				}

				if (this.configuration.last_name_selectors && this.configuration.last_name_selectors.length > 0) {
					for (let i = 0; i < this.configuration.last_name_selectors.length; i++) {
						if (!event.target.matches(this.configuration.last_name_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						this.fireIdentificationEvent(fieldValue, "lastName");
						return;
					}
				}

				if (this.configuration.address_selectors && this.configuration.address_selectors.length > 0) {
					for (let i = 0; i < this.configuration.address_selectors.length; i++) {
						if (!event.target.matches(this.configuration.address_selectors[i])) {
							continue; // Ignore if not matching selector
						}

						let fieldValue = event.target.value;

						this.fireIdentificationEvent(fieldValue, "street");
						return;
					}
				}
			},
			true
		);

		if (this.configuration.custom_configurations && this.configuration.custom_configurations.length > 0) {
			this.configuration.custom_configurations.forEach((custom_configuration) => {
				if (!custom_configuration.configuration_name || typeof custom_configuration.configuration_name !== "string") {
					throw new MasterworksTelemetryError("Invalid identification_configuration.custom_configuration.configuration_name: " + custom_configuration.configuration_name).reportError();
				}

				if (!Array.isArray(custom_configuration.triggers) || custom_configuration.triggers.length < 1) {
					throw new MasterworksTelemetryError("Invalid identification_configuration.custom_configuration.triggers: " + custom_configuration.triggers).reportError();
				}

				custom_configuration.triggers.forEach((trigger) => {
					const initializeInterval = setInterval(() => {
						if (typeof set_mw_trigger !== "undefined") {
							try {
								set_mw_trigger(trigger, () => {
									this.fireCustomIdentificationEvent(custom_configuration);
								});
							} catch (error) {
								console.error(error);
							} finally {
								clearInterval(initializeInterval);
							}
						}
					}, 100);
				});
			});
		}
	}

	fireIdentificationEvent(fieldValue, fieldType = "email") {
		/* ------------------------------- Rudderstack ------------------------------ */

		if (!fieldValue) {
			return;
		}

		fieldValue = fieldValue.replace(/[^a-zA-Z0-9@.\-_ ]/g, "");

		if (fieldType === "email") {
			// Check if the email is valid
			if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fieldValue)) {
				return
			}

			if (mw_telemetry_settings.matomo_conflict) {
				if (typeof _ppas != "undefined") {
					_ppas.push(["trackEvent", "mw", "mw : emcap", "mw : emcap : " + fieldValue, 0, { dimension4: fieldValue }]);
				}
			} else {
				if (typeof _paq != "undefined") {
					_paq.push(["trackEvent", "mw", "mw : emcap", "mw : emcap : " + fieldValue, 0, { dimension4: fieldValue }]);
				}
			}
		}

		const getUserTraits = rudderstackMethod("getUserTraits");
		const getUserId = rudderstackMethod("getUserId");
		const identify = rudderstackMethod("identify");
		if (!getUserTraits || !getUserId || !identify) {
			return;
		}

		const currentTraits = getUserTraits() || {};
		if (!currentTraits || typeof currentTraits !== "object" || Array.isArray(currentTraits)) {
			return;
		}
		let userID = getUserId();

		if (fieldType === "email") {
			currentTraits.email = fieldValue;
			userID = fieldValue;
		}

		if (!userID) {
			userID = "";
		}

		if (fieldType === "zip" || fieldType === "city" || fieldType === "state" || fieldType === "street" || fieldType === "postalCode") {
			if (!currentTraits.address) {
				currentTraits.address = {};
			}

			if (fieldType === "zip") {
				currentTraits.address.postalCode = fieldValue;
			} else {
				currentTraits.address[fieldType] = fieldValue;
			}
		} else {
			currentTraits[fieldType] = fieldValue;
		}

		identify(userID, currentTraits);
	}

	fireCustomIdentificationEvent(configuration) {
		try {
			const identifyData = getMWIdentificationData(configuration.configuration_name);
			if (!identifyData) {
				return;
			}

			let email = "";
			for (const key in identifyData) {
				if (key === "email") {
					email = identifyData[key];

					if (mw_telemetry_settings.matomo_conflict) {
						if (typeof _ppas != "undefined") {
							_ppas.push(["trackEvent", "mw", "mw : emcap", "mw : emcap : " + email, 0, { dimension4: email }]);
						}
					} else {
						if (typeof _paq != "undefined") {
							_paq.push(["trackEvent", "mw", "mw : emcap", "mw : emcap : " + email, 0, { dimension4: email }]);
						}
					}
				}
			}

			const getUserTraits = rudderstackMethod("getUserTraits");
			const identify = rudderstackMethod("identify");
			if (!getUserTraits || !identify) {
				return;
			}

			const traits = getUserTraits() || {};
			if (!traits || typeof traits !== "object" || Array.isArray(traits)) {
				return;
			}

			for (const key in identifyData) {
				if (key === "email") {
					email = identifyData[key];
					traits.email = email;
					traits.raw_email = email;
				} else {
					traits[key] = identifyData[key];
				}
			}

			identify(email, traits);
		} catch (error) {
			console.error(error);
		}
	}

	matchesExclusionUrls() {
		if (!this.configuration.exclude_urls || this.configuration.exclude_urls.length < 1) {
			return false;
		}

		for (let i = 0; i < this.configuration.exclude_urls.length; i++) {
			if (window.location.href.includes(this.configuration.exclude_urls[i])) {
				return true;
			}
		}

		return false;
	}
}

if (mw_telemetry_settings.identification_configuration) {
	const indentificationConfiguration = new IdentificationConfiguration(mw_telemetry_settings.identification_configuration);

	if (!indentificationConfiguration.matchesExclusionUrls()) {
		if (indentificationConfiguration.configuration.timeout) {
			setTimeout(indentificationConfiguration.setIdentificationEvents(), indentificationConfiguration.configuration.timeout);
		} else {
			indentificationConfiguration.setIdentificationEvents();
		}
	}
}

/* -------------------------------------------------------------------------- */
/*                               Product Search                               */
/* -------------------------------------------------------------------------- */

class ProductSearchConfiguration {
	constructor(configuration) {
		this.validate(configuration);
		this.configuration = configuration;
	}

	validate(configuration) {
		if (!configuration || typeof configuration !== "object") {
			throw new MasterworksTelemetryError("ProductSearchConfiguration initialized with invalid or missing configuration", {
				configuration: configuration,
			}).reportError();
		}

		if (!configuration.url_parameter || typeof configuration.url_parameter !== "string") {
			throw new MasterworksTelemetryError("ProductSearchConfiguration initialized with invalid or missing url_parameter", {
				configuration: configuration,
			}).reportError();
		}

		if (configuration.urls && (!Array.isArray(configuration.urls) || configuration.urls.length < 1)) {
			throw new MasterworksTelemetryError("ProductSearchConfiguration initialized with invalid urls", {
				configuration: configuration,
			}).reportError();
		}

		if (configuration.urls) {
			for (let i = 0; i < configuration.urls.length; i++) {
				if (typeof configuration.urls[i] !== "string") {
					throw new MasterworksTelemetryError("ProductSearchConfiguration initialized with invalid urls", {
						configuration: configuration,
					}).reportError();
				}
			}
		}
	}

	matchesCurrentURL() {
		if (!this.configuration.urls) {
			return true;
		}

		for (let i = 0; i < this.configuration.urls.length; i++) {
			if (window.location.href.includes(this.configuration.urls[i])) {
				return true;
			}
		}

		return false;
	}

	getProductSearch() {
		const urlParams = new URLSearchParams(window.location.search);
		const productSearch = urlParams.get(this.configuration.url_parameter);
		return productSearch;
	}

	fireProductSearchEvent() {
		const productSearch = this.getProductSearch();
		if (!productSearch) {
			return;
		}
		const track = rudderstackMethod("track");
		if (!track) {
			return;
		}
		track("Products Searched", {
			query: productSearch,
		});
	}
}

if (Array.isArray(mw_telemetry_settings.product_search_configurations)) {
	mw_telemetry_settings.product_search_configurations.forEach((configuration) => {
		const productSearchConfiguration = new ProductSearchConfiguration(configuration);

		if (!productSearchConfiguration.matchesCurrentURL()) {
			return;
		}

		productSearchConfiguration.fireProductSearchEvent();
	});
}

/* --------------------------- GA Helper Function --------------------------- */
async function getGAEnhancedUserData() {
	const maxWaitTime = 10000; // Maximum wait time in milliseconds (10 seconds)
	const intervalTime = 500; // Polling interval in milliseconds (0.5 seconds)

	const waitForTraits = () => {
		return new Promise((resolve, reject) => {
			if (typeof rudderanalytics === "undefined") {
				resolve(null);
				return;
			}

			const startTime = Date.now();

			const interval = setInterval(() => {
				const getUserTraits = rudderstackMethod("getUserTraits");
				if (!getUserTraits) {
					if (Date.now() - startTime >= maxWaitTime) {
						clearInterval(interval);
						reject(new Error("Timeout waiting for user traits."));
					}
					return;
				}

				const currentTraits = getUserTraits();
				if (currentTraits && typeof currentTraits === "object") {
					clearInterval(interval);
					resolve(currentTraits);
				} else if (Date.now() - startTime >= maxWaitTime) {
					clearInterval(interval);
					reject(new Error("Timeout waiting for user traits."));
				}
			}, intervalTime);
		});
	};

	try {
		const currentTraits = await waitForTraits();
		if (!currentTraits || typeof currentTraits !== "object") {
			return null;
		}
		const use_google_ads_enhanced_user_data = {};

		if (currentTraits.email) {
			use_google_ads_enhanced_user_data.email = currentTraits.email.trim();
		}

		if (currentTraits.phone) {
			let e164PhoneNumber = "+1" + currentTraits.phone;
			use_google_ads_enhanced_user_data.phone_number = e164PhoneNumber;
		}

		if (currentTraits.zip) {
			use_google_ads_enhanced_user_data.zip = currentTraits.zip;
		}
		
		if (currentTraits.firstName) {
			if (!use_google_ads_enhanced_user_data.address) {
				use_google_ads_enhanced_user_data.address = {};
			}
			use_google_ads_enhanced_user_data.address.first_name = currentTraits.firstName;
		}

		if (currentTraits.lastName) {
			if (!use_google_ads_enhanced_user_data.address) {
				use_google_ads_enhanced_user_data.address = {};
			}
			use_google_ads_enhanced_user_data.address.last_name = currentTraits.lastName;
		}

		if (currentTraits.address && currentTraits.address.city) {
			if (!use_google_ads_enhanced_user_data.address) {
				use_google_ads_enhanced_user_data.address = {};
			}
			use_google_ads_enhanced_user_data.address.city = currentTraits.address.city;
		}

		if (currentTraits.address && currentTraits.address.state) {
			if (!use_google_ads_enhanced_user_data.address) {
				use_google_ads_enhanced_user_data.address = {};
			}
			use_google_ads_enhanced_user_data.address.region = currentTraits.address.state;
		}

		if (currentTraits.address && currentTraits.address.postalCode) {
			if (!use_google_ads_enhanced_user_data.address) {
				use_google_ads_enhanced_user_data.address = {};
			}
			use_google_ads_enhanced_user_data.address.postal_code = currentTraits.address.postalCode;
		}

		if (currentTraits.address && currentTraits.address.street) {
			if (!use_google_ads_enhanced_user_data.address) {
				use_google_ads_enhanced_user_data.address = {};
			}
			use_google_ads_enhanced_user_data.address.street = currentTraits.address.street;
		}

		return use_google_ads_enhanced_user_data;
	} catch (error) {
		console.error(error.message);
		return null; // Return null or handle error as needed
	}
}
