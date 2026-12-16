// js/teacher-grades.js
let currentGradebookData = []; 
let currentFinalGradeData = [];
let currentSubjectId = null;
let currentGradebookMode = 'term'; 
let hasUnsavedChanges = false;

const HPS_FIELDS = ['ww1','ww2','ww3','ww4','ww5','pt1','pt2','pt3','ex1','ex2','ex3'];

function initSubjectType(subj) {
  const sel = document.getElementById('subjectTypeSelect');
  if (!sel.options.length) {
    sel.innerHTML = Object.keys(SUBJECT_WEIGHTS).map(k => `<option value="${k}">${k}</option>`).join('');
  }
  let type = subj.subject_type;
  if (!SUBJECT_WEIGHTS[type]) { try { type = localStorage.getItem(`subjectType-${subj.id}`); } catch (e) {} }
  if (!SUBJECT_WEIGHTS[type]) type = 'Core Subjects';
  sel.value = type;
  currentSubjectType = type;
  applyTermOptions();
}

// Specialized subjects have only ONE term: hide Term 2, Term 3 and the Final Grade view
function applyTermOptions() {
  const termSel = document.getElementById('termSelect');
  const oneTerm = currentSubjectType === 'Specialized';
  Array.from(termSel.options).forEach(o => {
    const hide = oneTerm && o.value !== '1';
    o.hidden = hide;
    o.disabled = hide;
  });
  if (oneTerm && termSel.value !== '1') termSel.value = '1';
}

function changeSubjectType() {
  currentSubjectType = document.getElementById('subjectTypeSelect').value;
  try { localStorage.setItem(`subjectType-${currentSubjectId}`, currentSubjectType); } catch (e) {}
  const termBefore = document.getElementById('termSelect').value;
  applyTermOptions();
  if (document.getElementById('termSelect').value !== termBefore) { loadGradebook(); return; }   // was on Term 2/3/Final
  markUnsaved();
  updateHpsTotals();
}

function updateHpsTotals() {
  if (currentGradebookMode === 'final') return; 
  const getVal = id => { const el = document.getElementById(id); return el ? (parseFloat(el.value) || 0) : 0; };
  const [wWW, wPT, wEX] = SUBJECT_WEIGHTS[currentSubjectType] || SUBJECT_WEIGHTS['Core Subjects'];
  const pct = v => Math.round(v * 10000) / 100;

  document.getElementById('hps-ww-total').textContent = getVal('hps-ww1') + getVal('hps-ww2') + getVal('hps-ww3') + getVal('hps-ww4') + getVal('hps-ww5');
  document.getElementById('hps-pt-total').textContent = getVal('hps-pt1') + getVal('hps-pt2') + getVal('hps-pt3');
  document.getElementById('hps-ex-total').textContent = getVal('hps-ex1') + getVal('hps-ex2') + getVal('hps-ex3');

  document.getElementById('hps-ww-ws').textContent = pct(wWW);
  document.getElementById('hps-pt-ws').textContent = pct(wPT);
  document.getElementById('hps-ex-ws').textContent = pct(wEX);
  document.getElementById('pct-ww').textContent = pct(wWW) + '%';
  document.getElementById('pct-pt').textContent = pct(wPT) + '%';
  document.getElementById('pct-ex').textContent = pct(wEX) + '%';

  recalcAllRows();
}

function recalcAllRows() {
  if (currentGradebookMode === 'final') return;
  document.querySelectorAll('#gradebookBody tr[id^="row-"]').forEach(tr => calculateRowEl(tr));
}

function calculateRow(input) {
  if (input.value.trim() !== '') {
    input.classList.remove('missing-req');
  }
  calculateRowEl(input.closest('tr'));
}

