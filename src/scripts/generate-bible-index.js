// One-time (manual) generator: parses the Bible PDFs under Content/Bibles/
// into js/content/bible-index.generated.js, a { book: { chapter: { verse:
// page } } } lookup per translation. That's what lets a content link like
// <a href="#bible:Luke 17:22"> open the PAGE for Luke 17:22 in WHICHEVER
// translation the reader currently has selected, instead of a page number
// hardcoded to one specific PDF's pagination.
//
// Unlike generate-resources.js/generate-chapters.js, this is NOT run
// automatically before `npm start`/`npm run build` — parsing four full
// Bibles takes real time and these PDFs essentially never change. Run it
// by hand (`npm run generate-bible-index`) after adding/replacing a Bible
// PDF, and commit the result; js/content/bible-index.generated.js is
// tracked in git, not ignored like the other *.generated.js files.
//
// Requires the `pdftotext` and `pdftohtml` commands (poppler-utils) on
// PATH — a one-time, maintainer-only dependency for this script only; it
// is not needed to build or run the app itself.
//
// Each translation's PDF lays out book/chapter/verse markers differently
// on the page, so each gets its own small parser below, tuned to what was
// actually observed in that PDF's text layer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PROJECT_ROOT = path.join(__dirname, '..');
const BIBLES_DIR = path.join(PROJECT_ROOT, 'Content', 'Bibles');
const OUTPUT_FILE = path.join(PROJECT_ROOT, 'js', 'content', 'bible-index.generated.js');

// NKJV prints every verse as "Abc 12:34 text..." with no running header, so
// its own book label is a 2-3 letter code rather than a full name. Maps
// those codes to the same canonical book names the KJV/NASB PDFs already
// use in their own running headers (verified against this PDF's actual text
// — see the exploration that produced this list; not a generic OSIS table).
const NKJV_BOOK_ABBREVIATIONS = {
  Gen: 'Genesis', Exo: 'Exodus', Lev: 'Leviticus', Num: 'Numbers', Deu: 'Deuteronomy',
  Jos: 'Joshua', Jdg: 'Judges', Rut: 'Ruth', '1Sa': '1 Samuel', '2Sa': '2 Samuel',
  '1Ki': '1 Kings', '2Ki': '2 Kings', '1Ch': '1 Chronicles', '2Ch': '2 Chronicles',
  Ezr: 'Ezra', Neh: 'Nehemiah', Est: 'Esther', Job: 'Job', Psa: 'Psalms', Pro: 'Proverbs',
  Ecc: 'Ecclesiastes', Sol: 'Song of Solomon', Isa: 'Isaiah', Jer: 'Jeremiah',
  Lam: 'Lamentations', Eze: 'Ezekiel', Dan: 'Daniel', Hos: 'Hosea', Joe: 'Joel',
  Amo: 'Amos', Oba: 'Obadiah', Jon: 'Jonah', Mic: 'Micah', Nah: 'Nahum', Hab: 'Habakkuk',
  Zep: 'Zephaniah', Hag: 'Haggai', Zec: 'Zechariah', Mal: 'Malachi', Mat: 'Matthew',
  Mar: 'Mark', Luk: 'Luke', Joh: 'John', Act: 'Acts', Rom: 'Romans',
  '1Co': '1 Corinthians', '2Co': '2 Corinthians', Gal: 'Galatians', Eph: 'Ephesians',
  Phi: 'Philippians', Col: 'Colossians', '1Th': '1 Thessalonians', '2Th': '2 Thessalonians',
  '1Ti': '1 Timothy', '2Ti': '2 Timothy', Tit: 'Titus', Phm: 'Philemon', Heb: 'Hebrews',
  Jam: 'James', '1Pe': '1 Peter', '2Pe': '2 Peter', '1Jo': '1 John', '2Jo': '2 John',
  '3Jo': '3 John', Jud: 'Jude', Rev: 'Revelation',
};

function setIfAbsent(verses, book, chapter, verse, page) {
  if (!verses[book]) verses[book] = {};
  if (!verses[book][chapter]) verses[book][chapter] = {};
  // First occurrence wins: once a verse's starting page is recorded, later
  // lines that are just that same verse continuing onto a further page
  // must not overwrite it.
  if (verses[book][chapter][verse] === undefined) {
    verses[book][chapter][verse] = page;
  }
}

