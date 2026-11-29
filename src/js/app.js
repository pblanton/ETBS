import chapterTree from './content/chapters.generated.js';
import resources from './content/resources.generated.js';

const toc = document.getElementById('toc');
const library = document.getElementById('library');
const content = document.getElementById('content');
const navToggle = document.getElementById('nav-toggle');
const appBody = document.querySelector('.app-body');

function closeMobileNav() {
  if (window.innerWidth <= 768) {
    appBody.classList.remove('nav-open');
  }
}

// --- Chapters (Content/Chapters/) ------------------------------------------

// Flat lookup of every page/group by id, and each id's parent id (null at
// the top level), built once from the generated tree so the router can
// resolve a hash straight to a node and walk its ancestor chain.
const chapterIndex = new Map();
const chapterParent = new Map();
// DOM <details> element for each group id, so the router can expand it.
const groupDetailsById = new Map();
let activeChapterId = null;
// Set just before navigating as a result of the user collapsing a group,
// so the router's expand-on-navigate step doesn't immediately re-open the
// very group they just closed.
let suppressExpandForId = null;

(function indexChapters(nodes, parentId) {
  nodes.forEach((node) => {
    chapterIndex.set(node.id, node);
    chapterParent.set(node.id, parentId);
    if (node.type === 'group') {
      indexChapters(node.children, node.id);
    }
  });
}(chapterTree, null));

function navigateToChapter(id) {
  if (decodeHash(window.location.hash.slice(1)) === id) {
    // Hash is already at this id (e.g. re-clicking the active group), so
    // setting it again wouldn't fire hashchange — render directly instead.
    renderChapter(id);
  } else {
    window.location.hash = id;
  }
}

function buildChapterList(nodes) {
  const list = document.createElement('ul');
  nodes.forEach((node) => {
    const item = document.createElement('li');
    if (node.type === 'group') {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = node.title;
      summary.dataset.chapterId = node.id;
      groupDetailsById.set(node.id, details);

      summary.addEventListener('click', (event) => {
        event.preventDefault();
        if (details.open) {
          details.open = false;
          const insideCollapsed = activeChapterId === node.id
            || (activeChapterId && activeChapterId.startsWith(`${node.id}/`));
          if (insideCollapsed) {
            suppressExpandForId = node.id;
            navigateToChapter(node.id);
          }
        } else {
          details.open = true;
          navigateToChapter(node.id);
        }
      });

      details.appendChild(summary);
      details.appendChild(buildChapterList(node.children));
      item.appendChild(details);
    } else {
      const link = document.createElement('a');
      link.href = `#${node.id}`;
      link.dataset.chapterId = node.id;
      link.textContent = node.title;
      item.appendChild(link);
    }
    list.appendChild(item);
  });
  return list;
}

function buildToc() {
  if (chapterTree.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No study content yet.';
    toc.appendChild(empty);
    return;
  }
  toc.appendChild(buildChapterList(chapterTree));
}

// Expands every group from `id` up to the root (including `id` itself, if
// it's a group) so a deep link — a sidebar click, a cross-link from inside
// a chapter, a browser back/forward, or a page load with a hash already in
// the URL — reveals its target. The one group in `suppressExpandForId` is
// skipped once, so a collapse click doesn't immediately re-open itself.
function expandForNavigation(id) {
  let current = id;
  while (current) {
    if (current !== suppressExpandForId) {
      const details = groupDetailsById.get(current);
      if (details) details.open = true;
    }
    current = chapterParent.get(current);
  }
  suppressExpandForId = null;
}

function setActiveChapterHighlight(id) {
  toc.querySelectorAll('[data-chapter-id]').forEach((el) => {
    el.classList.toggle('active', el.dataset.chapterId === id);
  });
}

function renderChapter(id) {
  const node = chapterIndex.get(id) || chapterTree[0];
  content.classList.remove('is-media');
  if (!node) {
    content.innerHTML = '<p>No study content yet.</p>';
    activeChapterId = null;
    return;
  }
  content.innerHTML = node.type === 'group' ? node.mainHtml : node.html;
  activeChapterId = node.id;
  expandForNavigation(node.id);
  setActiveChapterHighlight(node.id);
  setActiveLibraryLink(null);
}

// --- Library (Content/, everything except Chapters/) -----------------------

const LIB_HASH_PREFIX = 'lib:';

