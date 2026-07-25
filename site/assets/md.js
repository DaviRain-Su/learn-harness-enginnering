/** Minimal Markdown → HTML for local learning notes (no network). */
(function (global) {
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function inline(text) {
    let s = escapeHtml(text);
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*\w])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
    s = s.replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>'
    );
    return s;
  }

  function isTableSep(line) {
    return /^\s*\|?[\s:|-]+\|[\s:|-]+\|?\s*$/.test(line);
  }

  function parseTable(lines, start) {
    const rows = [];
    let i = start;
    while (i < lines.length && lines[i].includes("|")) {
      if (isTableSep(lines[i])) {
        i++;
        continue;
      }
      const cells = lines[i]
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      rows.push(cells);
      i++;
    }
    if (rows.length === 0) return { html: "", next: start + 1 };
    const head = rows[0];
    const body = rows.slice(1);
    let html = "<table><thead><tr>";
    head.forEach((c) => {
      html += `<th>${inline(c)}</th>`;
    });
    html += "</tr></thead><tbody>";
    body.forEach((r) => {
      html += "<tr>";
      r.forEach((c) => {
        html += `<td>${inline(c)}</td>`;
      });
      html += "</tr>";
    });
    html += "</tbody></table>";
    return { html, next: i };
  }

  function renderMarkdown(md) {
    if (!md) return "<p class='empty'>（空）</p>";
    const lines = md.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;
    let inUl = false;
    let inOl = false;
    let inBq = false;

    function closeLists() {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
    }
    function closeBq() {
      if (inBq) {
        out.push("</blockquote>");
        inBq = false;
      }
    }

    while (i < lines.length) {
      const line = lines[i];

      if (line.startsWith("```")) {
        closeLists();
        closeBq();
        const lang = line.slice(3).trim();
        i++;
        const buf = [];
        while (i < lines.length && !lines[i].startsWith("```")) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push(
          `<pre><code class="lang-${escapeHtml(lang)}">${escapeHtml(
            buf.join("\n")
          )}</code></pre>`
        );
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        closeLists();
        closeBq();
        const t = parseTable(lines, i);
        out.push(t.html);
        i = t.next;
        continue;
      }

      if (/^\s*---+\s*$/.test(line)) {
        closeLists();
        closeBq();
        out.push("<hr>");
        i++;
        continue;
      }

      const hm = line.match(/^(#{1,4})\s+(.+)$/);
      if (hm) {
        closeLists();
        closeBq();
        const level = hm[1].length;
        out.push(`<h${level}>${inline(hm[2])}</h${level}>`);
        i++;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        closeLists();
        if (!inBq) {
          out.push("<blockquote>");
          inBq = true;
        }
        out.push(`<p>${inline(line.replace(/^\s*>\s?/, ""))}</p>`);
        i++;
        continue;
      } else {
        closeBq();
      }

      const ul = line.match(/^\s*[-*]\s+(.+)$/);
      if (ul) {
        closeBq();
        if (inOl) {
          out.push("</ol>");
          inOl = false;
        }
        if (!inUl) {
          out.push("<ul>");
          inUl = true;
        }
        out.push(`<li>${inline(ul[1])}</li>`);
        i++;
        continue;
      }

      const ol = line.match(/^\s*\d+\.\s+(.+)$/);
      if (ol) {
        closeBq();
        if (inUl) {
          out.push("</ul>");
          inUl = false;
        }
        if (!inOl) {
          out.push("<ol>");
          inOl = true;
        }
        out.push(`<li>${inline(ol[1])}</li>`);
        i++;
        continue;
      }

      if (!line.trim()) {
        closeLists();
        i++;
        continue;
      }

      closeLists();
      out.push(`<p>${inline(line)}</p>`);
      i++;
    }

    closeLists();
    closeBq();
    return out.join("\n");
  }

  global.HE_MD = { renderMarkdown, escapeHtml };
})(window);
