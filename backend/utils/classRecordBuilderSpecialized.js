// utils/classRecordBuilderSpecialized.js
// Fills templates/class-record-template-specialized.xlsx (the Grade 12 ECR, ONE term) with the data from the database.
// Used by routes/classRecordExport.js when the subject type is "Specialized".
//
// Needs:  npm install exceljs
const ExcelJS = require('exceljs');

const MALE_FIRST = 18, MALE_LAST = 77;       // 60 rows
const FEMALE_FIRST = 79, FEMALE_LAST = 128;  // 50 rows

// Weights used when the subject name is not in the template's own list (Sheet2)
const DEFAULT_WEIGHTS = { ww: 0.25, pt: 0.45, ex: 0.30 };

const isFemale = (g) => String(g || '').trim().toLowerCase().startsWith('f');
const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
const hps = (v) => Number(v) || 0;

// Sheet2 / Sheet3 are hidden lookup sheets: Sheet2!A2:D42 is "subject, WW, PT, EXAM"
function weightsOf(wb, name) {
  const ws = wb.getWorksheet('Sheet2');
  for (let r = 2; r <= 42; r++) {
    if (ws && String(ws.getCell(`A${r}`).value) === name) {
      const n = (c) => Number(ws.getCell(`${c}${r}`).value);
      if ([n('B'), n('C'), n('D')].every(Number.isFinite)) return { ww: n('B'), pt: n('C'), ex: n('D') };
    }
  }
  return DEFAULT_WEIGHTS;
}

function findSubjectName(wb, subjectName) {
  const ws = wb.getWorksheet('Sheet2');
  if (!ws) return null;
  const want = String(subjectName || '').replace(/\s+/g, ' ').trim().toLowerCase();
  for (let r = 2; r <= 42; r++) {
    const v = ws.getCell(`A${r}`).value;
    if (v && String(v).replace(/\s+/g, ' ').trim().toLowerCase() === want) return String(v);
  }
  return null;
}


// ---------------------------------------------------------------------------------------------
// The template's formulas keep the results Excel saved for an EMPTY sheet. For the rows we filled, store the
// real results too, so the grades are already visible in Protected View / previews / apps that do not recalculate.
// (Excel still recalculates everything on open: fullCalcOnLoad.)
// ---------------------------------------------------------------------------------------------
const TRANSMUTATION = [
  [99.49,100],[98.31,99],[97.13,98],[95.95,97],[94.77,96],[93.59,95],[92.41,94],[91.23,93],
  [90.05,92],[88.87,91],[87.69,90],[86.51,89],[85.33,88],[84.15,87],[82.97,86],[81.79,85],
  [80.61,84],[79.43,83],[78.25,82],[77.07,81],[75.89,80],[74.71,79],[73.53,78],[72.35,77],
  [71.17,76],[69.99,75],[65.33,74],[60.66,73],[56,72],[51.33,71],[46.66,70],[42,69],
  [37.33,68],[32.67,67],[28,66],[23.34,65],[18.67,64],[14,63],[9.34,62],[4.67,61],[0,60]
];
const transmute = (w) => (TRANSMUTATION.find(([min]) => w > min) || [0, 0])[1];
const descriptor = (g) => g > 89 ? 'Advancing' : g > 79 ? 'Benchmarking' : g > 74 ? 'Connecting' : g > 64 ? 'Developing' : g > 0 ? 'Emerging' : 0;
const BLANK = ' ';

