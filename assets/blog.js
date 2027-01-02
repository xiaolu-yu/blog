(function () {
  "use strict";

  var STORAGE_KEY = "hk_blog_state_v1";
  var THEME_KEY = "hk_blog_theme";
  var PAGE_SIZE = 6;
  var DETAIL_PAGE_MAX_CHARS = 1200;
  var DETAIL_CHAPTER_MIN_CHARS = 280;
  var CATEGORIES = ["小小说", "闲聊"];

  var ICONS = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95L12 2.6z"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 15V3"/><path d="M8 7l4-4 4 4"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'
  };

  var FICTION = Array.isArray(window.BLOG_FICTION) ? window.BLOG_FICTION : [];
  var CHATS = Array.isArray(window.BLOG_CHATS) ? window.BLOG_CHATS : [];

  function str(s) {
    return String(s == null ? "" : s);
  }

  var ITEMS = [];
  FICTION.forEach(function (p) {
    if (!p || !p.id) return;
    var text = str(p.title) + str(p.excerpt);
    ITEMS.push({
      type: "fiction",
      id: str(p.id),
      title: str(p.title),
      excerpt: str(p.excerpt),
      date: str(p.date),
      readMinutes: Number(p.readMinutes) || Math.max(1, Math.ceil(text.length / 450)),
      author: str(p.author) || "小鹿笔记",
      glyph: str(p.glyph) || "文",
      tone: str(p.tone) || "tone-teal",
      column: str(p.column) || "小小说",
      tags: Array.isArray(p.tags) ? p.tags : [],
      category: "小小说"
    });
  });
  CHATS.forEach(function (c) {
    if (!c || !c.id) return;
    var text = str(c.text);
    if (!text.trim()) return;
    ITEMS.push({
      type: "chat",
      id: str(c.id),
      text: text,
      date: str(c.date || c.time),
      readMinutes: Math.max(1, Math.ceil(text.replace(/\s/g, "").length / 450)),
      author: str(c.author) || "小鹿笔记",
      category: "闲聊"
    });
  });
  ITEMS.sort(function (a, b) {
    return str(b.date).localeCompare(str(a.date));
  });

  var POST_MAP = {};
  ITEMS.forEach(function (p) { POST_MAP[p.id] = p; });

  function countByCategory(cat) {
    var n = 0;
    ITEMS.forEach(function (p) { if (p.category === cat) n++; });
    return n;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function defaultState() {
    return { favorites: {} };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s === "object" && s.favorites && typeof s.favorites === "object") {
          return { favorites: s.favorites };
        }
      }
    } catch (e) {}
    return defaultState();
  }

  var state = loadState();

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ favorites: state.favorites })); } catch (e) {}
  }

  var ui = { query: "", category: CATEGORIES[0], page: 1 };
  var currentRoute = { name: "home" };
  var app = document.getElementById("app");
  var toastTimer = null;
  var contentLoading = {};
  var detailPages = [];
  var detailPage = 0;

  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  function loadPostContent(id, cb) {
    if (window.BLOG_CONTENTS && typeof window.BLOG_CONTENTS[id] === "string") {
      cb(null, window.BLOG_CONTENTS[id]);
      return;
    }
    if (contentLoading[id]) {
      contentLoading[id].push(cb);
      return;
    }
    contentLoading[id] = [cb];
    function finish(err, html) {
      var list = contentLoading[id] || [];
      delete contentLoading[id];
      list.forEach(function (fn) { fn(err, html); });
    }
    var script = document.createElement("script");
    script.src = "./fiction/" + encodeURIComponent(id) + ".js";
    script.async = true;
    script.setAttribute("data-post-content", id);
    var settled = false;
    script.onload = function () {
      if (settled) return;
      settled = true;
      if (window.BLOG_CONTENTS && typeof window.BLOG_CONTENTS[id] === "string") {
        finish(null, window.BLOG_CONTENTS[id]);
      } else {
        finish(new Error("content missing"));
      }
    };
    script.onerror = function () {
      if (settled) return;
      settled = true;
      finish(new Error("content load failed"));
    };
    document.head.appendChild(script);
  }

  function renderCover(p, big) {
    return '<div class="post-cover ' + esc(p.tone) + (big ? ' cover-lg' : '') + '">' +
      '<span class="cover-kicker">' + esc(p.category) + '</span>' +
      '<span class="cover-glyph" aria-hidden="true">' + esc(p.glyph) + '</span>' +
      '<span class="cover-sub">' + esc(p.column || "小小说") + '</span>' +
      '</div>';
  }

  function renderActions(p) {
    var faved = !!state.favorites[p.id];
    return '<button type="button" class="act-btn fav' + (faved ? " is-on" : "") + '" data-act="fav" data-id="' + esc(p.id) + '" aria-pressed="' + (faved ? "true" : "false") + '" title="收藏">' +
      ICONS.star + '<span class="fav-state">' + (faved ? "已收藏" : "收藏") + '</span></button>' +
      '<button type="button" class="act-btn share" data-act="share" data-id="' + esc(p.id) + '" title="转发">' +
      ICONS.share + '<span>转发</span></button>';
  }

  function renderPostCard(p, featured) {
    var tags = ['<span class="tag-chip">#' + esc(p.category) + '</span>'];
    (p.tags || []).forEach(function (t) {
      if (t !== p.category) tags.push('<span class="tag-chip">#' + esc(t) + '</span>');
    });
    return '<article class="post-card' + (featured ? " is-featured" : "") + '">' +
      '<a class="card-cover-link" href="#/post/' + esc(p.id) + '" aria-label="阅读《' + esc(p.title) + '》">' + renderCover(p, false) + '</a>' +
      '<div class="post-body">' +
        '<div class="post-meta"><span>' + esc(p.date) + '</span><span class="dot">·</span><span>' + p.readMinutes + ' 分钟阅读</span></div>' +
        '<h3 class="post-title"><a href="#/post/' + esc(p.id) + '">' + esc(p.title) + '</a></h3>' +
        '<p class="post-excerpt">' + esc(p.excerpt) + '</p>' +
        '<div class="post-tags">' + tags.join("") + '</div>' +
        '<div class="post-footer">' +
          '<div class="post-author"><span class="avatar">' + esc(p.author.slice(0, 1)) + '</span><span>' + esc(p.author) + '</span></div>' +
          '<div class="post-actions">' + renderActions(p) + '</div>' +
        '</div>' +
      '</div>' +
      '</article>';
  }

  function renderChatCard(c) {
    var highlight = (currentRoute.name === "chat" && currentRoute.id === c.id) ? " is-highlight" : "";
    var textHtml = esc(c.text).replace(/\r?\n/g, "<br>").replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    return '<article class="chat-card' + highlight + '" id="chat-' + esc(c.id) + '" data-chat-id="' + esc(c.id) + '">' +
      '<div class="chat-head">' +
        '<span class="avatar chat-avatar">' + esc(c.author.slice(0, 1)) + '</span>' +
        '<div class="chat-meta"><strong>' + esc(c.author) + '</strong><span class="chat-time">' + esc(c.date) + '</span></div>' +
        '<span class="chat-cat">闲聊</span>' +
      '</div>' +
      '<div class="chat-text">' + textHtml + '</div>' +
      '<div class="chat-foot"><div class="post-actions">' + renderActions(c) + '</div></div>' +
      '</article>';
  }

  function renderItemCard(item, featured) {
    return item.type === "chat" ? renderChatCard(item) : renderPostCard(item, featured);
  }

  function getRunningDays() {
    var start = Date.UTC(2027, 0, 1);
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.floor((today - start) / 86400000) + 1;
    return days < 1 ? 1 : days;
  }

  function updateRunningDays() {
    var days = getRunningDays();
    document.querySelectorAll('[data-stat="days"]').forEach(function (el) {
      el.textContent = String(days);
    });
  }

  var daysRefreshTimer = null;
  function scheduleDaysRefresh() {
    if (daysRefreshTimer) clearTimeout(daysRefreshTimer);
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
    var delay = next.getTime() - now.getTime();
    if (delay < 1000) delay = 1000;
    daysRefreshTimer = setTimeout(function () {
      updateRunningDays();
      scheduleDaysRefresh();
    }, delay);
  }

  function getFavCount() {
    var count = 0;
    ITEMS.forEach(function (p) { if (state.favorites[p.id]) count++; });
    return count;
  }

  function updateSiteStats() {
    updateRunningDays();
    var favs = getFavCount();
    var badge = document.getElementById("favBadge");
    if (badge) {
      badge.textContent = String(favs);
      badge.hidden = favs === 0;
    }
  }

  function updateActionUI(id) {
    document.querySelectorAll('.act-btn[data-act="fav"][data-id="' + id + '"]').forEach(function (btn) {
      var on = !!state.favorites[id];
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      var s = btn.querySelector(".fav-state");
      if (s) s.textContent = on ? "已收藏" : "收藏";
    });
  }

  function filterPosts(query, selectedCategory) {
    var q = String(query || "").trim().toLowerCase();
    var cat = selectedCategory || "";
    return ITEMS.filter(function (p) {
      if (cat && p.category !== cat) return false;
      if (!q) return true;
      var haystack;
      if (p.type === "chat") haystack = (p.text + " " + p.author + " " + p.category).toLowerCase();
      else haystack = (p.title + " " + p.excerpt + " " + (p.tags || []).join(" ") + " " + (p.column || "") + " " + p.category).toLowerCase();
      return haystack.indexOf(q) >= 0;
    });
  }

  function paginationNumbers(total, current) {
    var arr = [];
    if (total <= 7) {
      for (var i = 1; i <= total; i++) arr.push(i);
      return arr;
    }
    arr.push(1);
    if (current > 3) arr.push("...");
    var start = Math.max(2, current - 1);
    var end = Math.min(total - 1, current + 1);
    for (var j = start; j <= end; j++) arr.push(j);
    if (current < total - 2) arr.push("...");
    arr.push(total);
    return arr;
  }

  function renderPagination(totalPages) {
    var el = document.getElementById("pagination");
    if (!el) return;
    if (totalPages <= 1) {
      el.innerHTML = "";
      return;
    }
    var nums = paginationNumbers(totalPages, ui.page);
    var html = '<button type="button" class="page-btn" data-act="page" data-page="' + (ui.page - 1) + '"' + (ui.page <= 1 ? ' disabled' : '') + '>上一页</button>';
    nums.forEach(function (n) {
      if (n === "...") {
        html += '<span class="page-ellipsis">…</span>';
      } else {
        html += '<button type="button" class="page-btn' + (n === ui.page ? ' is-active' : '') + '" data-act="page" data-page="' + n + '"' + (n === ui.page ? ' aria-current="page"' : '') + '>' + n + '</button>';
      }
    });
    html += '<button type="button" class="page-btn" data-act="page" data-page="' + (ui.page + 1) + '"' + (ui.page >= totalPages ? ' disabled' : '') + '>下一页</button>';
    el.innerHTML = html;
  }

  function scrollToList() {
    var section = document.querySelector(".home-section");
    if (!section) return;
    var top = section.getBoundingClientRect().top + window.pageYOffset - 78;
    window.scrollTo({ top: Math.max(top, 0), behavior: "smooth" });
  }

  function paginateContent(html, maxChars, chapterMinChars) {
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    var nodes = Array.prototype.slice.call(tpl.content.childNodes);
    var pages = [];
    var cur = [];
    var curLen = 0;
    function pushPage() {
      if (cur.length) {
        pages.push(cur.join(""));
        cur = [];
        curLen = 0;
      }
    }
    nodes.forEach(function (node) {
      if (node.nodeType === 3) {
        var text = node.textContent.trim();
        if (!text) return;
        var p = document.createElement("p");
        p.textContent = text;
        node = p;
      }
      if (node.nodeType !== 1) return;
      var tag = node.tagName.toLowerCase();
      if (tag === "script" || tag === "style") return;
      var textLen = (node.textContent || "").replace(/\s/g, "").length;
      if (tag === "h2") {
        if (cur.length && curLen >= chapterMinChars) pushPage();
        cur.push(node.outerHTML);
        curLen += textLen;
        return;
      }
      if (tag === "hr" && !cur.length) return;
      if (cur.length && curLen > 0 && curLen + textLen > maxChars) pushPage();
      cur.push(node.outerHTML);
      curLen += textLen;
    });
    pushPage();
    if (!pages.length) pages.push(html);
    return pages;
  }

  function renderDetailPagination() {
    var el = document.getElementById("detailPagination");
    if (!el) return;
    if (detailPages.length <= 1) {
      el.innerHTML = "";
      return;
    }
    var current = detailPage + 1;
    var nums = paginationNumbers(detailPages.length, current);
    var html = '<button type="button" class="page-btn" data-act="detail-page" data-page="' + (current - 1) + '"' + (current <= 1 ? ' disabled' : '') + '>上一页</button>';
    nums.forEach(function (n) {
      if (n === "...") {
        html += '<span class="page-ellipsis">…</span>';
      } else {
        html += '<button type="button" class="page-btn' + (n === current ? ' is-active' : '') + '" data-act="detail-page" data-page="' + n + '"' + (n === current ? ' aria-current="page"' : '') + '>' + n + '</button>';
      }
    });
    html += '<button type="button" class="page-btn" data-act="detail-page" data-page="' + (current + 1) + '"' + (current >= detailPages.length ? ' disabled' : '') + '>下一页</button>';
    html += '<span class="detail-pager-info">正文第 ' + current + ' / ' + detailPages.length + ' 页</span>';
    el.innerHTML = html;
  }

  function renderDetailPage() {
    var box = document.getElementById("postContent");
    if (!box) return;
    if (!detailPages.length) {
      box.innerHTML = '<p class="content-loading">正在加载正文…</p>';
      renderDetailPagination();
      return;
    }
    if (detailPage < 0) detailPage = 0;
    if (detailPage >= detailPages.length) detailPage = detailPages.length - 1;
    box.innerHTML = detailPages[detailPage];
    renderDetailPagination();
  }

  function scrollToDetailContent() {
    var el = document.getElementById("postContent");
    if (!el) return;
    var top = el.getBoundingClientRect().top + window.pageYOffset - 84;
    window.scrollTo({ top: Math.max(top, 0), behavior: "smooth" });
  }

  function renderPostList() {
    var listEl = document.getElementById("postList");
    if (!listEl) return;
    var list = filterPosts(ui.query, ui.category);
    var totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (ui.page > totalPages) ui.page = totalPages;
    if (ui.page < 1) ui.page = 1;
    var start = (ui.page - 1) * PAGE_SIZE;
    var pageList = list.slice(start, start + PAGE_SIZE);
    var hint = document.getElementById("resultHint");
    if (hint) {
      hint.textContent = list.length + " 条内容" + ((ui.query || ui.category) ? " · 筛选结果" : "") + " · 第 " + ui.page + " / " + totalPages + " 页";
    }
    if (!list.length) {
      var emptyTitle = ui.query ? "没有找到相关内容" : (esc(ui.category) + "暂无内容");
      var emptyDesc = ui.query ? "换个关键词，或清空搜索再试试。" : "还没有发布" + esc(ui.category) + "内容。";
      var clearBtn = ui.query ? '<button type="button" class="btn btn-primary" data-act="clear-filter">清空搜索</button>' : "";
      listEl.innerHTML = '<div class="empty-state"><strong>' + emptyTitle + '</strong><p>' + emptyDesc + '</p>' + clearBtn + '</div>';
      renderPagination(1);
      return;
    }
    var showFeatured = ui.page === 1 && !ui.query;
    listEl.innerHTML = pageList.map(function (p, i) {
      return renderItemCard(p, showFeatured && i === 0 && p.type === "fiction");
    }).join("");
    renderPagination(totalPages);
  }

  function syncCategoryPills() {
    document.querySelectorAll(".tag-pill").forEach(function (btn) {
      btn.classList.toggle("is-active", (btn.getAttribute("data-cat") || "") === ui.category);
    });
  }

  function renderHome() {
    if (!ITEMS.length) {
      app.innerHTML = '<div class="empty-state"><strong>文章数据加载失败</strong><p>请确认 assets/fiction-index.js 与 assets/chat-feed.js 已正确引入。</p></div>';
      document.title = "小鹿笔记 · 小小说与闲聊";
      window.scrollTo(0, 0);
      return;
    }
    if (CATEGORIES.indexOf(ui.category) < 0) ui.category = CATEGORIES[0];
    app.innerHTML =
      '<section class="hero">' +
        '<div class="hero-top">' +
          '<div class="hero-copy">' +
            '<span class="eyebrow">SHORT STORIES &amp; NOTES</span>' +
            '<h1>把每一次想象与日常，写下来</h1>' +
            '<p>小小说与闲聊：把宏大的问题写成可以读完的故事，也把日常片刻写成随手可记的说说。</p>' +
          '</div>' +
          '<div class="hero-stats">' +
            '<div class="hero-stat hero-days">' +
              '<span class="hero-days-label">网站已运行</span>' +
              '<b data-stat="days">' + getRunningDays() + '</b>' +
              '<span class="hero-days-unit">天</span>' +
              '<small>自 2027.01.01 起</small>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="search-box">' + ICONS.search +
          '<input id="searchInput" type="search" placeholder="搜索小小说标题、摘要或闲聊内容…" value="' + esc(ui.query) + '" aria-label="搜索内容">' +
        '</div>' +
      '</section>' +
      '<section class="home-section">' +
        '<div class="section-head">' +
          '<div><h2>最新内容</h2><p class="section-desc">点击小小说卡片阅读全文，闲聊以说说形式直接展示</p></div>' +
          '<span class="section-sub" id="resultHint"></span>' +
        '</div>' +
        '<div class="tag-filter" aria-label="分类筛选">' +
          CATEGORIES.map(function (c) {
            return '<button type="button" class="tag-pill' + (ui.category === c ? " is-active" : "") + '" data-act="cat" data-cat="' + esc(c) + '">' + esc(c) + '（' + countByCategory(c) + '）</button>';
          }).join("") +
        '</div>' +
        '<div class="post-grid" id="postList"></div>' +
        '<nav class="pagination" id="pagination" aria-label="分页导航"></nav>' +
      '</section>';
    var searchInput = document.getElementById("searchInput");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        ui.query = searchInput.value;
        ui.page = 1;
        renderPostList();
      });
    }
    renderPostList();
    document.title = "小鹿笔记 · 小小说与闲聊";
    window.scrollTo(0, 0);
  }

  function renderPost(id) {
    var p = POST_MAP[id];
    if (p && p.type === "chat") {
      location.hash = "#/chat/" + id;
      return;
    }
    if (!p) {
      app.innerHTML = '<div class="empty-state"><strong>文章不存在</strong><p>可能链接有误，或文章已被移动。</p><a class="btn btn-primary" href="#/">返回首页</a></div>';
      document.title = "文章不存在 · 小鹿笔记";
      window.scrollTo(0, 0);
      return;
    }
    var tags = ['<span class="tag-chip">#' + esc(p.category) + '</span>'];
    (p.tags || []).forEach(function (t) {
      if (t !== p.category) tags.push('<span class="tag-chip">#' + esc(t) + '</span>');
    });
    detailPages = [];
    detailPage = 0;
    app.innerHTML =
      '<a class="back-link" href="#/">' + ICONS.arrowLeft + '<span>返回文章列表</span></a>' +
      '<article class="post-detail">' +
        '<div class="detail-meta">' +
          tags.join("") +
          '<span class="detail-date">' + esc(p.date) + '</span>' +
        '</div>' +
        '<h1 class="detail-title">' + esc(p.title) + '</h1>' +
        '<p class="detail-excerpt">' + esc(p.excerpt) + '</p>' +
        '<div class="detail-byline">' +
          '<span class="avatar">' + esc(p.author.slice(0, 1)) + '</span>' +
          '<span class="author-name">' + esc(p.author) + '</span>' +
          '<span class="dot">·</span><span>' + esc(p.date) + '</span>' +
          '<span class="dot">·</span><span>' + p.readMinutes + ' 分钟阅读</span>' +
        '</div>' +
        '<div class="detail-cover-wrap">' + renderCover(p, true) + '</div>' +
        '<div class="post-content" id="postContent"><p class="content-loading">正在加载正文…</p></div>' +
        '<nav class="pagination detail-pagination" id="detailPagination" aria-label="正文分页"></nav>' +
        '<div class="detail-actions">' + renderActions(p) + '</div>' +
      '</article>';
    document.title = p.title + " · 小鹿笔记";
    window.scrollTo(0, 0);
    loadPostContent(id, function (err, html) {
      if (!(currentRoute.name === "post" && currentRoute.id === id)) return;
      var box = document.getElementById("postContent");
      if (!box) return;
      if (err) {
        detailPages = [];
        detailPage = 0;
        box.innerHTML = '<p class="content-error">正文加载失败，请检查 fiction/' + esc(id) + '.js 是否存在。</p>';
        renderDetailPagination();
      } else {
        detailPages = paginateContent(html, DETAIL_PAGE_MAX_CHARS, DETAIL_CHAPTER_MIN_CHARS);
        detailPage = 0;
        renderDetailPage();
      }
    });
  }

  function openChat(id) {
    var target = POST_MAP[id];
    if (!target || target.type !== "chat") {
      toast("内容不存在或已删除");
      renderHome();
      return;
    }
    ui.query = "";
    ui.category = "闲聊";
    ui.page = 1;
    var chatList = ITEMS.filter(function (x) { return x.category === "闲聊"; });
    for (var i = 0; i < chatList.length; i++) {
      if (chatList[i].id === id) {
        ui.page = Math.floor(i / PAGE_SIZE) + 1;
        break;
      }
    }
    renderHome();
    setTimeout(function () {
      var el = document.getElementById("chat-" + id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 90);
  }

  function renderFavorites() {
    var items = ITEMS.filter(function (p) { return !!state.favorites[p.id]; });
    var content = '<a class="back-link" href="#/">' + ICONS.arrowLeft + '<span>返回内容列表</span></a>' +
      '<div class="page-head"><span class="eyebrow">FAVORITES</span><h1>我的收藏夹</h1><p>收藏过的小小说与闲聊会保存在当前浏览器，方便随时回来重看。</p></div>';
    if (!items.length) {
      content += '<div class="empty-state"><strong>收藏夹还是空的</strong><p>在内容卡片或详情页点击“收藏”，就会出现在这里。</p><a class="btn btn-primary" href="#/">去看看内容</a></div>';
    } else {
      content += '<div class="post-grid">' + items.map(function (item) { return renderItemCard(item, false); }).join("") + '</div>';
    }
    app.innerHTML = content;
    document.title = "我的收藏 · 小鹿笔记";
    window.scrollTo(0, 0);
  }

  function renderAbout() {
    app.innerHTML =
      '<a class="back-link" href="#/">' + ICONS.arrowLeft + '<span>返回内容列表</span></a>' +
      '<div class="page-head"><span class="eyebrow">ABOUT</span><h1>关于小鹿笔记</h1><p>一个收录原创小小说、闲聊与学习笔记的个人博客。</p></div>' +
      '<div class="about-grid">' +
        '<section class="about-card"><h2>关于本站</h2>' +
          '<p>本站内容分为「小小说」与「闲聊」两类，分开存储：小小说包含标题与摘要，点开后按需加载正文；闲聊采用说说式信息流，不需要标题和摘要，直接展示正文内容。</p>' +
          '<p>刷题练习入口在页面最下方的「友情链接」中，点击「徽自考刷题」即可进入离线刷题页面。</p>' +
        '</section>' +
        '<section class="about-card"><h2>加载与互动说明</h2>' +
          '<p>本站是纯静态页面，不依赖服务器与后端接口。首页只加载文章索引，点开小小说时再按需加载正文，节省流量；收藏记录保存在当前浏览器中。</p>' +
          '<p>点赞与评论不展示，避免让不同访客误以为在看同一份数据。转发会优先调起系统分享，不支持时会自动复制内容链接。</p>' +
        '</section>' +
        '<section class="about-card"><h2>免责声明</h2>' +
          '<p>本站虚构内容为原创作品，其中涉及的数学、物理设定仅为文学想象，不代表科学结论；闲聊与学习笔记仅供参考，请以官方教材、考试大纲和考试院发布的信息为准。</p>' +
          '<p>友情链接中的「徽自考刷题」题目由 AI 辅助生成并整理，属于模拟练习，并非官方真题。</p>' +
        '</section>' +
      '</div>';
    document.title = "关于 · 小鹿笔记";
    window.scrollTo(0, 0);
  }

  function syncNav(route) {
    var navKey = (route.name === "post" || route.name === "chat") ? "home" : route.name;
    document.querySelectorAll("#mainNav a").forEach(function (a) {
      var on = a.getAttribute("data-nav") === navKey;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function parseRoute() {
    var raw = location.hash ? location.hash.slice(1) : "";
    if (raw.indexOf("/post/") === 0) {
      var parts = raw.slice(6).split("#");
      var id = "";
      try { id = decodeURIComponent(parts[0] || ""); } catch (e) { id = parts[0] || ""; }
      return { name: "post", id: id };
    }
    if (raw.indexOf("/chat/") === 0) {
      var cparts = raw.slice(6).split("#");
      var cid = "";
      try { cid = decodeURIComponent(cparts[0] || ""); } catch (e) { cid = cparts[0] || ""; }
      return { name: "chat", id: cid };
    }
    if (raw === "/favorites") return { name: "favorites" };
    if (raw === "/about") return { name: "about" };
    return { name: "home" };
  }

  function onRoute() {
    var route = parseRoute();
    currentRoute = route;
    syncNav(route);
    if (route.name === "post") renderPost(route.id);
    else if (route.name === "chat") openChat(route.id);
    else if (route.name === "favorites") renderFavorites();
    else if (route.name === "about") renderAbout();
    else renderHome();
    updateSiteStats();
  }

  function toggleFav(id) {
    if (!POST_MAP[id]) return;
    var on = !state.favorites[id];
    if (on) state.favorites[id] = true;
    else delete state.favorites[id];
    saveState();
    updateSiteStats();
    if (currentRoute.name === "favorites") {
      renderFavorites();
    } else {
      updateActionUI(id);
    }
    toast(on ? "已加入收藏夹" : "已取消收藏");
  }

  function legacyCopy(text, cb) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) cb();
      else toast("复制失败，请手动复制地址栏链接");
    } catch (e) {
      toast("复制失败，请手动复制地址栏链接");
    }
  }

  function sharePost(id) {
    var p = POST_MAP[id];
    if (!p) return;
    var url;
    var shareData;
    if (p.type === "chat") {
      url = location.href.split("#")[0] + "#/chat/" + id;
      shareData = { title: "小鹿笔记 · 闲聊", text: p.text.slice(0, 200), url: url };
    } else {
      url = location.href.split("#")[0] + "#/post/" + id;
      shareData = { title: p.title + " · 小鹿笔记", text: p.excerpt, url: url };
    }
    function copyFallback() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          toast("链接已复制，快分享给朋友吧");
        }).catch(function () {
          legacyCopy(url, function () { toast("链接已复制，快分享给朋友吧"); });
        });
      } else {
        legacyCopy(url, function () { toast("链接已复制，快分享给朋友吧"); });
      }
    }
    if (navigator.share) {
      navigator.share(shareData).then(function () {
        toast("已转发");
      }).catch(function (err) {
        if (err && err.name === "AbortError") return;
        copyFallback();
      });
    } else {
      copyFallback();
    }
  }

  function updateThemeButton() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    var btn = document.getElementById("themeToggle");
    if (btn) {
      btn.innerHTML = dark ? ICONS.sun : ICONS.moon;
      btn.setAttribute("aria-label", dark ? "切换到浅色模式" : "切换到深色模式");
      btn.setAttribute("title", dark ? "切换到浅色模式" : "切换到深色模式");
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0a1418" : "#0f766e");
  }

  function toggleTheme() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    var next = dark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    updateThemeButton();
    toast(next === "dark" ? "已切换到深色模式" : "已切换到浅色模式");
  }

  document.addEventListener("click", function (e) {
    var target = e.target && e.target.closest ? e.target.closest("[data-act]") : null;
    if (!target || target.disabled) return;
    var act = target.getAttribute("data-act");
    var id = target.getAttribute("data-id");
    if (act === "fav") {
      e.preventDefault();
      toggleFav(id);
    } else if (act === "share") {
      e.preventDefault();
      sharePost(id);
    } else if (act === "cat") {
      ui.category = target.getAttribute("data-cat") || "";
      ui.page = 1;
      syncCategoryPills();
      renderPostList();
      scrollToList();
    } else if (act === "page") {
      var n = Number(target.getAttribute("data-page"));
      if (n >= 1) {
        ui.page = n;
        renderPostList();
        scrollToList();
      }
    } else if (act === "detail-page") {
      var dp = Number(target.getAttribute("data-page"));
      if (dp >= 1 && dp <= detailPages.length) {
        detailPage = dp - 1;
        renderDetailPage();
        scrollToDetailContent();
      }
    } else if (act === "clear-filter") {
      ui.query = "";
      if (CATEGORIES.indexOf(ui.category) < 0) ui.category = CATEGORIES[0];
      ui.page = 1;
      var searchInput = document.getElementById("searchInput");
      if (searchInput) searchInput.value = "";
      syncCategoryPills();
      renderPostList();
    }
  });

  var themeBtn = document.getElementById("themeToggle");
  if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  updateThemeButton();
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) updateRunningDays();
  });
  scheduleDaysRefresh();
  window.addEventListener("hashchange", onRoute);
  onRoute();
})();
