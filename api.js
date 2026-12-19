(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.UdemyApi = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  var cookieCache = {}; // domain -> { expiresAt, cookies }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function getCookies(domain, force) {
    var key = domain || "";
    if (!key) return Promise.resolve({});
    var cached = cookieCache[key];
    if (!force && cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.cookies);
    }
    return new Promise(function (resolve, reject) {
      if (typeof chrome === "undefined" || !chrome.cookies) {
        reject(new Error("Cookie API unavailable"));
        return;
      }
      chrome.cookies.getAll({ url: "https://" + key + "/" }, function (cookies) {
        if (chrome.runtime && chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        var map = {};
        (cookies || []).forEach(function (c) {
          map[c.name] = c.value;
        });
        cookieCache[key] = { expiresAt: Date.now() + 30000, cookies: map };
        resolve(map);
      });
    });
  }

  async function isLoggedIn(domain, force) {
    try {
      var cookies = await getCookies(domain, force);
      return Boolean(cookies.ud_cache_user && cookies.ud_cache_user.length > 2);
    } catch (e) {
      return false;
    }
  }

  async function buildHeaders(domain) {
    var c = await getCookies(domain, false);
    if (!c.ud_cache_user || c.ud_cache_user.length <= 2) {
      c = await getCookies(domain, true);
    }
    var headers = {
      "Content-Type": "application/json, text/plain, */*",
      "x-udemy-authorization": "Bearer " + (c.access_token || ""),
      "x-udemy-cache-brand": c.ud_cache_brand || "",
      "x-udemy-cache-campaign-code": c.ud_cache_campaign_code || "",
      "x-udemy-cache-device": c.ud_cache_device || "",
      "x-udemy-cache-language": c.ud_cache_language || "",
      "x-udemy-cache-logged-in": c.ud_cache_logged_in || "",
      "x-udemy-cache-marketplace-country": c.ud_cache_marketplace_country || "",
      "x-udemy-cache-modern-browser": c.ud_cache_modern_browser || "",
      "x-udemy-cache-price-country": c.ud_cache_price_country || "",
      "x-udemy-cache-release": c.ud_cache_release || "",
      "x-udemy-cache-user": c.ud_cache_user || "",
      "x-udemy-cache-version": c.ud_cache_version || "",
    };
    return headers;
  }

  function ApiError(message, status) {
    this.name = "ApiError";
    this.message = message;
    this.status = status;
  }
  ApiError.prototype = Object.create(Error.prototype);

  async function apiGet(domain, path, params) {
    if (!domain) throw new ApiError("Udemy Business domain is not configured", 400);
    var base = "https://" + domain;
    var qs = new URLSearchParams(params || {}).toString();
    var url = base + path + (qs ? "?" + qs : "");
    var headers = await buildHeaders(domain);
    var res;
    try {
      res = await fetch(url, {
        method: "GET",
        headers: headers,
        credentials: "include",
        cache: "no-store",
      });
    } catch (networkError) {
      throw new ApiError("Network error: " + networkError.message, 0);
    }
    if (!res.ok) {
      var text = "";
      try { text = await res.text(); } catch (e) {}
      throw new ApiError("HTTP " + res.status + (text ? " - " + text.slice(0, 200) : ""), res.status);
    }
    return res.json();
  }

  function isRetryable(error) {
    if (!error) return false;
    if (!(error instanceof ApiError)) return true;
    if (error.status === 0) return true;
    if (error.status === 401 || error.status === 403) return false;
    return error.status === 404 || error.status === 408 || error.status === 429 || error.status >= 500;
  }

  async function withRetry(fn, options) {
    var opts = options || {};
    var attempts = opts.attempts || 3;
    var baseDelay = opts.baseDelay || 600;
    var lastError;
    for (var attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await fn(attempt);
      } catch (err) {
        lastError = err;
        if (attempt >= attempts || !isRetryable(err)) throw err;
        await sleep(baseDelay * attempt);
      }
    }
    throw lastError;
  }

  async function getCourses(domain) {
    var fields = {
      "page_size": "100",
      "ordering": "-last_accessed",
      "fields[course]": "@min,visible_instructors,image_125_H,favorite_time,archive_time,completion_ratio,last_accessed_time,enrollment_time,is_practice_test_course,features,num_collections,published_title,is_private,buyable_object_type",
      "fields[user]": "@min,job_title",
      "page": "1",
    };
    var first = await withRetry(function () {
      return apiGet(domain, "/api-2.0/users/me/subscribed-courses/", fields);
    });
    var results = (first.results || []).slice();
    var totalPages = Math.ceil((first.count || 0) / 100);
    for (var page = 2; page <= totalPages; page++) {
      var params = Object.assign({}, fields, { page: String(page) });
      var data = await withRetry(function () {
        return apiGet(domain, "/api-2.0/users/me/subscribed-courses/", params);
      });
      results = results.concat(data.results || []);
    }
    return results;
  }

  async function getCurriculum(domain, courseId) {
    var params = {
      "page_size": "1400",
      "fields[lecture]": "title,object_index,is_published,sort_order,created,asset,supplementary_assets,is_free",
      "fields[quiz]": "title,object_index,is_published,sort_order,type",
      "fields[practice]": "title,object_index,is_published,sort_order",
      "fields[chapter]": "title,object_index,is_published,sort_order",
      "fields[asset]": "title,filename,asset_type,status,time_estimation,is_external,course_is_drmed,media_license_token",
      "caching_intent": "True",
    };
    return withRetry(function () {
      return apiGet(domain, "/api-2.0/courses/" + encodeURIComponent(courseId) + "/subscriber-curriculum-items", params);
    });
  }

  async function getLectureDetails(domain, courseId, lectureId) {
    return withRetry(function () {
      return apiGet(
        domain,
        "/api-2.0/users/me/subscribed-courses/" + encodeURIComponent(courseId) + "/lectures/" + encodeURIComponent(lectureId),
        {
          "fields[lecture]": "asset,description,download_url,is_free,last_watched_second,supplementary_assets",
          "fields[asset]": "asset_type,length,stream_urls,captions,thumbnail_sprite,slides,slide_urls,download_urls,image_125_H,title,filename,status,time_estimation,is_external,course_is_drmed,media_license_token",
        }
      );
    });
  }

  async function getCurrentUser(domain) {
    var data = await withRetry(function () {
      return apiGet(domain, "/api-2.0/users/me/", {
        "fields[user]": "@min,title,image_100x100,image_200x200,initials,email,locale,language,country",
      });
    });
    return {
      id: data.id || null,
      name: data.display_name || data.title || data.name || "Udemy User",
      email: data.email || "",
      initials: data.initials || "",
      image: data.image_100x100 || data.image_200x200 || "",
    };
  }

  function extractLogoutPath(responseText) {
    var normalized = String(responseText || "")
      .replace(/\\\//g, "/")
      .replace(/&amp;/g, "&")
      .replace(/\\u0026/gi, "&")
      .replace(/\\u002F/gi, "/");
    var match = normalized.match(/\/user\/logout\/\?[^"'\s\\]+/);
    return match ? match[0] : "";
  }

  async function getLogoutPath(domain) {
    try {
      if (!domain) return "";
      var base = "https://" + domain;
      var headers = await buildHeaders(domain);
      var res = await fetch(base + "/api-2.0/contexts/me/?header=True", {
        method: "GET",
        headers: headers,
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return "";
      var text = await res.text();
      return extractLogoutPath(text);
    } catch (e) {
      return "";
    }
  }

  return {
    ApiError: ApiError,
    sleep: sleep,
    getCookies: getCookies,
    isLoggedIn: isLoggedIn,
    getCourses: getCourses,
    getCurriculum: getCurriculum,
    getLectureDetails: getLectureDetails,
    getCurrentUser: getCurrentUser,
    extractLogoutPath: extractLogoutPath,
    getLogoutPath: getLogoutPath,
    withRetry: withRetry,
  };
});
