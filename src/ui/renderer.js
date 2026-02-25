// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 11: UI RENDERING
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

// --- Console ---
function consoleOutput(text, cls = 'info') {
    const el = document.getElementById('console-output');
    const line = document.createElement('div');
    line.className = `console-line ${cls}`;
    line.textContent = text;
    el.appendChild(line);
    el.scrollTop = el.scrollHeight;
}

function clearConsole() {
    document.getElementById('console-output').innerHTML = '';
}

// --- Status bar ---
function setStatus(text) {
    document.getElementById('status-state').textContent = text;
}

// --- Controls ---
function enableControls(assembled) {
    document.getElementById('btn-step').disabled = !assembled;
    document.getElementById('btn-run').disabled = !assembled;
    document.getElementById('btn-reset').disabled = !assembled;
    updateRunButtons();
}

function updateRunButtons() {
    const isRunning = vmState.running;
    document.getElementById('btn-run').disabled = isRunning || vmState.halted || !vmState.assembled;
    document.getElementById('btn-pause').disabled = !isRunning;
    document.getElementById('btn-step').disabled = isRunning || vmState.halted || !vmState.assembled;
}

// --- Update all UI panels ---
function updateAllUI(execResult) {
    updateRegisters(execResult);
    updateFlags(execResult);
    updateGutter();
    updateSyntaxHighlight();
    updateDecode(execResult);
    updatePipeline();
    updateMemoryView();
    updateCycleInfo();
}

// --- Registers ---
let regFormat = 'hex';

function formatRegValue(val) {
    val = val >>> 0;
    switch (regFormat) {
        case 'hex': return '0x' + hex32(val);
        case 'dec': return toSigned32(val).toString();
        case 'bin': return toBin(val, 32);
    }
}

function buildRegisterTable() {
    const tbody = document.querySelector('#reg-table tbody');
    tbody.innerHTML = '';

    for (let i = 0; i < 16; i++) {
        const tr = document.createElement('tr');
        const alias = REG_ALIASES[i] ? ` <span class="alias">(${REG_ALIASES[i]})</span>` : '';
        tr.innerHTML = `
      <td class="reg-name" data-tooltip="${REG_TOOLTIPS[i]}">R${i}${alias}</td>
      <td class="reg-val" id="reg-val-${i}">${formatRegValue(cpu.registers[i])}</td>
    `;
        tbody.appendChild(tr);
    }
}

function updateRegisters(execResult) {
    for (let i = 0; i < 16; i++) {
        const el = document.getElementById(`reg-val-${i}`);
        if (!el) continue;
        el.textContent = formatRegValue(cpu.registers[i]);

        const td = el;
        if (execResult && execResult.registersChanged[i] !== undefined) {
            td.classList.add('changed');
            setTimeout(() => td.classList.remove('changed'), 600);
        }
    }
}

function updateFlags(execResult) {
    for (const flag of ['N', 'Z', 'C', 'V']) {
        const el = document.getElementById(`flag-${flag}`);
        if (!el) continue;

        if (cpu.cpsr[flag]) {
            el.classList.add('active');
        } else {
            el.classList.remove('active');
        }

        if (execResult && execResult.flagsChanged[flag] !== undefined) {
            el.classList.add('just-changed');
            setTimeout(() => el.classList.remove('just-changed'), 600);
        }
    }
}

function updateCycleInfo() {
    const el = document.getElementById('cycle-info');
    if (el) el.textContent = `Cycle: ${vmState.cycleCount}`;
}

// --- Gutter (line numbers + breakpoints + current line) ---
function updateGutter() {
    const gutter = document.getElementById('line-gutter');
    const editor = document.getElementById('code-editor');
    const lines = editor.value.split('\n');
    const currentLine = getCurrentLine();

    gutter.innerHTML = '';

    for (let i = 0; i < lines.length; i++) {
        const lineNum = i + 1;
        const div = document.createElement('div');
        div.className = 'gutter-line';

        if (lineNum === currentLine) div.classList.add('current-line');
        if (vmState.breakpoints.has(vmState.lineToAddr.get(lineNum))) {
            div.classList.add('breakpoint');
        }

        div.innerHTML = `<span class="bp-dot"></span><span class="line-num">${lineNum}</span>`;
        div.addEventListener('click', () => toggleBreakpoint(lineNum));
        gutter.appendChild(div);
    }
}

function getCurrentLine() {
    if (!vmState.assembled) return -1;
    const pc = cpu.registers[REG_PC] >>> 0;
    return vmState.addrToLine.get(pc) || -1;
}

function toggleBreakpoint(lineNum) {
    const addr = vmState.lineToAddr.get(lineNum);
    if (addr === undefined) return;

    if (vmState.breakpoints.has(addr)) {
        vmState.breakpoints.delete(addr);
    } else {
        vmState.breakpoints.add(addr);
    }
    updateGutter();
}

