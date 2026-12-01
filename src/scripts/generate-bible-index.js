// One-time (manual) generator: parses the Bible PDFs under Content/Bibles/
// into js/content/bible-index.generated.js, a { book: { chapter: { verse:
// page } } } lookup per translation. That's what lets a content link like
// <a href="#bible:Luke 17:22"> open the PAGE for Luke 17:22 in WHICHEVER
// translation the reader currently has selected, instead of a page number
// hardcoded to one specific PDF's pagination.
//
// Unlike generate-resources.js/generate-chapters.js, this is NOT run
// automatically before `npm start`/`npm run build` — parsing three full
// Bibles takes real time and these PDFs essentially never change. Run it
// by hand (`npm run generate-bible-index`) after adding/replacing a Bible
// PDF, and commit the result; js/content/bible-index.generated.js is
// tracked in git, not ignored like the other *.generated.js files.
//
// Requires the `pdftotext` command (poppler-utils) on PATH — a one-time,
// maintainer-only dependency for this script only; it is not needed to
// build or run the app itself.
//
// Each translation's PDF lays out book/chapter/verse markers differently
// on the page, so each gets its own small parser below, tuned to what was
// actually observed in that PDF's text layer.
const fs = require('fs');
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

function extractPages(filePath, layout) {
  const args = layout ? ['-layout', filePath, '-'] : [filePath, '-'];
  const text = execFileSync('pdftotext', args, { maxBuffer: 1024 * 1024 * 256 }).toString('utf8');
  const pages = text.split('\f');
  // pdftotext emits a trailing form feed after the last page, which turns
  // into one extra empty element after split() — drop it, it isn't a page.
  if (pages.length && pages[pages.length - 1].trim() === '') pages.pop();
  return pages;
}

// --- KJV / BSB -------------------------------------------------------
// Both of these PDFs are built by the same Haiola/XeLaTeX pipeline and
// share one layout. Every page's first line is a running header giving the
// first and last verse references on that page, e.g. "Genesis 1:1    1
// Genesis 1:30" or, for one-chapter books which omit the chapter number,
// "Obadiah 1  695  Obadiah 21". That gives the page's book (and a starting
// chapter) directly. Chapters can still change mid-page (several short
// Psalms on one page), so a standalone number line in the body ("
// 63") is tracked as a chapter-heading cue. Verse markers can fall mid-line
// (line-wrapped prose, e.g. "...good.** 12 And the earth..."), so each body
// line is scanned for every "<digits> <Capital>" occurrence, not just a
// leading one. Footnotes at the foot of the page start with *, †, ‡ or § —
// once one of those is seen the rest of the page is notes, not verse text.
// `bookAliases` covers the rare spot where a PDF's own header spelling
// doesn't match the canonical name used elsewhere (BSB's header says
// "Song", not "Song of Solomon").
//
// BSB (the single-column "paragraph layout" replacement, not the original
// two-column file) is built by this same pipeline and was tried here too —
// book/header detection works (66/66 books), but its verse count lands
// around 28,100 of the ~31,100 the other translations index, for two
// reasons specific to how BSB is typeset, neither of which the other three
// PDFs do: (1) some verses that continue a sentence from the previous verse
// deliberately start lowercase ("18 to preside over..."), which the
// `[A-Z(¶“‘]` lookahead above doesn't catch; (2) genealogies render ages as
// literal digits ("Adam lived 800 years"), which get picked up as bogus
// verse numbers (harmless — they just add unreachable keys — but a sign the
// heuristic isn't a great fit here). Good enough for the four verses this
// app currently links to, but not yet at the same confidence as the other
// three, so BSB isn't in the BIBLES list below. Revisit if/when it matters.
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

const BIBLES = [
  {
    id: 'KJV', label: 'King James Version (KJV)', file: 'King James Version (KJV).pdf', layout: true, parse: (pages) => parseHaiolaStyle(pages),
  },
  {
    id: 'NASB', label: 'New American Standard Bible (NASB)', file: 'New American Standard Bible (NASB).pdf', layout: true, parse: parseNasb,
  },
  {
    id: 'NKJV', label: 'New King James Version (NKJV)', file: 'New King James Version 1982 (NKJV).pdf', layout: false, parse: parseNkjv,
  },
  // BSB deliberately omitted — see the long comment above parseHaiolaStyle.
];

const output = {};
for (const bible of BIBLES) {
  const filePath = path.join(BIBLES_DIR, bible.file);
  const pages = extractPages(filePath, bible.layout);
  const verses = bible.parse(pages);
  const bookCount = Object.keys(verses).length;
  const verseCount = Object.values(verses).reduce((bookSum, chapters) => bookSum + Object.values(chapters)
    .reduce((chapterSum, versesInChapter) => chapterSum + Object.keys(versesInChapter).length, 0), 0);
  console.log(`generate-bible-index: ${bible.id}: ${pages.length} pages, ${bookCount} books, ${verseCount} verses indexed`);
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
