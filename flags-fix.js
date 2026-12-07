(() => {
  const flagFiles = {
    "🇿🇦": { file: "za.svg", code: "ZA", name: "South Africa" },
    "🇷🇺": { file: "ru.svg", code: "USSR", name: "USSR" },
    "🇬🇧": { file: "uk.svg", code: "UK", name: "Great Britain" },
    "🇺🇸": { file: "usa.svg", code: "USA", name: "USA" },
    "🇫🇷": { file: "fr.svg", code: "FR", name: "France" }
  };

  const flagPattern = /🇿🇦|🇷🇺|🇬🇧|🇺🇸|🇫🇷/gu;
  const style = document.createElement("style");
  style.textContent = `
    .sa-nation-flag {
      display: inline-block;
      width: 21px;
      height: 14px;
      object-fit: cover;
      vertical-align: -2px;
      border-radius: 2px;
      box-shadow: 0 0 0 1px rgba(255,255,255,.24);
      margin-right: 4px;
    }
  `;
  document.head.appendChild(style);

  function convertTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.nodeValue) return;
    if (node.parentElement && node.parentElement.closest("script, style, textarea")) return;

    const source = node.nodeValue;
    const matches = [...source.matchAll(flagPattern)];
    if (!matches.length) return;

    const fragment = document.createDocumentFragment();
    let last = 0;
    const insideSelect = !!(node.parentElement && node.parentElement.closest("select"));

    for (const match of matches) {
      const index = match.index;
      const flag = flagFiles[match[0]];
      if (index > last) fragment.append(document.createTextNode(source.slice(last, index)));

      if (insideSelect) {
        fragment.append(document.createTextNode(flag.code));
      } else {
        const img = document.createElement("img");
        img.className = "sa-nation-flag";
        img.src = "/SA-tank-battle-Game/assets/flags/" + flag.file;
        img.alt = flag.name + " flag";
        img.draggable = false;
        fragment.append(img);
      }

      last = index + match[0].length;
    }

    if (last < source.length) fragment.append(document.createTextNode(source.slice(last)));
    node.replaceWith(fragment);
  }

  function scan(node) {
    if (!node) return;
    if (node.nodeType === Node.TEXT_NODE) {
      convertTextNode(node);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (node.nodeType === Node.ELEMENT_NODE && node.matches("script, style, textarea")) return;

    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let current;
    while ((current = walker.nextNode())) textNodes.push(current);
    textNodes.forEach(convertTextNode);
  }

  scan(document.body);

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "characterData") {
        convertTextNode(record.target);
      } else {
        record.addedNodes.forEach(scan);
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
})();