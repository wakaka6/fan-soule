/**
 * Standalone, zero-dependency Markdown-lite & Answer Card helper for Fan Soule.
 * Shared by both the floating pet #answer-card and the center-screen #spotlight-bubble.
 */
(() => {
  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatInline(raw) {
    let s = escHtml(raw);
    // Inline code
    s = s.replace(/`([^`\n]+)`/g, '<code class="ac-code">$1</code>');
    // Bold
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    // Markdown links [label](https://...)
    s = s.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a class="ac-link" href="$2" data-open-url="$2">$1</a>'
    );
    // Bare URLs (not already inside href="...")
    s = s.replace(
      /(^|[\s(（])(https?:\/\/[^\s<>)）]+)/g,
      '$1<a class="ac-link" href="$2" data-open-url="$2">$2</a>'
    );
    return s;
  }

  function renderMarkdownLite(text) {
    const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let inList = false;

    const closeList = () => {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeList();
        continue;
      }
      const hMatch = line.match(/^#{1,3}\s+(.+)$/);
      if (hMatch) {
        closeList();
        out.push(`<div class="ac-heading">${formatInline(hMatch[1])}</div>`);
        continue;
      }
      const ulMatch = line.match(/^(?:[-*•]|\d+[.)、])\s+(.+)$/);
      if (ulMatch) {
        if (!inList) {
          out.push('<ul class="ac-list">');
          inList = true;
        }
        out.push(`<li>${formatInline(ulMatch[1])}</li>`);
        continue;
      }
      closeList();
      out.push(`<p class="ac-p">${formatInline(line)}</p>`);
    }
    closeList();
    return out.join("") || `<p class="ac-p">${escHtml(text)}</p>`;
  }

  function shouldUseAnswerCard(text, toolActions) {
    const clean = String(text || "").trim();
    if (!clean) return false;
    if (clean.length > 52) return true;
    if (clean.includes("\n")) return true;
    if (/(?:^|\n)\s*(?:[-*•]|\d+[.)、])\s+/.test(clean)) return true;
    if (Array.isArray(toolActions)) {
      const richTools = toolActions.some(
        (a) => a && (a.name === "computer" || a.name === "inspect" || a.name === "todo")
      );
      if (richTools && clean.length > 30) return true;
    }
    return false;
  }

  function renderTraceHtml(toolActions) {
    if (!Array.isArray(toolActions) || toolActions.length === 0) return "";
    const items = toolActions
      .map((a, idx) => {
        const icon = a?.ok === false ? "✗" : "✓";
        const label = escHtml(a?.name || "tool");
        const firstLine = escHtml(String(a?.summary || "").split("\n")[0].slice(0, 96));
        return `<div class="ac-trace-row"><span class="ac-trace-idx">${idx + 1}.</span><span class="ac-trace-ok ${a?.ok === false ? "fail" : ""}">${icon}</span><span class="ac-trace-name">${label}</span><span class="ac-trace-text">${firstLine}</span></div>`;
      })
      .join("");
    const names = Array.from(new Set(toolActions.map((a) => a?.name).filter(Boolean))).join(" / ");
    return `<details class="ac-trace"><summary>执行轨迹 · ${toolActions.length} 步 (${escHtml(names)})</summary><div class="ac-trace-list">${items}</div></details>`;
  }

  function bindCardLinks(container) {
    if (!container || container.dataset.acLinksBound) return;
    container.dataset.acLinksBound = "1";
    container.addEventListener("click", (e) => {
      const a = e.target?.closest?.("a[data-open-url]");
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      const url = a.getAttribute("data-open-url");
      if (!url) return;
      void fetch("/open-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      }).catch(() => {});
    });
  }

  async function copyPlainText(text, btnEl) {
    const raw = String(text || "");
    if (!raw) return;
    try {
      await navigator.clipboard.writeText(raw);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = raw;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    if (btnEl) {
      const prev = btnEl.textContent;
      btnEl.textContent = "✓ 已复制";
      setTimeout(() => {
        btnEl.textContent = prev;
      }, 1400);
    }
  }

  window.FanAnswerCard = {
    renderMarkdownLite,
    shouldUseAnswerCard,
    renderTraceHtml,
    bindCardLinks,
    copyPlainText
  };
})();