function storeComputedResults(ws, { males, females, weights }) {
  const numv = (c) => { const v = ws.getCell(c).value; return typeof v === 'number' ? v : 0; };
  const hpsOf = (c) => numv(c);
  const [H15, N15] = [['C', 'D', 'E', 'F', 'G'], ['K', 'L', 'M']].map((cols) => cols.reduce((a, c) => a + hpsOf(`${c}15`), 0));
  const [Q15, R15, S15] = ['Q15', 'R15', 'S15'].map(hpsOf);
  const wC13 = weights.ww, wK13 = weights.pt, wQ13 = weights.ex;

  const set = (addr, result) => {
    const cell = ws.getCell(addr);
    const v = cell.value;
    if (v && typeof v === 'object' && (v.formula || v.sharedFormula)) cell.value = { ...v, result };
  };
  const ok = (x) => typeof x === 'number' && isFinite(x);

  // row 13 (weights) and row 15 (totals of the highest possible scores)
  set('C13', wC13); set('K13', wK13); set('Q13', wQ13);
  set('H15', H15); set('J15', 100 * wC13);
  set('N15', N15); set('P15', 100 * wK13);
  set('T15', Q15 + R15 + S15); set('V15', 100 * wQ13);

  const rowsDone = [];   // [rowNumber, descriptor, exam scores] of the learners that have grades
  const doRow = (r) => {
    const sc = (cols) => cols.map((c) => numv(`${c}${r}`));
    const [ww, pt, ex] = [sc(['C', 'D', 'E', 'F', 'G']), sc(['K', 'L', 'M']), sc(['Q', 'R', 'S'])];
    const has = [...ww, ...pt, ...ex].some((n) => n !== 0) ||
      ['C', 'D', 'E', 'F', 'G', 'K', 'L', 'M', 'Q', 'R', 'S'].some((c) => ws.getCell(`${c}${r}`).value === 0);
    if (!has) return;

    const H = ww.reduce((a, b) => a + b, 0);
    const I = H === 0 ? BLANK : H / H15 * 100;
    const J = ok(I) ? I * wC13 : BLANK;
    const N = pt.reduce((a, b) => a + b, 0);
    const O = N === 0 ? BLANK : N / N15 * 100;
    const P = ok(O) ? O * wK13 : BLANK;
    const T = ex.reduce((a, b) => a + b, 0);
    const U = T === 0 ? BLANK : (ex[0] / Q15 * 30) + (ex[1] / R15 * 30) + (ex[2] / S15 * 40);
    const V = ok(U) ? U * wQ13 : BLANK;
    const W = (J === 0 || P === 0) ? BLANK : [J, P, V].filter(ok).reduce((a, b) => a + b, 0);
    const X = W === BLANK ? BLANK : (W > 0 ? transmute(W) : 0);
    const Y = X === BLANK ? BLANK : descriptor(X);

    const errDiv = { error: '#DIV/0!' };
    set(`H${r}`, H); set(`I${r}`, H15 || H === 0 ? I : errDiv); set(`J${r}`, J);
    set(`N${r}`, N); set(`O${r}`, N15 || N === 0 ? O : errDiv); set(`P${r}`, P);
    set(`T${r}`, T); set(`U${r}`, (Q15 && R15 && S15) || T === 0 ? U : errDiv); set(`V${r}`, V);
    set(`W${r}`, W); set(`X${r}`, X); set(`Y${r}`, Y);
    rowsDone.push({ r, Y, ex });
  };
  males.slice(0, MALE_LAST - MALE_FIRST + 1).forEach((_, i) => doRow(MALE_FIRST + i));
  females.slice(0, FEMALE_LAST - FEMALE_FIRST + 1).forEach((_, i) => doRow(FEMALE_FIRST + i));

  // --- performance profile (rows 135-139) and basic statistics ---
  const LEVELS = ['Advancing', 'Benchmarking', 'Connecting', 'Developing', 'Emerging'];
  const isMale = (r) => r >= MALE_FIRST && r <= MALE_LAST;
  const cnt = LEVELS.map((lv) => [rowsDone.filter((x) => isMale(x.r) && x.Y === lv).length, rowsDone.filter((x) => !isMale(x.r) && x.Y === lv).length]);
  const sumM = cnt.reduce((a, [m]) => a + m, 0), sumF = cnt.reduce((a, [, f]) => a + f, 0), sumT = sumM + sumF;
  cnt.forEach(([m, f], i) => {
    const row = 135 + i;
    set(`C${row}`, m); set(`G${row}`, f); set(`J${row}`, m + f);
    set(`E${row}`, sumM ? m / sumM * 100 : BLANK);
    set(`I${row}`, sumF ? f / sumF * 100 : BLANK);
    set(`K${row}`, sumT ? (m + f) / sumT * 100 : BLANK);
  });
  set('V135', cnt.slice(0, 3).reduce((a, [m, f]) => a + m + f, 0));
  set('V136', cnt.slice(3).reduce((a, [m, f]) => a + m + f, 0));

  const exCols = ['Q', 'R', 'S'], hp = [Q15, R15, S15];
  exCols.forEach((c, i) => {
    const vals = [];
    for (let r = MALE_FIRST; r <= FEMALE_LAST; r++) { const v = ws.getCell(`${c}${r}`).value; if (typeof v === 'number') vals.push(v); }
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : BLANK;
    set(`${c}136`, mean);
    set(`${c}137`, ok(mean) && hp[i] ? mean / hp[i] : BLANK);
  });
}

