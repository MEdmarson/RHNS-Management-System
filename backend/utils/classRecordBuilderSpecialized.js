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

// termRows: rows of ONE term (see fetchTermRows in classRecordExport.js)
async function buildClassRecordSpecialized({ templateBuf, meta, termRows, school = {} }) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(templateBuf);
  const ws = wb.getWorksheet('Sheet1');
  ws.name = 'TERM 1';                       // the importer looks for a sheet called "TERM 1"

  // --- header ---
  ws.getCell('A10').value = 'FIRST TERM';
  ws.getCell('W10').value = 'SPECIALIZED';
  ws.getCell('P10').value = String(meta.teacher_name || '').toUpperCase();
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

  // Drop the stale cached results of the template's formulas so Excel / LibreOffice / Google Sheets always recompute them
  ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
    const v = cell.value;
    if (v && typeof v === 'object' && (v.formula || v.sharedFormula)) {
      cell.value = v.formula ? { formula: v.formula } : { sharedFormula: v.sharedFormula, ref: v.ref };
    }
  }));

  // Make Excel recalculate every formula when the file is opened
  wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { buildClassRecordSpecialized };
