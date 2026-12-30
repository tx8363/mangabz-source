/**
 * Mangabz 漫画源（适用于 Venera / Venera-Next）
 *
 * 导入方式：
 *   Venera / Venera-Next：设置 -> 漫画源 -> 添加来源（或从文件导入）-> 选择 mangabz.js
 *   也可把本文件放到自己的仓库，用 index.json 作为“源仓库地址”导入
 *
 * 功能：搜索、探索（人气/更新/完结）、分类筛选、详情、完整章节目录、章节图片
 */
class Mangabz extends ComicSource {
  name = "Mangabz";
  key = "mangabz";
  version = "1.0.1";
  minAppVersion = "1.4.0";
  url = "";

  base = "https://www.mangabz.com";
  ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

  headers(referer, ajax) {
    const h = {
      "User-Agent": this.ua,
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Cookie": "mangabz_lang=2",
      "Referer": referer || (this.base + "/"),
      "cache-time": "no"
    };
    if (ajax) h["X-Requested-With"] = "XMLHttpRequest";
    return h;
  }

  async request(path, referer, ajax) {
    const res = await Network.get(this.base + path, this.headers(referer, ajax));
    return { status: res.status, body: typeof res.body === "string" ? res.body : "" };
  }

  async get(path, referer, ajax) {
    const res = await this.request(path, referer, ajax);
    if (res.status !== 200) throw new Error("Mangabz 请求失败：HTTP " + res.status);
    if (!res.body) throw new Error("Mangabz 返回空响应");
    return res.body;
  }