function calculateRowEl(tr) {
  if (currentGradebookMode === 'final') return;
  
  const num = v => (v === '' || v === null || isNaN(v)) ? 0 : v;
  
  const getVal = field => {
    const el = tr.querySelector(`input[data-field="${field}"]`);
    return el ? num(parseFloat(el.value)) : 0;
  };
  
  const getHps = f => { 
    const el = document.getElementById(`hps-${f}`); 
    return el ? (parseFloat(el.value) || 0) : 0; 
  };
  
  const [wWW, wPT, wEX] = SUBJECT_WEIGHTS[currentSubjectType] || SUBJECT_WEIGHTS['Core Subjects'];

  const group = (fields, weight) => {
    const total = fields.reduce((s, f) => s + getVal(f), 0);
    const hps   = fields.reduce((s, f) => s + getHps(f), 0);
    const ps = (total === 0 || hps === 0) ? null : (total / hps) * 100;
    const ws = ps === null ? null : ps * weight;
    return { total, ps, ws };
  };

  const ww = group(['ww1','ww2','ww3','ww4','ww5'], wWW);
  const pt = group(['pt1','pt2','pt3'], wPT);
  const ex = group(['ex1','ex2','ex3'], wEX);
  if (ex.ps !== null) {   // weighted 30 / 30 / 40 instead of total / total
    ex.ps = examPercent(['ex1','ex2','ex3'].map(getVal), ['ex1','ex2','ex3'].map(getHps));
    ex.ws = ex.ps * wEX;
  }

  let initial = null;
  if (ww.ws !== 0 && pt.ws !== 0) initial = (ww.ws || 0) + (pt.ws || 0) + (ex.ws || 0);

  const hasGrade = initial !== null && initial > 0;
  const termGrade = initial === null ? null : transmute(initial);

  const fmt2 = v => v === null ? '' : v.toFixed(2);
  
  const set = (selector, text) => { 
    const cell = tr.querySelector(`[id^="${selector}-"]`); 
    if (cell) cell.textContent = text; 
  };

  set('ww-total', ww.total || '');  set('ww-ps', fmt2(ww.ps));  set('ww-ws', fmt2(ww.ws));
  set('pt-total', pt.total || '');  set('pt-ps', fmt2(pt.ps));  set('pt-ws', fmt2(pt.ws));
  set('ex-total', ex.total || '');  set('ex-ps', fmt2(ex.ps));  set('ex-ws', fmt2(ex.ws));

  set('initial', hasGrade ? Math.round(initial) : '');
  set('term', hasGrade ? termGrade : '');
  set('desc', hasGrade ? getDescriptor(termGrade) : '');
  
  const dEl = tr.querySelector('[id^="desc-"]');
  if (dEl) {
    dEl.className = 'descriptor-cell' + (hasGrade ? ' desc-' + getDescriptor(termGrade).toLowerCase() : '');
  }
}

async function loadGradebook() {
  if (!currentSubjectId) return;
  const term = document.getElementById('termSelect').value;

  if (term === 'final') {
    await loadFinalGrades();
    return;
  }

  if (currentGradebookMode === 'final') {
    restoreGradebookLayout();
  }

  const rows = await apiFetch(`/teacher/gradebook?term=${term}&subject=${currentSubjectId}`);
  
  currentGradebookData = rows.map((r) => {
    return {
      ...r,
      student_id: r.student_id || r.id || null 
    };
  });

  const hpsRow = currentGradebookData.find(r => r.ww1_hps !== null && r.ww1_hps !== undefined);
  
  if (hpsRow) {
    // If the row exists but the HPS is 0 (new subject), it will stay 0
    HPS_FIELDS.forEach(f => {
      document.getElementById(`hps-${f}`).value = hpsRow[`${f}_hps`];
    });
  } else {
    // Default to 0 instead of 100 for new subjects/terms
    document.querySelectorAll('.hps-input').forEach(input => input.value = 0);
  }
  updateHpsTotals();

  document.getElementById('gradebookSearch').value = ''; 
  renderGradebook();
  
  // Fresh load = everything on screen matches the database
  setSaveState('saved');
}

