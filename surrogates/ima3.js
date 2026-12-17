// Stand-in for the Google IMA video-ads SDK. Every ad request ends with "no ad available",
// a case each player must already handle by going straight to the content.
(() => {
  const google = window.google = window.google || {};
  if (google.ima) return;
  class Events {
    #l = new Map();
    addEventListener(types, fn, _capture, scope) {
      for (const t of [types].flat()) this.#l.set(t, [...(this.#l.get(t) || []), { fn, scope }]);
    }
    removeEventListener(types, fn) {
      for (const t of [types].flat()) this.#l.set(t, (this.#l.get(t) || []).filter(x => x.fn !== fn));
    }
    _emit(type, e) {
      for (const { fn, scope } of this.#l.get(type) || []) {
        try { if (typeof fn === 'function') fn.call(scope || this, e); else fn?.handleEvent?.(e); } catch (err) { console.error(err); }
      }
    }
  }
  class AdError extends Error {
    getErrorCode() { return 1009; }
    getVastErrorCode() { return 303; }
    getType() { return 'adLoadError'; }
    getMessage() { return this.message; }
    getInnerError() { return null; }
  }
  AdError.ErrorCode = { VAST_EMPTY_RESPONSE: 1009, VAST_NO_ADS_AFTER_WRAPPER: 303, UNKNOWN_ERROR: 900 };
  AdError.Type = { AD_LOAD: 'adLoadError', AD_PLAY: 'adPlayError' };
  class AdErrorEvent {
    constructor(ctx) { this.type = 'adError'; this.ctx = ctx; this.error = new AdError('The VAST response document is empty.'); }
    getError() { return this.error; }
    getUserRequestContext() { return this.ctx ?? {}; }
  }
  AdErrorEvent.Type = { AD_ERROR: 'adError' };
  class ImaSdkSettings {
    #locale = 'en';
    getLocale() { return this.#locale; } setLocale(x) { this.#locale = x; }
  }
  for (const k of ['AutoPlayAdBreaks', 'DisableCustomPlaybackForIOS10Plus', 'NumRedirects', 'PlayerType', 'PlayerVersion', 'Ppid', 'VpaidMode',
    'VpaidAllowed', 'CompanionBackfill', 'FeatureFlags', 'SessionId', 'CookiesEnabled', 'DisableFlashAds']) {
    ImaSdkSettings.prototype['set' + k] = function (v) { this['_' + k] = v; };
    ImaSdkSettings.prototype['get' + k] = ImaSdkSettings.prototype['is' + k] = function () { return this['_' + k]; };
  }
  ImaSdkSettings.VpaidMode = { DISABLED: 0, ENABLED: 1, INSECURE: 2 };
  ImaSdkSettings.CompanionBackfillMode = { ALWAYS: 'always', ON_MASTER_AD: 'on_master_ad' };
  class AdsLoader extends Events {
    #settings = new ImaSdkSettings();
    getSettings() { return this.#settings; }
    requestAds(_request, ctx) { setTimeout(() => this._emit('adError', new AdErrorEvent(ctx)), 0); }
    contentComplete() {} destroy() {} getVersion() { return google.ima.VERSION; }
  }
  class AdsManagerLoadedEvent {}
  AdsManagerLoadedEvent.Type = { ADS_MANAGER_LOADED: 'adsManagerLoaded' };
  class AdEvent {}
  AdEvent.Type = Object.fromEntries(Object.entries({
    AD_BREAK_READY: 'adBreakReady', AD_BUFFERING: 'adBuffering', AD_CAN_PLAY: 'adCanPlay', AD_METADATA: 'adMetadata', AD_PROGRESS: 'adProgress',
    ALL_ADS_COMPLETED: 'allAdsCompleted', CLICK: 'click', COMPLETE: 'complete', CONTENT_PAUSE_REQUESTED: 'contentPauseRequested',
    CONTENT_RESUME_REQUESTED: 'contentResumeRequested', DURATION_CHANGE: 'durationChange', FIRST_QUARTILE: 'firstQuartile', IMPRESSION: 'impression',
    INTERACTION: 'interaction', LINEAR_CHANGED: 'linearChanged', LOADED: 'loaded', LOG: 'log', MIDPOINT: 'midpoint', PAUSED: 'pause', RESUMED: 'resume',
    SKIPPABLE_STATE_CHANGED: 'skippableStateChanged', SKIPPED: 'skip', STARTED: 'start', THIRD_QUARTILE: 'thirdQuartile', USER_CLOSE: 'userClose',
    VIDEO_CLICKED: 'videoClicked', VIDEO_ICON_CLICKED: 'videoIconClicked', VIEWABLE_IMPRESSION: 'viewable_impression',
    VOLUME_CHANGED: 'volumeChange', VOLUME_MUTED: 'mute'
  }));
  google.ima = {
    VERSION: '3.700.0', AdError, AdErrorEvent, AdEvent, AdsLoader, AdsManagerLoadedEvent, ImaSdkSettings,
    AdDisplayContainer: class { initialize() {} destroy() {} },
    AdsRequest: class { setAdWillAutoPlay() {} setAdWillPlayMuted() {} setContinuousPlayback() {} },
    AdsRenderingSettings: class {},
    CompanionAdSelectionSettings: Object.assign(class {}, {
      CreativeType: { ALL: 'All', FLASH: 'Flash', IMAGE: 'Image' }, ResourceType: { ALL: 'All', HTML: 'Html', IFRAME: 'IFrame', STATIC: 'Static' },
      SizeCriteria: { IGNORE: 'IgnoreSize', SELECT_EXACT_MATCH: 'SelectExactMatch', SELECT_NEAR_MATCH: 'SelectNearMatch' }
    }),
    OmidAccessMode: { LIMITED: 'limited', DOMAIN: 'domain', FULL: 'full' },
    OmidVerificationVendor: { OTHER: 1, GOOGLE: 9 },
    UiElements: { AD_ATTRIBUTION: 'adAttribution', COUNTDOWN: 'countdown' },
    ViewMode: { NORMAL: 'normal', FULLSCREEN: 'fullscreen' },
    settings: new ImaSdkSettings()
  };
})();