// termRows: rows of ONE term (see fetchTermRows in classRecordExport.js)
async function buildClassRecordSpecialized({ templateBuf, meta, termRows, school = {} }) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(templateBuf);
  const ws = wb.getWorksheet('Sheet1');
  ws.name = 'TERM 1';                       // the importer looks for a sheet called "TERM 1"

  // --- header ---
  ws.getCell('A10').value = 'FIRST TERM';
  ws.getCell('W10').value = 'SPECIALIZED';
  const teacher = String(meta.teacher_name || '').toUpperCase();
  ws.getCell('P10').value = teacher;
  ws.getCell('B130').value = teacher;       // "Subject teacher" under "Prepared by" (the template has =P10 here; a plain value always displays)
  const level = Number(meta.grade_level) || Number((String(meta.section || '').match(/\b(?:G|GRADE)\s*-?\s*(\d{1,2})/i) || [])[1]) || null;
  if (level) ws.getCell('H10').value = level;
  ws.getCell('H11').value = String(meta.section || '').toUpperCase();
  if (school.name)  ws.getCell('G7').value = school.name;
  if (school.id)    ws.getCell('V5').value = school.id;
  if (school.year)  ws.getCell('V7').value = school.year;

  // Subject: the template looks up the weights by subject name (Sheet2). If the name is not in its list,
  // write the name anyway and put the default weights straight into the WW / PT / EXAM cells.
  const known = findSubjectName(wb, meta.subject_name);
  ws.getCell('W11').value = known || meta.subject_name;
  if (!known) {
    ws.getCell('C13').value = DEFAULT_WEIGHTS.ww;
    ws.getCell('K13').value = DEFAULT_WEIGHTS.pt;
    ws.getCell('Q13').value = DEFAULT_WEIGHTS.ex;
  }

  // --- highest possible score (row 15). Same for every student, so take it from the first row that has it ---
  const h = termRows.find((r) => r.ww1_hps !== undefined && r.ww1_hps !== null) || {};
  const HPS_CELLS = {
    C15: h.ww1_hps, D15: h.ww2_hps, E15: h.ww3_hps, F15: h.ww4_hps, G15: h.ww5_hps,
    K15: h.pt1_hps, L15: h.pt2_hps, M15: h.pt3_hps,
    Q15: h.ex1_hps, R15: h.ex2_hps, S15: h.ex3_hps
  };
  for (const [addr, v] of Object.entries(HPS_CELLS)) ws.getCell(addr).value = hps(v) > 0 ? hps(v) : null;

  // --- learners ---
  const COLS = { ww1: 'C', ww2: 'D', ww3: 'E', ww4: 'F', ww5: 'G', pt1: 'K', pt2: 'L', pt3: 'M', ex1: 'Q', ex2: 'R', ex3: 'S' };
  const males = termRows.filter((r) => !isFemale(r.gender));
  const females = termRows.filter((r) => isFemale(r.gender));

  const fill = (list, first, last) => {
    list.slice(0, last - first + 1).forEach((s, i) => {
      const row = first + i;
      ws.getCell(`B${row}`).value = s.full_name;
      for (const [field, col] of Object.entries(COLS)) ws.getCell(`${col}${row}`).value = num(s[field]);
    });
    return Math.max(0, list.length - (last - first + 1));
  };
  const overflow = fill(males, MALE_FIRST, MALE_LAST) + fill(females, FEMALE_FIRST, FEMALE_LAST);
  if (overflow) console.warn(`[export] ${overflow} learner(s) did not fit the template (60 male / 50 female rows).`);

  // --- fit the sheet to the class: hide the unused rows of each block (formulas keep working) ---
  const hideUnused = (count, first, last, headerRow) => {
    for (let r = first + count; r <= last; r++) ws.getRow(r).hidden = true;
    if (count === 0) ws.getRow(headerRow).hidden = true;       // no learners of this gender: hide the MALE / FEMALE bar too
  };
  hideUnused(Math.min(males.length, MALE_LAST - MALE_FIRST + 1), MALE_FIRST, MALE_LAST, 17);
  hideUnused(Math.min(females.length, FEMALE_LAST - FEMALE_FIRST + 1), FEMALE_FIRST, FEMALE_LAST, 78);

  storeComputedResults(ws, { males, females, weights: known ? weightsOf(wb, known) : DEFAULT_WEIGHTS });

  // Make Excel recalculate every formula when the file is opened
  wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { buildClassRecordSpecialized };