// --- Syntax Highlighting ---
function updateSyntaxHighlight() {
    const editor = document.getElementById('code-editor');
    const highlight = document.getElementById('code-highlight');
    const source = editor.value;
    const lines = source.split('\n');
    const currentLine = getCurrentLine();

    let html = '';

    for (let i = 0; i < lines.length; i++) {
        const lineNum = i + 1;
        let cls = 'hl-line';
        if (lineNum === currentLine) cls += ' current';
        if (vmState.errorLines.has(lineNum)) cls += ' error-line';

        html += `<span class="${cls}">${highlightLine(lines[i])}</span>`;
    }

    highlight.innerHTML = html;
}

function highlightLine(line) {
    if (!line) return ' '; // keep empty lines occupying space

    let result = '';
    let remaining = line;

    // Check for comment
    const commentIdx = findCommentStart(remaining);
    let code = commentIdx >= 0 ? remaining.slice(0, commentIdx) : remaining;
    const comment = commentIdx >= 0 ? remaining.slice(commentIdx) : '';

    // Highlight code portion
    result += highlightCode(code);

    // Highlight comment
    if (comment) {
        result += `<span class="tok-cmt">${escHtml(comment)}</span>`;
    }

    return result || ' ';
}

function findCommentStart(line) {
    // Find ; or @ not inside a string
    let inStr = false;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') inStr = !inStr;
        if (!inStr && (line[i] === ';' || line[i] === '@')) return i;
    }
    return -1;
}

function highlightCode(code) {
    if (!code.trim()) return escHtml(code);

    // Tokenize and highlight using regex
    let result = '';
    const regex = /(\.\w+)|("(?:[^"\\]|\\.)*")|(#-?(?:0x[0-9a-fA-F]+|0b[01]+|\d+))|(\b(?:R\d{1,2}|SP|LR|PC|FP|IP)\b)|(\b\w+:)|(\b[A-Za-z]\w*\b)|([,\[\]{}!])|(\s+)/g;

    let match;
    let lastIndex = 0;

    while ((match = regex.exec(code)) !== null) {
        // Add any text before this match
        if (match.index > lastIndex) {
            result += escHtml(code.slice(lastIndex, match.index));
        }

        const [full, directive, string, immediate, register, labelDef, word, punct, space] = match;

        if (directive) {
            result += `<span class="tok-dir">${escHtml(full)}</span>`;
        } else if (string) {
            result += `<span class="tok-str">${escHtml(full)}</span>`;
        } else if (immediate) {
            result += `<span class="tok-imm">${escHtml(full)}</span>`;
        } else if (register) {
            result += `<span class="tok-reg">${escHtml(full)}</span>`;
        } else if (labelDef) {
            result += `<span class="tok-lbl">${escHtml(full)}</span>`;
        } else if (word) {
            // Check if it's a mnemonic
            const upper = word.toUpperCase();
            const parsed = parseMnemonic(upper);
            if (parsed || SHIFT_TYPES.has(upper)) {
                result += `<span class="tok-kw">${escHtml(full)}</span>`;
            } else if (vmState.symbolTable && vmState.symbolTable.has(word)) {
                result += `<span class="tok-lbl">${escHtml(full)}</span>`;
            } else {
                result += escHtml(full);
            }
        } else if (punct) {
            result += `<span class="tok-punc">${escHtml(full)}</span>`;
        } else if (space) {
            result += full;
        } else {
            result += escHtml(full);
        }

        lastIndex = match.index + full.length;
    }

    if (lastIndex < code.length) {
        result += escHtml(code.slice(lastIndex));
    }

    return result;
}

function escHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// --- Instruction Decode Panel ---
function updateDecode(execResult) {
    const container = document.getElementById('decode-content');

    if (!vmState.assembled) {
        container.innerHTML = '<div class="decode-empty">Assemble your code and step through<br>to see instruction decoding here.</div>';
        return;
    }

    const pc = cpu.registers[REG_PC] >>> 0;
    // Show the instruction that was just executed (or the next one)
    let instr;
    if (execResult && vmState.lastResult) {
        // Find the instruction that was just executed
        const lastPC = pc - 4;
        instr = vmState.instructionMap.get(lastPC >>> 0);
        if (!instr && vmState.lastResult.branchTaken) {
            // After a branch, show the instruction that caused the branch
            for (const [addr, ins] of vmState.instructionMap) {
                if (ins.lineNumber === getCurrentLine()) { instr = ins; break; }
            }
        }
    }

    if (!instr) {
        instr = vmState.instructionMap.get(pc);
    }

    if (!instr) {
        container.innerHTML = '<div class="decode-empty">No instruction at current PC.</div>';
        return;
    }

    let html = '';

    // Source line
    html += `<div class="decode-source">${escHtml(instr.raw)}</div>`;

    // Condition visualization
    if (execResult && execResult.condExplanation) {
        const cls = execResult.conditionPassed ? 'passed' : 'failed';
        html += `<div class="cond-viz ${cls}">${escHtml(execResult.condExplanation)}</div>`;
    }

    // Decoded fields
    html += '<div class="decode-fields">';
    html += decodeField('Mnemonic', instr.mnemonic);
    html += decodeField('Condition', instr.condition + (instr.condition !== 'AL' ? ` (${CONDITIONS[instr.condition]?.desc || ''})` : ''));
    html += decodeField('Set Flags', instr.setFlags ? 'Yes (S)' : 'No');
    if (instr.rd !== null) html += decodeField('Rd', `R${instr.rd}` + (REG_ALIASES[instr.rd] ? ` (${REG_ALIASES[instr.rd]})` : ''));
    if (instr.rn !== null) html += decodeField('Rn', `R${instr.rn}` + (REG_ALIASES[instr.rn] ? ` (${REG_ALIASES[instr.rn]})` : ''));
    if (instr.operand2) html += decodeField('Operand2', describeOp2(instr));
    if (instr.label) html += decodeField('Target', `${instr.label} (0x${hex32(instr.offset)})`);
    if (instr.regList) html += decodeField('Reg List', `{${instr.regList.map(r => 'R' + r).join(', ')}}`);
    if (instr.swiNumber !== null) html += decodeField('SWI #', `${instr.swiNumber} — ${SWI_TABLE[instr.swiNumber]?.desc || 'Unknown'}`);
    html += '</div>';

    // Bit diagram
    html += buildBitDiagram(instr);

    // Explanation
    if (execResult && execResult.explanation) {
        html += `<div class="decode-explain">${escHtml(execResult.explanation)}</div>`;
    }

    container.innerHTML = html;
}

function decodeField(label, value) {
    return `<div class="decode-field"><span class="df-label">${escHtml(label)}</span><span class="df-value">${escHtml(value)}</span></div>`;
}

function buildBitDiagram(instr) {
    const mnem = instr.mnemonic;
    const condNum = COND_CODES_NUM[instr.condition] ?? 14;
    const condBin = toBin(condNum, 4);

    let html = '<div class="bit-diagram"><table>';

    if (DATA_PROCESSING_OPS.has(mnem) || COMPARE_OPS.has(mnem)) {
        const opcode = DP_OPCODES[mnem] ?? 0;
        const isImm = instr.operand2 && instr.operand2.type === 'immediate' ? 1 : 0;
        const S = instr.setFlags ? 1 : 0;
        const Rn = instr.rn ?? 0;
        const Rd = instr.rd ?? 0;

        html += '<tr class="bit-label"><td>31-28</td><td>27-26</td><td>25</td><td>24-21</td><td>20</td><td>19-16</td><td>15-12</td><td>11-0</td></tr>';
        html += `<tr class="bit-value"><td>${condBin}</td><td>00</td><td>${isImm}</td><td>${toBin(opcode, 4)}</td><td>${S}</td><td>${toBin(Rn, 4)}</td><td>${toBin(Rd, 4)}</td><td>${describeOp2Bits(instr)}</td></tr>`;
        html += `<tr class="bit-meaning"><td>${instr.condition}</td><td>DP</td><td>${isImm ? 'Imm' : 'Reg'}</td><td>${mnem}</td><td>${S ? 'S' : '-'}</td><td>R${Rn}</td><td>R${Rd}</td><td>${describeOp2(instr)}</td></tr>`;
    } else if (mnem === 'B' || mnem === 'BL') {
        const L = mnem === 'BL' ? 1 : 0;
        html += '<tr class="bit-label"><td>31-28</td><td>27-25</td><td>24</td><td>23-0</td></tr>';
        html += `<tr class="bit-value"><td>${condBin}</td><td>101</td><td>${L}</td><td>offset</td></tr>`;
        html += `<tr class="bit-meaning"><td>${instr.condition}</td><td>Branch</td><td>${L ? 'Link' : '-'}</td><td>${instr.label || hex32(instr.offset || 0)}</td></tr>`;
    } else if (MEMORY_SINGLE_OPS.has(mnem)) {
        const isLoad = mnem.startsWith('LDR') ? 1 : 0;
        const isByte = mnem.includes('B') ? 1 : 0;
        const Rn = instr.rn ?? 0;
        const Rd = instr.rd ?? 0;
        html += '<tr class="bit-label"><td>31-28</td><td>27-26</td><td>25</td><td>24</td><td>23</td><td>22</td><td>21</td><td>20</td><td>19-16</td><td>15-12</td><td>11-0</td></tr>';
        html += `<tr class="bit-value"><td>${condBin}</td><td>01</td><td>I</td><td>P</td><td>U</td><td>${isByte}</td><td>W</td><td>${isLoad}</td><td>${toBin(Rn, 4)}</td><td>${toBin(Rd, 4)}</td><td>offset</td></tr>`;
        html += `<tr class="bit-meaning"><td>${instr.condition}</td><td>Mem</td><td></td><td></td><td></td><td>${isByte ? 'B' : 'W'}</td><td></td><td>${isLoad ? 'L' : 'S'}</td><td>R${Rn}</td><td>R${Rd}</td><td>${describeOp2(instr)}</td></tr>`;
    } else {
        // Generic
        html += '<tr class="bit-label"><td>31-28</td><td>27-0</td></tr>';
        html += `<tr class="bit-value"><td>${condBin}</td><td>...</td></tr>`;
        html += `<tr class="bit-meaning"><td>${instr.condition}</td><td>${mnem}</td></tr>`;
    }

    html += '</table></div>';
    return html;
}