function renderGradebook() {
  const searchQuery = document.getElementById('gradebookSearch').value.toLowerCase();
  let filtered = currentGradebookData;
  if (searchQuery) filtered = filtered.filter(r => r.full_name && r.full_name.toLowerCase().includes(searchQuery));

  if (filtered.length === 0) {
    document.getElementById('gradebookBody').innerHTML = '<tr><td colspan="24" style="text-align:center; padding: 20px;">No students found.</td></tr>';
    return;
  }

  document.getElementById('gradebookBody').innerHTML = renderByGender(filtered, currentGradebookData, 24, (r, num) => {
    const originalIndex = currentGradebookData.findIndex(item => item.student_id === r.student_id || item.full_name === r.full_name);
    const rowId = r.student_id || `idx-${originalIndex}`;
    
    const makeInput = (field) => {
      const val = r[field] === null || r[field] === undefined ? '' : r[field];
      
      const hpsId = `hps-${field}`;
      const hpsEl = document.getElementById(hpsId);
      const hpsVal = hpsEl ? parseInt(hpsEl.value) || 0 : 0;
      const isMissing = (val === '' && hpsVal > 0);
      
      const missingClass = isMissing ? 'missing-req' : '';
      const placeholder = isMissing ? 'Missing' : '';

      return `<input type="number" inputmode="numeric" pattern="[0-9]*" min="0" 
                     data-idx="${originalIndex}" data-field="${field}" 
                     value="${val}" placeholder="${placeholder}"
                     class="${missingClass}"
                     oninput="calculateRow(this); markUnsaved()">`;
    };

    return `
    <tr id="row-${rowId}">
      <td style="text-align:left;">
        <span class="stu-no">${num}.</span> ${r.full_name}
        ${!r.student_id ? '<span style="color:var(--danger); font-size:10px;">(Missing DB ID)</span>' : ''}
      </td>
      <td>${makeInput('ww1')}</td><td>${makeInput('ww2')}</td><td>${makeInput('ww3')}</td>
      <td>${makeInput('ww4')}</td><td>${makeInput('ww5')}</td>
      <td class="computed-cell" id="ww-total-${rowId}"></td>
      <td class="computed-cell" id="ww-ps-${rowId}"></td>
      <td class="computed-cell" id="ww-ws-${rowId}"></td>
      
      <td>${makeInput('pt1')}</td><td>${makeInput('pt2')}</td><td>${makeInput('pt3')}</td>
      <td class="computed-cell" id="pt-total-${rowId}"></td>
      <td class="computed-cell" id="pt-ps-${rowId}"></td>
      <td class="computed-cell" id="pt-ws-${rowId}"></td>

      <td>${makeInput('ex1')}</td><td>${makeInput('ex2')}</td><td>${makeInput('ex3')}</td>
      <td class="computed-cell" id="ex-total-${rowId}"></td>
      <td class="computed-cell" id="ex-ps-${rowId}"></td>
      <td class="computed-cell" id="ex-ws-${rowId}"></td>

      <td class="initial-cell" id="initial-${rowId}"></td>
      <td class="term-grade-cell" id="term-${rowId}"></td>
      <td class="descriptor-cell" id="desc-${rowId}"></td>
    </tr>`;
  });

  recalcAllRows();
}