function decodeXmlEntities(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripTags(value) {
  return value.replace(/<[^>]*>/g, '');
}

function extractPages(filePath, layout) {
  const args = layout ? ['-layout', filePath, '-'] : [filePath, '-'];
  const text = execFileSync('pdftotext', args, { maxBuffer: 1024 * 1024 * 256 }).toString('utf8');
  const pages = text.split('\f');
  // pdftotext emits a trailing form feed after the last page, which turns
  // into one extra empty element after split() — drop it, it isn't a page.
  if (pages.length && pages[pages.length - 1].trim() === '') pages.pop();
  return pages;
}

function extractXml(filePath) {
  // Deliberately not `-stdout`: pdftohtml interleaves its "Syntax
  // Error"/"Syntax Warning" diagnostics (this PDF has many, from footnote
  // cross-reference links poppler can't resolve — harmless, but noisy)
  // straight into stdout in that mode, corrupting the XML. Writing to a
  // real file keeps those on stderr where they belong.
  const tmpFile = path.join(os.tmpdir(), `bible-index-${path.basename(filePath, '.pdf')}-${process.pid}.xml`);
  try {
    execFileSync('pdftohtml', ['-xml', '-i', filePath, tmpFile], { maxBuffer: 1024 * 1024 * 256, stdio: ['ignore', 'ignore', 'ignore'] });
    return fs.readFileSync(tmpFile, 'utf8');
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

// --- KJV ---------------------------------------------------------------
// Built by the Haiola/XeLaTeX pipeline. Every page's first line is a running
// header giving the first and last verse references on that page, e.g.
// "Genesis 1:1    1    Genesis 1:30" or, for one-chapter books which omit
// the chapter number, "Obadiah 1  695  Obadiah 21". That gives the page's
// book (and a starting chapter) directly. Chapters can still change
// mid-page (several short Psalms on one page), so a standalone number line
// in the body ("                 63") is tracked as a chapter-heading cue.
// Verse markers can fall mid-line (line-wrapped prose, e.g. "...good.**
// 12 And the earth..."), so each body line is scanned for every "<digits>
// <Capital>" occurrence, not just a leading one. Footnotes at the foot of
// the page start with *, †, ‡ or § — once one of those is seen the rest of
// the page is notes, not verse text.
//
// BSB is built by this same pipeline, but ISN'T parsed with this function —
// see parseBsb() below for why. `bookAliases` exists for that function to
// reuse this one's header-parsing regex; KJV's own header spelling needs no
// aliasing.
function parseHaiolaStyle(pages, bookAliases = {}) {
  const verses = {};
  const headerRe = /^(.+?) (?:(\d+):)?\d+ {2,}\d+ {2,}\S.*$/;
  const chapterHeadingRe = /^\d+$/;
  const verseMarkerRe = /(?:^|\s)(\d{1,3})\s+(?=[A-Z(¶“‘])/g;
  let currentBook = null;
  let currentChapter = null;

  pages.forEach((pageText, idx) => {
    const pageNum = idx + 1;
    const lines = pageText.split('\n');
    const firstContentIndex = lines.findIndex((l) => l.trim() !== '');
    let bodyStart = 0;
    if (firstContentIndex !== -1) {
      const headerMatch = lines[firstContentIndex].match(headerRe);
      if (headerMatch) {
        const rawBook = headerMatch[1].trim();
        currentBook = bookAliases[rawBook] || rawBook;
        currentChapter = headerMatch[2] ? Number(headerMatch[2]) : 1;
        bodyStart = firstContentIndex + 1;
      }
    }

    if (!currentBook) return; // front matter before Genesis 1 — nothing to index yet

    for (let i = bodyStart; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (trimmed === '') continue;
      if (/^[*†‡§]/.test(trimmed)) break; // footnotes: rest of page is notes
      if (chapterHeadingRe.test(trimmed)) {
        currentChapter = Number(trimmed);
        continue;
      }
      verseMarkerRe.lastIndex = 0;
      let m;
      while ((m = verseMarkerRe.exec(lines[i]))) {
        setIfAbsent(verses, currentBook, currentChapter, Number(m[1]), pageNum);
      }
    }
  });

  return verses;
}

// --- NASB ----------------------------------------------------------------
// Every page carries a running header "Book Chapter    New American
// Standard Bible" (confirmed: exactly one per physical page, 1702 of them
// for 1702 pages, no front matter), and every verse starts at the
// beginning of its own line as "N text...". Much simpler than KJV — no
// mid-line verse markers, no footnotes in this PDF's text layer.
function parseNasb(pages) {
  const verses = {};
  const headerRe = /^\s*(.+?)\s+(\d+)\s+New American Standard Bible\s*$/;
  const verseLineRe = /^(\d{1,3})\s+\S/;
  let currentBook = null;
  let currentChapter = null;

  pages.forEach((pageText, idx) => {
    const pageNum = idx + 1;
    const lines = pageText.split('\n');
    for (const line of lines) {
      const headerMatch = line.match(headerRe);
      if (headerMatch) {
        currentBook = headerMatch[1].trim();
        currentChapter = Number(headerMatch[2]);
        continue;
      }
      const verseMatch = line.match(verseLineRe);
      if (verseMatch && currentBook) {
        setIfAbsent(verses, currentBook, currentChapter, Number(verseMatch[1]), pageNum);
      }
    }
  });

  return verses;
}

// --- NKJV ------------------------------------------------------------
// No running header at all — every verse's own line is self-labeled
// "Abc 12:34 text...", e.g. "Psa 70:4 Let all those...". A line without
// that prefix is just a wrapped continuation of the previous verse.
function parseNkjv(pages) {
  const verses = {};
  const verseLineRe = /^([1-3]?[A-Za-z]{2,3}) (\d+):(\d+)\b/;

  pages.forEach((pageText, idx) => {
    const pageNum = idx + 1;
    const lines = pageText.split('\n');
    for (const line of lines) {
      const m = line.match(verseLineRe);
      if (!m) continue;
      const book = NKJV_BOOK_ABBREVIATIONS[m[1]];
      if (!book) continue; // unrecognized prefix — ignore rather than guess
      setIfAbsent(verses, book, Number(m[2]), Number(m[3]), pageNum);
    }
  });

  return verses;
}

// --- BSB -----------------------------------------------------------
// Also Haiola/XeLaTeX-built, but NOT parsed with parseHaiolaStyle() above:
// BSB sometimes starts a verse with a lowercase word when it continues a
// sentence from the previous verse ("18 to preside over the day..."), and
// renders genealogical ages as literal digits ("Adam lived 800 years") —
// both of which defeat a "digit followed by a capital letter" heuristic
// (it misses the first, and mistakes the second for a verse number).
//
// The fix is to not use the plain-text heuristic at all for this one.
// `pdftohtml -xml` exposes each run of text with its actual font, and this
// PDF renders verse numbers in a font no body text ever uses — 13pt, color
// #000080 — regardless of what case the verse's text starts with. A
// genealogy's "800" is just part of the surrounding 18pt black body-text
// run, not its own element, so it can never be mistaken for a verse marker
// this way. Chapter-heading numbers get their own even-more-distinct font
// (27pt bold), and the page's header text is 12pt in a third color
// (#0000ff) — so all three roles are told apart by font alone, not by
// guessing from surrounding punctuation. (Verified by hand against several
// pages before relying on it — see the PR/commit this came from.)
function parseBsb(xmlText, bookAliases = {}) {
  const verses = {};
  const headerRe = /^(.+?) (?:(\d+):)?\d+ +\d+ +(.+?) (?:(\d+):)?\d+$/;
  const pageRe = /<page number="(\d+)"[^>]*>([\s\S]*?)<\/page>/g;
  const fontRe = /<fontspec id="(\d+)" size="(\d+)"[^>]*color="(#[0-9a-fA-F]{6})"/g;
  const textRe = /<text[^>]*\sfont="(\d+)"[^>]*>([\s\S]*?)<\/text>/g;

  // pdftohtml only declares each <fontspec> once for the whole document
  // (on the first page that uses it) when converting all pages in a single
  // run — not per page — so the id→{size,color} table has to be built
  // globally, not rebuilt from each page's own (usually empty) block.
  const fonts = {};
  let fontMatch;
  while ((fontMatch = fontRe.exec(xmlText))) {
    fonts[fontMatch[1]] = { size: Number(fontMatch[2]), color: fontMatch[3].toLowerCase() };
  }

  let pageMatch;
  while ((pageMatch = pageRe.exec(xmlText))) {
    const pageNum = Number(pageMatch[1]);
    const block = pageMatch[2];

    let currentBook = null;
    let currentChapter = null;
    const headerParts = [];
    let headerDone = false;

    textRe.lastIndex = 0;
    let textMatch;
    while ((textMatch = textRe.exec(block))) {
      const font = fonts[textMatch[1]] || {};
      const raw = stripTags(decodeXmlEntities(textMatch[2])).trim();
      if (raw === '') continue;

      if (!headerDone && font.size === 12 && font.color === '#0000ff') {
        headerParts.push(raw);
        continue;
      }
      if (!headerDone) {
        headerDone = true;
        const headerMatch = headerParts.join(' ').match(headerRe);
        if (headerMatch) {
          const rawBook = headerMatch[1].trim();
          currentBook = bookAliases[rawBook] || rawBook;
          currentChapter = headerMatch[2] ? Number(headerMatch[2]) : 1;
        }
      }
      if (!currentBook) continue; // front matter before Genesis 1

      const isBareNumber = /^\d{1,3}$/.test(raw);
      if (isBareNumber && font.size >= 20) {
        currentChapter = Number(raw); // chapter-heading font
        continue;
      }
      if (isBareNumber && font.size === 13 && font.color === '#000080') {
        setIfAbsent(verses, currentBook, currentChapter, Number(raw), pageNum);
      }
    }
  }

  return verses;
}

const BIBLES = [
  {
    id: 'KJV',
    label: 'King James Version (KJV)',
    file: 'King James Version (KJV).pdf',
    run: (filePath) => {
      const pages = extractPages(filePath, true);
      return { verses: parseHaiolaStyle(pages), pageCount: pages.length };
    },
  },
  {
    id: 'NASB',
    label: 'New American Standard Bible (NASB)',
    file: 'New American Standard Bible (NASB).pdf',
    run: (filePath) => {
      const pages = extractPages(filePath, true);
      return { verses: parseNasb(pages), pageCount: pages.length };
    },
  },
  {
    id: 'NKJV',
    label: 'New King James Version (NKJV)',
    file: 'New King James Version 1982 (NKJV).pdf',
    run: (filePath) => {
      const pages = extractPages(filePath, false);
      return { verses: parseNkjv(pages), pageCount: pages.length };
    },
  },
  {
    id: 'BSB',
    label: 'Berean Standard Bible (BSB)',
    file: 'Berean Standard Bible.pdf',
    run: (filePath) => {
      const xml = extractXml(filePath);
      const pageCount = (xml.match(/<page number="/g) || []).length;
      return { verses: parseBsb(xml, { Song: 'Song of Solomon' }), pageCount };
    },
  },
];

const output = {};
for (const bible of BIBLES) {
  const filePath = path.join(BIBLES_DIR, bible.file);
  const { verses, pageCount } = bible.run(filePath);
  const bookCount = Object.keys(verses).length;
  const verseCount = Object.values(verses).reduce((bookSum, chapters) => bookSum + Object.values(chapters)
    .reduce((chapterSum, versesInChapter) => chapterSum + Object.keys(versesInChapter).length, 0), 0);
  console.log(`generate-bible-index: ${bible.id}: ${pageCount} pages, ${bookCount} books, ${verseCount} verses indexed`);
  if (bookCount !== 66) {
    console.warn(`generate-bible-index: ${bible.id}: expected 66 books, got ${bookCount} — check the parser`);
  }
  output[bible.id] = { label: bible.label, file: bible.file, verses };
}

const banner = [
  '// AUTO-GENERATED by scripts/generate-bible-index.js. Do not edit by hand.',
  '// Regenerate with `npm run generate-bible-index` after adding or replacing',
  '// a file under Content/Bibles/, then commit the result — unlike the other',
  '// *.generated.js files, this one IS tracked in git (see that script for why).',
].join('\n');

fs.writeFileSync(OUTPUT_FILE, `${banner}\nexport default ${JSON.stringify(output)};\n`);
console.log(`generate-bible-index: wrote ${path.relative(process.cwd(), OUTPUT_FILE)}`);