function describeOp2Bits(instr) {
    const op2 = instr.operand2;
    if (!op2) return '000000000000';
    if (op2.type === 'immediate') {
        return toBin(op2.value & 0xFFF, 12);
    }
    return toBin(op2.rm || 0, 4) + '00000000';
}

// --- Pipeline Visualization ---
function updatePipeline() {
    const fetchEl = document.getElementById('pipe-fetch');
    const decodeEl = document.getElementById('pipe-decode');
    const executeEl = document.getElementById('pipe-execute');

    const h = vmState.pipelineHistory;
    const len = h.length;

    const getLabel = (entry) => {
        if (!entry) return null;
        return entry.instr;
    };

    // Execute = instruction that just completed (len-1)
    // Decode = previous instruction (len-2)... illustrative only
    // Fetch = next instruction to execute

    const executeInstr = len >= 1 ? getLabel(h[len - 1]) : null;
    const decodeInstr = len >= 2 ? getLabel(h[len - 2]) : null;

    // Fetch: what's at current PC
    let fetchInstr = null;
    const pc = cpu.registers[REG_PC] >>> 0;
    const nextInstr = vmState.instructionMap.get(pc);
    if (nextInstr && !vmState.halted) {
        fetchInstr = nextInstr.raw;
    }

    setStageContent(fetchEl, fetchInstr, len > 0 && h[len - 1]?.branchTaken ? 'flush' : null);
    setStageContent(decodeEl, decodeInstr, null);
    setStageContent(executeEl, executeInstr, null);
}

function setStageContent(el, text, specialClass) {
    if (!text) {
        el.textContent = '—';
        el.className = 'stage-instr empty';
    } else if (specialClass === 'flush') {
        el.textContent = text;
        el.className = 'stage-instr';
    } else {
        el.textContent = text;
        el.className = 'stage-instr';
    }
}

// --- Memory View ---
let memViewStart = 0;
const MEM_ROWS = 10;

function updateMemoryView() {
    const container = document.getElementById('memory-view');
    let html = '';

    for (let row = 0; row < MEM_ROWS; row++) {
        const addr = memViewStart + row * 16;
        if (addr >= MEMORY_SIZE) break;

        html += '<div class="mem-row">';
        html += `<span class="mem-addr">0x${hex32(addr)}</span>`;
        html += '<span class="mem-hex">';

        let ascii = '';
        for (let col = 0; col < 16; col++) {
            const byteAddr = addr + col;
            if (byteAddr >= MEMORY_SIZE) break;
            const b = cpu.memory[byteAddr];
            let cls = 'mem-byte';
            if (b === 0) cls += ' zero';
            if (vmState.memHighlightReads.has(byteAddr)) cls += ' read-hl';
            if (vmState.memHighlightWrites.has(byteAddr)) cls += ' write-hl';

            html += `<span class="${cls}">${hex8(b)}</span>`;
            ascii += (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.';
        }

        html += '</span>';
        html += `<span class="mem-ascii">${escHtml(ascii)}</span>`;
        html += '</div>';
    }

    container.innerHTML = html;
}

function jumpMemory(addrStr) {
    let addr = parseInt(addrStr, 16);
    if (isNaN(addr)) addr = parseInt(addrStr, 10);
    if (isNaN(addr) || addr < 0) addr = 0;
    addr = addr & ~0xF; // Align to 16
    memViewStart = Math.min(addr, MEMORY_SIZE - MEM_ROWS * 16);
    updateMemoryView();
}