function restoreGradebookLayout() {
  currentGradebookMode = 'term';
  const table = document.getElementById('gradebookTable');
  table.classList.remove('final-mode');

  document.getElementById('subjectTypeLabel').style.display = '';
  document.getElementById('subjectTypeSelect').style.display = '';
  document.getElementById('saveBtn').style.display = '';

  document.getElementById('gradebookColgroup').innerHTML = `
    <col style="width: 160px;">
    <col style="width: 45px;"><col style="width: 45px;"><col style="width: 45px;"><col style="width: 45px;"><col style="width: 45px;">
    <col style="width: 50px;"><col style="width: 45px;"><col style="width: 45px;">
    <col style="width: 45px;"><col style="width: 45px;"><col style="width: 45px;">
    <col style="width: 50px;"><col style="width: 45px;"><col style="width: 45px;">
    <col style="width: 45px;"><col style="width: 45px;"><col style="width: 45px;">
    <col style="width: 50px;"><col style="width: 45px;"><col style="width: 45px;">
    <col style="width: 60px;"><col style="width: 60px;"><col style="width: 80px;">
  `;

  document.getElementById('gradebookThead').innerHTML = `
    <tr>
      <th rowspan="3" class="name-col">LEARNERS' NAMES</th>
      <th colspan="8" style="background:#e0e7ff;">WRITTEN/ORAL WORKS (WWs)</th>
      <th colspan="6" style="background:#dcfce7;">PRODUCT/PERFORMANCE TASKS (PTs)</th>
      <th colspan="6" style="background:#fef3c7;">EXAMINATIONS (EXs)</th>
      <th colspan="3" style="background:#f3f4f6;">GRADES</th>
    </tr>
    <tr>
      <th colspan="8" id="pct-ww" style="font-size: 10px; background:#e0e7ff;">20%</th>
      <th colspan="6" id="pct-pt" style="font-size: 10px; background:#dcfce7;">50%</th>
      <th colspan="6" id="pct-ex" style="font-size: 10px; background:#fef3c7;">30%</th>
      <th rowspan="3" style="font-size: 10px;">INITIAL<br>GRADE</th>
      <th rowspan="3" style="font-size: 10px;">TERM<br>GRADE</th>
      <th rowspan="3" style="font-size: 10px;">DESCRIPTOR</th>
    </tr>
    <tr>
      <th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>TOTAL</th><th>PS</th><th>WS</th>
      <th>1</th><th>2</th><th>3</th><th>TOTAL</th><th>PS</th><th>WS</th>
      <th>SA1</th><th>SA2</th><th>TE</th><th>TOTAL</th><th>PS</th><th>WS</th>
    </tr>
    <tr style="background:#fffbeb; font-size: 11px;">
      <th class="name-col" style="text-align: right; padding-right: 8px;">HIGHEST POSSIBLE SCORE</th>
      <th><input type="number" class="hps-input" id="hps-ww1" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-ww2" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-ww3" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-ww4" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-ww5" value="0" oninput="markUnsaved()"></th>
      <th class="computed-cell" id="hps-ww-total">0</th>
      <th>100</th>
      <th id="hps-ww-ws">20</th>
      <th><input type="number" class="hps-input" id="hps-pt1" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-pt2" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-pt3" value="0" oninput="markUnsaved()"></th>
      <th class="computed-cell" id="hps-pt-total">0</th>
      <th>100</th>
      <th id="hps-pt-ws">50</th>
      <th><input type="number" class="hps-input" id="hps-ex1" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-ex2" value="0" oninput="markUnsaved()"></th>
      <th><input type="number" class="hps-input" id="hps-ex3" value="0" oninput="markUnsaved()"></th>
      <th class="computed-cell" id="hps-ex-total">0</th>
      <th>100</th>
      <th id="hps-ex-ws">30</th>
    </tr>
  `;

  document.querySelectorAll('.hps-input').forEach(el => {
    el.addEventListener('input', updateHpsTotals);
  });
}

async function loadFinalGrades() {
  currentGradebookMode = 'final';
  const table = document.getElementById('gradebookTable');
  table.classList.add('final-mode');

  document.getElementById('subjectTypeLabel').style.display = 'none';
  document.getElementById('subjectTypeSelect').style.display = 'none';
  document.getElementById('saveBtn').style.display = 'none';

  document.getElementById('gradebookColgroup').innerHTML = `
    <col style="width: 180px;">
    <col style="width: 70px;"><col style="width: 70px;"><col style="width: 70px;">
    <col style="width: 90px;"><col style="width: 110px;"><col style="width: 100px;">
  `;

  document.getElementById('gradebookThead').innerHTML = `
    <tr>
      <th rowspan="2" class="name-col">LEARNERS' NAMES</th>
      <th colspan="3" style="background:#e0e7ff;">TERM GRADES</th>
      <th rowspan="2" style="background:#dcfce7;">FINAL<br>GRADE</th>
      <th rowspan="2" style="background:#fef3c7;">DESCRIPTOR</th>
      <th rowspan="2" style="background:#f3f4f6;">REMARKS</th>
    </tr>
    <tr>
      <th style="background:#eef2ff; font-size:10px;">TERM 1</th>
      <th style="background:#eef2ff; font-size:10px;">TERM 2</th>
      <th style="background:#eef2ff; font-size:10px;">TERM 3</th>
    </tr>
  `;

  document.getElementById('gradebookSearch').value = '';
  const rows = await apiFetch(`/teacher/final-grades?subject=${currentSubjectId}`);
  currentFinalGradeData = rows;
  renderFinalGrades();
}