  abs(url) {
    const u = String(url || "").trim();
    if (/^https?:\/\//i.test(u)) return u;
    if (u.indexOf("//") === 0) return "https:" + u;
    if (u.indexOf("/") === 0) return this.base + u;
    return u;
  }

  clean(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  parseId(href) {
    const m = String(href || "").match(/\/(\d+)bz\/?/i);
    return m ? m[1] : null;
  }

  parseList(html) {
    const doc = new HtmlDocument(html);
    try {
      const comics = [];
      const seen = {};
      for (const item of doc.querySelectorAll(".mh-list .mh-item")) {
        const link = item.querySelector(".title a") || item.querySelector("a");
        if (!link) continue;
        const id = this.parseId(link.attributes["href"]);
        if (!id || seen[id]) continue;
        seen[id] = true;
        const title = this.clean(link.text) || this.clean(link.attributes["title"]);
        const img = item.querySelector("img");
        let cover = "";
        if (img) cover = this.abs(img.attributes["data-src"] || img.attributes["src"] || "");
        const chapterEl = item.querySelector(".chapter a");
        const subtitle = chapterEl ? this.clean(chapterEl.text) : "";
        comics.push(new Comic({ id: id, title: title, cover: cover, subtitle: subtitle }));
      }
      const pager = doc.querySelector(".page-pagination");
      let hasNext = false;
      let maxNum = 1;
      if (pager) {
        for (const a of pager.querySelectorAll("a")) {
          const txt = this.clean(a.text);
          const idx = parseInt(a.attributes["data-index"] || "", 10);
          if (!isNaN(idx) && idx > maxNum) maxNum = idx;
          const href = a.attributes["href"] || "";
          let m = href.match(/[?&]page=(\d+)/);
          if (!m) m = href.match(/-p(\d+)\//);
          if (m) {
            const n = parseInt(m[1], 10);
            if (n > maxNum) maxNum = n;
          }
          if (txt === ">" || txt === "»" || txt === "下一页" || txt === "下一頁") hasNext = true;
        }
      }
      return { comics: comics, hasNext: hasNext, maxNum: maxNum };
    } finally {
      doc.dispose();
    }
  }

  async loadList(path, page) {
    const res = await this.request(path);
    if (res.status === 404) return { comics: [], maxPage: page };
    if (res.status !== 200) throw new Error("Mangabz 请求失败：HTTP " + res.status);
    if (!res.body) throw new Error("Mangabz 返回空响应");
    const parsed = this.parseList(res.body);
    if (parsed.comics.length === 0) return { comics: [], maxPage: page };
    const hasNext = parsed.hasNext || parsed.maxNum > page;
    return { comics: parsed.comics, maxPage: hasNext ? page + 1 : page };
  }

  explore = [
    {
      title: "Mangabz 人气",
      type: "multiPageComicList",
      load: async (page) => this.loadList("/manga-list-0-0-10-p" + (page || 1) + "/", page || 1)
    },
    {
      title: "Mangabz 更新",
      type: "multiPageComicList",
      load: async (page) => this.loadList("/manga-list-0-0-2-p" + (page || 1) + "/", page || 1)
    },
    {
      title: "Mangabz 完结",
      type: "multiPageComicList",
      load: async (page) => this.loadList("/manga-list-0-2-10-p" + (page || 1) + "/", page || 1)
    }
  ];

  category = {
    title: "Mangabz 分类",
    parts: [{
      name: "题材",
      type: "fixed",
      categories: [
        { label: "全部", target: { page: "category", attributes: { category: "全部", param: "0" } } },
        { label: "热血", target: { page: "category", attributes: { category: "热血", param: "31" } } },
        { label: "恋爱", target: { page: "category", attributes: { category: "恋爱", param: "26" } } },
        { label: "校园", target: { page: "category", attributes: { category: "校园", param: "1" } } },
        { label: "冒险", target: { page: "category", attributes: { category: "冒险", param: "2" } } },
        { label: "科幻", target: { page: "category", attributes: { category: "科幻", param: "25" } } },
        { label: "生活", target: { page: "category", attributes: { category: "生活", param: "11" } } },
        { label: "悬疑", target: { page: "category", attributes: { category: "悬疑", param: "17" } } },
        { label: "魔法", target: { page: "category", attributes: { category: "魔法", param: "15" } } },
        { label: "运动", target: { page: "category", attributes: { category: "运动", param: "34" } } }
      ]
    }],
    enableRankingPage: false
  };

  categoryComics = {
    optionList: [
      { label: "状态", options: ["0-全部", "1-连载中", "2-完结"] },
      { label: "排序", options: ["10-人气", "2-更新时间"] }
    ],
    load: async (category, param, options, page) => {
      const genre = /^\d+$/.test(String(param)) ? String(param) : "0";
      const status = (options && options[0]) || "0";
      const sort = (options && options[1]) || "10";
      const p = page || 1;
      return this.loadList("/manga-list-" + genre + "-" + status + "-" + sort + "-p" + p + "/", p);
    }
  };

  search = {
    optionList: [],
    load: async (keyword, options, page) => {
      const kw = String(keyword || "").trim();
      const p = page || 1;
      if (!kw) return { comics: [], maxPage: 1 };
      const res = await this.request("/search?title=" + encodeURIComponent(kw) + "&page=" + p);
      if (res.status === 404) return { comics: [], maxPage: p };
      if (res.status !== 200) throw new Error("Mangabz 请求失败：HTTP " + res.status);
      const parsed = this.parseList(res.body);
      if (parsed.comics.length === 0) return { comics: [], maxPage: p };
      const hasNext = parsed.hasNext || parsed.maxNum > p;
      return { comics: parsed.comics, maxPage: hasNext ? p + 1 : p };
    }
  };

  async loadInfo(id) {
    const comicId = String(id).replace(/[^0-9]/g, "");
    if (!comicId) throw new Error("无效漫画ID");
    const html = await this.get("/" + comicId + "bz/");
    const doc = new HtmlDocument(html);
    try {
      const titleEl = doc.querySelector(".detail-info-title");
      const coverEl = doc.querySelector(".detail-info-cover");
      const title = this.clean(titleEl ? titleEl.text : "");
      const cover = coverEl ? this.abs(coverEl.attributes["src"] || "") : "";
      if (!title) throw new Error("未找到漫画详情，网站结构可能已变化");

      const authors = [];
      for (const a of doc.querySelectorAll(".detail-info-tip a")) {
        const t = this.clean(a.text);
        if (t) authors.push(t);
      }
      const tipEl = doc.querySelector(".detail-info-tip");
      const tipText = tipEl ? this.clean(tipEl.text) : "";
      const statusM = tipText.match(/(?:狀態|状态)[：:]\s*([^\s]+)/);
      const status = statusM ? statusM[1] : "";
      const genres = [];
      for (const item of doc.querySelectorAll(".detail-info-tip .item")) {
        const t = this.clean(item.text);
        if (t) genres.push(t);
      }

      const descEl = doc.querySelector(".detail-info-content");
      let description = descEl ? descEl.text : "";
      description = description.replace(/\[\+?展开\]|\[-?折叠\]|\[\+?展開\]|\[-?折疊\]/g, "").trim();

      const chapters = new Map();
      const raw = [];
      for (const a of doc.querySelectorAll("#chapterlistload a")) {
        const m = String(a.attributes["href"] || "").match(/\/m(\d+)\/?/i);
        if (!m) continue;
        const cid = m[1];
        let name = this.clean(a.text).replace(/[（(]\s*\d+\s*P\s*[）)]$/i, "").trim();
        if (!name) name = cid;
        if (raw.some(x => x.id === cid)) continue;
        raw.push({ id: cid, name: name });
      }
      raw.reverse();
      for (const c of raw) chapters.set(c.id, c.name);

      const tags = {};
      if (authors.length) tags["作者"] = authors;
      if (status) tags["状态"] = [status];
      if (genres.length) tags["题材"] = genres;

      return new ComicDetails({
        title: title,
        cover: cover,
        description: description,
        tags: tags,
        chapters: chapters
      });
    } finally {
      doc.dispose();
    }
  }

  readQuoted(code, start) {
    const quote = code[start];
    if (quote !== "\"" && quote !== "'") throw new Error("图片接口字符串格式异常");
    let out = "";
    for (let i = start + 1; i < code.length; i++) {
      const ch = code[i];
      if (ch === quote) return { value: out, end: i + 1 };
      if (ch !== "\\") { out += ch; continue; }
      const n = code[++i];
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "t") out += "\t";
      else if (n === "u") { out += String.fromCharCode(parseInt(code.substring(i + 1, i + 5), 16)); i += 4; }
      else if (n === "x") { out += String.fromCharCode(parseInt(code.substring(i + 1, i + 3), 16)); i += 2; }
      else if (n === "\n") { /* 续行 */ }
      else out += n;
    }
    throw new Error("图片接口字符串不完整");
  }

  unpack(code) {
    if (!/eval\s*\(\s*function\s*\(p,a,c,k,e,d\)/.test(code)) return code;
    const marker = /return\s+p\s*;?\s*}\s*\(\s*/.exec(code);
    if (!marker) throw new Error("无法解析图片接口封装");
    const payload = this.readQuoted(code, marker.index + marker[0].length);
    const nums = /^\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*/.exec(code.substring(payload.end));
    if (!nums) throw new Error("图片接口字典格式异常");
    const base = parseInt(nums[1], 10);
    const count = parseInt(nums[2], 10);
    const dict = this.readQuoted(code, payload.end + nums[0].length).value.split("|");
    const words = {};
    for (let n = 0; n < count; n++) {
      if (!dict[n]) continue;
      let word = "";
      let v = n;
      do {
        const d = v % base;
        word = (d > 35 ? String.fromCharCode(d + 29) : d.toString(36)) + word;
        v = Math.floor(v / base);
      } while (v > 0);
      words[word] = dict[n];
    }
    return payload.value.replace(/\b\w+\b/g, (w) => words[w] || w);
  }

  parseImageData(body, cid) {
    const code = this.unpack(body);
    const cidM = code.match(/\bcid\s*=\s*(\d+)/);
    if (cidM && cidM[1] !== String(cid)) throw new Error("图片接口返回了其他章节");
    const urls = [];
    const pixM = code.match(/\bpix\s*=\s*"([^"]+)"/);
    const arrM = code.match(/\bpvalue\s*=\s*\[([\s\S]*?)\]/);
    if (pixM && arrM) {
      const suffixM = code.match(/pvalue\[i\]\s*=\s*pix\s*\+\s*pvalue\[i\]\s*\+\s*(?:"([^"]*)"|'([^']*)')/);
      const suffix = suffixM ? (suffixM[1] !== undefined ? suffixM[1] : suffixM[2]) : "";
      const re = /"([^"]+)"|'([^']+)'/g;
      let m;
      while ((m = re.exec(arrM[1])) !== null) {
        const p = m[1] !== undefined ? m[1] : m[2];
        urls.push(pixM[1] + p + suffix);
      }
      if (urls.length) return urls;
    }
    const dM = code.match(/\bvar\s+d\s*=\s*\[([\s\S]*?)\]/);
    if (dM) {
      const re = /"([^"]+)"|'([^']+)'/g;
      let m;
      while ((m = re.exec(dM[1])) !== null) urls.push(m[1] !== undefined ? m[1] : m[2]);
    }
    if (!urls.length) throw new Error("图片接口未返回图片地址");
    return urls;
  }

  async fetchImagePage(cid, mid, dtQ, sign, page, chapterUrl) {
    const api = "/m" + cid + "/chapterimage.ashx?cid=" + cid + "&page=" + page +
      "&key=&_cid=" + cid + "&_mid=" + mid + "&_dt=" + dtQ + "&_sign=" + sign;
    const body = await this.get(api, chapterUrl, true);
    return this.parseImageData(body, cid);
  }

  async loadEp(comicId, epId) {
    const mid = String(comicId).replace(/[^0-9]/g, "");
    const cid = String(epId).replace(/[^0-9]/g, "");
    if (!cid) throw new Error("无效章节ID");
    const chapterUrl = this.base + "/m" + cid + "/";
    const referer = mid ? this.base + "/" + mid + "bz/" : this.base + "/";
    const html = await this.get("/m" + cid + "/", referer);
    const pick = (re) => { const m = html.match(re); return m ? m[1] : ""; };
    const pageCid = pick(/MANGABZ_CID\s*=\s*(\d+)/);
    const pageMid = pick(/COMIC_MID\s*=\s*(\d+)/) || pick(/MANGABZ_MID\s*=\s*(\d+)/);
    const dt = pick(/MANGABZ_VIEWSIGN_DT\s*=\s*"([^"]+)"/);
    const sign = pick(/MANGABZ_VIEWSIGN\s*=\s*"([^"]+)"/);
    const count = parseInt(pick(/MANGABZ_IMAGE_COUNT\s*=\s*(\d+)/), 10) || 0;
    if (!pageCid || !pageMid || !dt || !sign) throw new Error("阅读页签名信息缺失，请重试");
    if (count < 1) throw new Error("该章节没有可阅读的图片");
    const dtQ = dt.replace(/ /g, "+").replace(/:/g, "%3A");
    const images = new Array(count);
    for (let start = 1; start <= count; start += 8) {
      const reqs = [];
      for (let p = start; p <= count && reqs.length < 4; p += 2) reqs.push(p);
      const parts = await Promise.all(reqs.map((p) => this.fetchImagePage(pageCid, pageMid, dtQ, sign, p, chapterUrl)));
      for (let i = 0; i < reqs.length; i++) {
        const urls = parts[i];
        for (let k = 0; k < urls.length; k++) {
          const idx = reqs[i] + k - 1;
          if (idx < count) images[idx] = urls[k];
        }
      }
    }
    for (let i = 0; i < count; i++) {
      if (!images[i]) {
        const urls = await this.fetchImagePage(pageCid, pageMid, dtQ, sign, i + 1, chapterUrl);
        if (urls[0]) images[i] = urls[0];
      }
    }
    for (let i = 0; i < count; i++) {
      if (!images[i]) throw new Error("第 " + (i + 1) + " 页图片缺失，请重试");
    }
    return { images: images };
  }

  comic = {
    loadInfo: async (id) => this.loadInfo(id),
    loadEp: async (comicId, epId) => this.loadEp(comicId, epId),
    onImageLoad: (url, comicId, epId) => ({
      headers: {
        "User-Agent": this.ua,
        "Referer": this.base + "/",
        "Cookie": "mangabz_lang=2"
      }
    }),
    onThumbnailLoad: (url) => ({
      headers: {
        "User-Agent": this.ua,
        "Referer": this.base + "/"
      }
    }),
    idMatch: "\\d+bz",
    link: {
      domains: ["mangabz.com", "www.mangabz.com"],
      linkToId: (url) => {
        const m = String(url || "").match(/\/(\d+)bz\/?/i);
        return m ? m[1] : null;
      }
    },
    onClickTag: (namespace, tag) => ({ page: "search", attributes: { text: tag } })
  };
}
// auto-update self-test