// Flat lookup of every leaf resource by its href, so the router can go
// straight from a hash like "lib:Bibles/foo.pdf" to its node.
const resourcesByHref = new Map();
(function indexResources(nodes) {
  nodes.forEach((node) => {
    if (node.children) {
      indexResources(node.children);
    } else {
      resourcesByHref.set(node.href, node);
    }
  });
}(resources));

function buildResourceList(nodes) {
  if (nodes.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'No files yet.';
    return empty;
  }

  const list = document.createElement('ul');
  nodes.forEach((node) => {
    const item = document.createElement('li');
    if (node.children) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = node.title;
      details.appendChild(summary);
      details.appendChild(buildResourceList(node.children));
      item.appendChild(details);
    } else {
      const link = document.createElement('a');
      link.href = `#${LIB_HASH_PREFIX}${node.href}`;
      link.dataset.libHref = node.href;
      link.textContent = node.title;
      item.appendChild(link);
    }
    list.appendChild(item);
  });
  return list;
}

function buildLibrary() {
  library.appendChild(buildResourceList(resources));
}

function setActiveLibraryLink(href) {
  library.querySelectorAll('a').forEach((link) => {
    link.classList.toggle('active', link.dataset.libHref === href);
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

// __CONTENT_BASE__ is injected by webpack.DefinePlugin: "Content" in dev
// (served from the project root, a sibling of Content/) and "../Content" in
// prod (dist/index.html sits one directory deeper). Either way it's a plain
// relative path resolved against this page's own location — never an
// absolute URL — so nothing here can reach outside the app's own directory,
// on a flash drive or anywhere else.
function resolveContentHref(href) {
  return `${__CONTENT_BASE__}/${href}`;
}

function mediaBody(node, page) {
  const title = escapeHtml(node.title);
  let src = resolveContentHref(node.href);
  switch (node.kind) {
    case 'pdf':
      // Appending "#page=N" is a de facto convention both Chrome's and
      // Firefox's built-in PDF viewers support for opening to a specific
      // page — not a feature of this app, just how PDF "open parameters"
      // work. Browsers treat everything after the page's own first "#" as
      // one opaque fragment, so this nested "#page=" is never mistaken for
      // a second top-level URL fragment.
      if (page) src += `#page=${page}`;
      return `<iframe class="pdf-frame" src="${src}" title="${title}"></iframe>`;
    case 'video':
      return `
        <video class="media-video" src="${src}" controls>
          Your browser can't play this video file directly.
          <a href="${src}">Open ${title} directly</a> instead.
        </video>
      `;
    case 'image':
      return `<img class="media-image" src="${src}" alt="${title}">`;
    default:
      return `
        <p>This file type can't be previewed in the browser. &nbsp</p>
        <p><a href="${src}">Download ${title} directly</a>.</p>
      `;
  }
}

function renderResource(href, page) {
  const node = resourcesByHref.get(href);
  if (!node) {
    renderChapter(null);
    return;
  }
  content.classList.add('is-media');
  content.innerHTML = `
    <div class="media-header"><h2>${escapeHtml(node.title)}</h2></div>
    <div class="media-body">${mediaBody(node, page)}</div>
  `;
  activeChapterId = null;
  setActiveChapterHighlight(null);
  setActiveLibraryLink(href);
}

// --- Router ------------------------------------------------------------

function decodeHash(hash) {
  try {
    return decodeURIComponent(hash);
  } catch (err) {
    return hash;
  }
}

const PAGE_SUFFIX_RE = /#page=(\d+)$/;

function route() {
  // Library hrefs are deliberately pre-encoded (encodeURIComponent, to match
  // real filesystem paths) and must be matched in that same encoded form —
  // only chapter ids (plain strings, never URL-encoded) need decoding.
  const rawHash = window.location.hash.slice(1);
  if (rawHash.startsWith(LIB_HASH_PREFIX)) {
    const payload = rawHash.slice(LIB_HASH_PREFIX.length);
    const pageMatch = payload.match(PAGE_SUFFIX_RE);
    const href = pageMatch ? payload.slice(0, pageMatch.index) : payload;
    renderResource(href, pageMatch ? pageMatch[1] : null);
  } else {
    renderChapter(decodeHash(rawHash));
  }
  content.scrollTop = 0;
  closeMobileNav();
}

navToggle.addEventListener('click', () => {
  appBody.classList.toggle('nav-open');
});

window.addEventListener('hashchange', route);

buildToc();
buildLibrary();
route();