function renderFinalGrades() {
  const searchQuery = document.getElementById('gradebookSearch').value.toLowerCase();
  let filtered = currentFinalGradeData;
  if (searchQuery) filtered = filtered.filter(r => r.full_name && r.full_name.toLowerCase().includes(searchQuery));

  if (filtered.length === 0) {
    document.getElementById('gradebookBody').innerHTML =
      '<tr><td colspan="7" style="text-align:center; padding: 20px;">No students found.</td></tr>';
    return;
  }

  const fmt = v => (v === null || v === undefined || v === '') ? '' : v;

  document.getElementById('gradebookBody').innerHTML = renderByGender(filtered, currentFinalGradeData, 7, (r, num) => {
    const final = r.final_grade;
    const hasFinal = final !== null && final !== undefined && final !== '';
    const remarks = hasFinal ? (Number(final) >= 75 ? 'PASSED' : 'FAILED') : '';
    const remarkClass = remarks === 'PASSED' ? 'remarks-passed' : (remarks === 'FAILED' ? 'remarks-failed' : '');
    const descriptor = r.descriptor || '';
    const descClass = descriptor ? ' desc-' + descriptor.toLowerCase() : '';
    
    const incBadge = r.missing_requirements 
      ? `<br><span style="font-size:10px; color:var(--danger);">INC: ${r.missing_requirements}</span>` 
      : '';

    return `
    <tr>
      <td style="text-align:left; font-weight:500;"><span class="stu-no">${num}.</span> ${r.full_name} ${incBadge}</td>
      <td class="initial-cell">${fmt(r.term1)}</td>
      <td class="initial-cell">${fmt(r.term2)}</td>
      <td class="initial-cell">${fmt(r.term3)}</td>
      <td class="final-grade-cell">${fmt(final)}</td>
      <td class="descriptor-cell${descClass}">${descriptor}</td>
      <td class="${remarkClass}" style="text-align:center;">${remarks}</td>
    </tr>`;
  });
}

function onGradebookSearch() {
  if (currentGradebookMode === 'final') renderFinalGrades();
  else renderGradebook();
}

function markUnsaved() {
  setSaveState('dirty');
}

// One place that keeps hasUnsavedChanges, the red indicator and the Save button in sync.
// 'saved'  -> button reads "✓ Saved" and is disabled (nothing to save)
// 'dirty'  -> button reads "💾 Save All Changes" and is enabled
// 'saving' -> button reads "Saving..." and is disabled while the request runs
function setSaveState(state) {
  hasUnsavedChanges = state === 'dirty';
  const ind = document.getElementById('unsavedIndicator');
  if (ind) ind.style.display = hasUnsavedChanges ? 'inline' : 'none';
  const btn = document.getElementById('saveBtn');
  if (!btn) return;
  btn.classList.toggle('is-saved', state === 'saved');
  btn.disabled = state !== 'dirty';
  btn.textContent = state === 'saved' ? '✓ Saved' : state === 'saving' ? 'Saving...' : '💾 Save All Changes';
  btn.title = state === 'saved' ? 'All changes are saved' : '';
}

async function saveAllGrades() {
  if (currentGradebookMode === 'final') return; 

  setSaveState('saving');

  const term = document.getElementById('termSelect').value;
  const inputs = document.querySelectorAll('#gradebookBody tr input');
  
  const hpsValues = {};
  HPS_FIELDS.forEach(f => {
    const el = document.getElementById(`hps-${f}`);
    hpsValues[`${f}_hps`] = el.value === '' ? 0 : parseFloat(el.value) || 0;
  });

  const payload = {};
  inputs.forEach(input => {
    const idx = input.getAttribute('data-idx');
    const field = input.getAttribute('data-field');
    const student = currentGradebookData[idx];

    if (!student || !student.student_id) return;

    if (!payload[idx]) {
      payload[idx] = { 
        student_id: student.student_id, 
        subject_id: currentSubjectId, 
        term: term, 
        subject_type: currentSubjectType,
        ...hpsValues 
      };
    }
    
    const rawValue = input.value.trim();
    payload[idx][field] = rawValue === '' ? null : parseFloat(rawValue) || 0;
  });

  try {
    const rows = Object.values(payload);
    if (rows.length) await apiFetch('/teacher/grades/batch', { method: 'POST', body: JSON.stringify({ rows }) });
    showToast('All grades saved successfully!');
    setSaveState('saved');
    loadGradebook(); 
  } catch (err) {
    showToast('Error saving grades.', 'error');
    setSaveState('dirty');   // still unsaved: let them try again
  }
}