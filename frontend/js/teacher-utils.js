// js/teacher-utils.js
let currentSubjectType = 'Core Subjects';

const SUBJECT_WEIGHTS = {            
  'Academic Electives':                         [0.20, 0.50, 0.30],
  'Arts Apprenticeship':                        [0.15, 0.70, 0.15],
  'Arts, Sports, Health and Wellness Electives':[0.20, 0.60, 0.20],
  'Core Subjects':                              [0.20, 0.50, 0.30],
  'Creative Production and Innovation':         [0.15, 0.70, 0.15],
  'Design and Innovation':                      [0.40, 0.60, 0],
  'Field Exposure':                             [0.15, 0.70, 0.15],
  'Research Electives':                         [0.40, 0.60, 0],
  'Specialized':                                [0.25, 0.45, 0.30],   // SHS (ECR-G12): one term only
  'TechPro Electives':                          [0.15, 0.65, 0.20],
  'Work Immersion':                             [0.20, 0.80, 0]
};

const TRANSMUTATION = [
  [99.49,100],[98.31,99],[97.13,98],[95.95,97],[94.77,96],[93.59,95],[92.41,94],[91.23,93],
  [90.05,92],[88.87,91],[87.69,90],[86.51,89],[85.33,88],[84.15,87],[82.97,86],[81.79,85],
  [80.61,84],[79.43,83],[78.25,82],[77.07,81],[75.89,80],[74.71,79],[73.53,78],[72.35,77],
  [71.17,76],[69.99,75],[65.33,74],[60.66,73],[56,72],[51.33,71],[46.66,70],[42,69],
  [37.33,68],[32.67,67],[28,66],[23.34,65],[18.67,64],[14,63],[9.34,62],[4.67,61],[0,60]
];

// Exam component: Summative Test 1 (ex1) 30%, Summative Exam 2 (ex2) 30%, Term Exam (ex3) 40%
const EXAM_PARTS = [0.30, 0.30, 0.40];

// Returns the exam percentage score (0-100). Parts with no highest possible score yet are left out
// and the remaining weights are scaled up to 100%.
function examPercent(scores, hps) {
  let sum = 0, used = 0;
  EXAM_PARTS.forEach((w, i) => {
    if (hps[i] > 0) { sum += (scores[i] || 0) / hps[i] * w; used += w; }
  });
  return used === 0 ? 0 : sum / used * 100;
}

function transmute(initial) {
  for (const [min, grade] of TRANSMUTATION) if (initial > min) return grade;
  return 0;
}

function getDescriptor(term) {
  if (term > 89) return 'Advancing';
  if (term > 79) return 'Benchmarking';
  if (term > 74) return 'Connecting';
  if (term > 64) return 'Developing';
  if (term > 0)  return 'Emerging';
  return '';
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${type === 'success' ? '✅' : type === 'error' ? '❌' : '⚠️'}</span> ${message}`;
  container.appendChild(toast);
  setTimeout(() => { toast.style.opacity = '0'; toast.style.transform = 'translateX(100%)'; setTimeout(() => toast.remove(), 300); }, 3000);
}

// --- ATTENDANCE MATH ---
const LATES_PER_ABSENCE = 3;   // browser copy: keep equal to LATES_PER_ABSENCE in routes/atRisk.js
const EXCUSED_COUNTS_AS_ABSENT = false;

function computeAttendance({ present = 0, late = 0, excused = 0, absent = 0 } = {}) {
  present = +present || 0; late = +late || 0; excused = +excused || 0; absent = +absent || 0;
  const converted = Math.floor(late / LATES_PER_ABSENCE);          
  return {
    present: present + late - converted,                           
    absent: absent + converted + (EXCUSED_COUNTS_AS_ABSENT ? excused : 0),
    late, excused, converted
  };
}

// --- MALE / FEMALE GROUPING (mirrors the class-record .xlsx) ---
const normalizeGender = g => String(g || '').trim().toLowerCase().startsWith('f') ? 'female' : 'male'; // same rule as routes/teacher.js

// rows = rows to show (after search), allRows = full class list (keeps numbering stable while searching)
function renderByGender(rows, allRows, colspan, rowFn) {
  const isF = r => normalizeGender(r.gender) === 'female';
  return [['MALE', r => !isF(r), 'male'], ['FEMALE', isF, 'female']].map(([label, test, cls]) => {
    const shown = rows.filter(test);
    if (!shown.length) return '';
    const all = allRows.filter(test);
    return `<tr class="gender-row ${cls}"><td colspan="${colspan}">${label} <span class="gender-count">(${shown.length})</span></td></tr>`
         + shown.map(r => rowFn(r, all.indexOf(r) + 1)).join('');
  }).join('');
}