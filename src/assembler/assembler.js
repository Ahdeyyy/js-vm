// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 7: ASSEMBLER
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

function parseRegister(tok) {
    if (!tok) return null;
    const t = tok.trim().toUpperCase();
    // Named aliases
    if (t === 'SP') return 13;
    if (t === 'LR') return 14;
    if (t === 'PC') return 15;
    if (t === 'FP') return 11;
    if (t === 'IP') return 12;
    const m = t.match(/^R(\d+)$/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    if (n < 0 || n > 15) return null;
    return n;
}

function parseImmediate(tok) {
    if (!tok) return null;
    const t = tok.trim();
    let s = t;
    if (s.startsWith('#')) s = s.slice(1).trim();
    if (s.startsWith('-')) {
        const val = parsePositiveImm(s.slice(1));
        return val !== null ? (-val) & 0xFFFFFFFF : null;
    }
    return parsePositiveImm(s);
}

function parsePositiveImm(s) {
    if (s.startsWith('0x') || s.startsWith('0X')) {
        const v = parseInt(s, 16);
        return isNaN(v) ? null : v >>> 0;
    }
    if (s.startsWith('0b') || s.startsWith('0B')) {
        const v = parseInt(s.slice(2), 2);
        return isNaN(v) ? null : v >>> 0;
    }
    const v = parseInt(s, 10);
    return isNaN(v) ? null : v >>> 0;
}

function parseMnemonic(token) {
    // Returns { mnemonic, condition, setFlags } or null
    const t = token.toUpperCase();

    // Try longest-first matching to handle priority mnemonics
    // Sort all mnemonics by length descending for correct matching
    const sorted = [...ALL_MNEMONICS].sort((a, b) => b.length - a.length);

    for (const mnem of sorted) {
        if (!t.startsWith(mnem)) continue;
        const rest = t.slice(mnem.length);

        // rest can be: '', 'S', 'EQ', 'EQS', 'NE', 'NES', etc.
        if (rest === '') {
            return { mnemonic: mnem, condition: 'AL', setFlags: false };
        }
        if (rest === 'S' && !COMPARE_OPS.has(mnem)) {
            return { mnemonic: mnem, condition: 'AL', setFlags: true };
        }

        // Try condition suffix
        for (const cond of COND_SUFFIXES) {
            if (rest === cond) {
                return { mnemonic: mnem, condition: cond, setFlags: COMPARE_OPS.has(mnem) };
            }
            if (rest === cond + 'S' && !COMPARE_OPS.has(mnem)) {
                return { mnemonic: mnem, condition: cond, setFlags: true };
            }
        }
    }

    return null;
}

function parseShiftedOperand(tokens) {
    // tokens: after the comma following Rm, e.g., ['LSL', '#2'] or ['LSR', 'R3']
    if (tokens.length === 0) return null;

    const shiftStr = tokens[0].toUpperCase().trim();
    if (!SHIFT_TYPES.has(shiftStr)) return null;

    if (shiftStr === 'RRX') {
        return { shiftType: 'RRX', shiftAmount: 1, shiftRegister: null };
    }

    if (tokens.length < 2) return null;
    const amtStr = tokens[1].trim();

    const reg = parseRegister(amtStr);
    if (reg !== null) {
        return { shiftType: shiftStr, shiftAmount: null, shiftRegister: reg };
    }

    const imm = parseImmediate(amtStr);
    if (imm !== null) {
        return { shiftType: shiftStr, shiftAmount: imm, shiftRegister: null };
    }

    return null;
}

function parseOperand2(str) {
    // Parse flexible operand2: #imm, Rm, Rm LSL #n, Rm LSL Rs
    const s = str.trim();

    // Immediate
    if (s.startsWith('#') || s.startsWith('=')) {
        const val = parseImmediate(s.startsWith('=') ? '#' + s.slice(1) : s);
        if (val === null) return null;
        return { type: 'immediate', value: val >>> 0 };
    }

    // Split by comma to check for shift
    const parts = s.split(/\s*,\s*/);
    const rm = parseRegister(parts[0]);
    if (rm === null) {
        // Try as plain number (for backwards compat)
        const v = parseImmediate('#' + s);
        if (v !== null) return { type: 'immediate', value: v >>> 0 };
        return null;
    }

    if (parts.length === 1) {
        return { type: 'register', rm, shiftType: null, shiftAmount: 0, shiftRegister: null };
    }

    // parts[1] should be like "LSL #2" or "LSR R3"
    const shiftParts = parts[1].trim().split(/\s+/);
    const shift = parseShiftedOperand(shiftParts);
    if (!shift) return null;

    return {
        type: 'shifted_register',
        rm,
        ...shift
    };
}

function parseRegisterList(str) {
    // Parse {R0, R1, R3-R5, LR} → [0, 1, 3, 4, 5, 14]
    const s = str.replace(/[{}]/g, '').trim();
    const regs = [];
    const parts = s.split(/\s*,\s*/);

    for (const part of parts) {
        if (part.includes('-')) {
            const [startStr, endStr] = part.split('-');
            const start = parseRegister(startStr.trim());
            const end = parseRegister(endStr.trim());
            if (start === null || end === null || start > end) return null;
            for (let i = start; i <= end; i++) regs.push(i);
        } else {
            const r = parseRegister(part.trim());
            if (r === null) return null;
            regs.push(r);
        }
    }

    return [...new Set(regs)].sort((a, b) => a - b);
}

function tokenizeOperands(operandStr) {
    // Smart comma-split that respects brackets
    const result = [];
    let current = '';
    let depth = 0;

    for (const ch of operandStr) {
        if (ch === '[' || ch === '{') depth++;
        if (ch === ']' || ch === '}') depth--;
        if (ch === ',' && depth === 0) {
            result.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) result.push(current.trim());
    return result;
}

function assemble(source) {
    const lines = source.split('\n');
    const symbolTable = new Map();
    const equTable = new Map();
    const instructions = [];
    const errors = [];

    // Preprocess: resolve .equ
    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const noComment = raw.split(';')[0].split('@')[0].trim();
        const equMatch = noComment.match(/^\.equ\s+(\w+)\s*,\s*(.+)$/i);
        if (equMatch) {
            const name = equMatch[1].toUpperCase();
            const val = parseImmediate('#' + equMatch[2].trim());
            if (val !== null) {
                equTable.set(name, val);
            } else {
                errors.push({ line: i + 1, msg: `Invalid .equ value: ${equMatch[2]}` });
            }
        }
    }

    // Pass 1: Collect symbols
    let currentSection = 'text';
    let textAddr = TEXT_BASE;
    let dataAddr = DATA_BASE;

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const noComment = raw.split(';')[0].split('@')[0].trim();
        if (!noComment) continue;

        // Check for label
        let line = noComment;
        const labelMatch = line.match(/^(\w+)\s*:\s*/);
        if (labelMatch) {
            const label = labelMatch[1];
            const addr = currentSection === 'text' ? textAddr : dataAddr;
            symbolTable.set(label, addr);
            line = line.slice(labelMatch[0].length).trim();
            if (!line) continue;
        }

        // Directives
        const upper = line.toUpperCase().trim();
        if (upper === '.TEXT') { currentSection = 'text'; continue; }
        if (upper === '.DATA') { currentSection = 'data'; continue; }
        if (upper.startsWith('.GLOBAL') || upper.startsWith('.GLOBL')) continue;
        if (upper.startsWith('.EQU')) continue;
        if (upper.startsWith('.ALIGN')) {
            const alignVal = parseInt(upper.split(/\s+/)[1]) || 4;
            if (currentSection === 'data') {
                dataAddr = (dataAddr + alignVal - 1) & ~(alignVal - 1);
            }
            continue;
        }
        if (upper.startsWith('.WORD') || upper.startsWith('.LONG')) {
            if (currentSection === 'data') dataAddr += 4;
            else textAddr += 4;
            continue;
        }
        if (upper.startsWith('.ASCIZ') || upper.startsWith('.ASCII') || upper.startsWith('.STRING')) {
            const strMatch = line.match(/"([^"]*)"/);
            if (strMatch) {
                const len = strMatch[1].length + (upper.startsWith('.ASCII') ? 0 : 1);
                dataAddr += len;
                // Align to 4 bytes
                dataAddr = (dataAddr + 3) & ~3;
            }
            continue;
        }
        if (upper.startsWith('.BYTE')) {
            dataAddr += 1;
            continue;
        }
        if (upper.startsWith('.HALF') || upper.startsWith('.HWORD')) {
            dataAddr += 2;
            continue;
        }
        if (upper.startsWith('.SPACE') || upper.startsWith('.SKIP')) {
            const size = parseInt(upper.split(/\s+/)[1]) || 0;
            dataAddr += size;
            continue;
        }

        // Must be an instruction
        if (currentSection === 'text') {
            textAddr += 4;
        }
    }

    // Pass 2: Parse instructions and write data
    currentSection = 'text';
    textAddr = TEXT_BASE;
    dataAddr = DATA_BASE;

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const lineNum = i + 1;
        const noComment = raw.split(';')[0].split('@')[0].trim();
        if (!noComment) continue;

        let line = noComment;
        // Strip label
        const labelMatch = line.match(/^(\w+)\s*:\s*/);
        if (labelMatch) {
            line = line.slice(labelMatch[0].length).trim();
            if (!line) continue;
        }

        // Directives
        const upper = line.toUpperCase().trim();
        if (upper === '.TEXT') { currentSection = 'text'; continue; }
        if (upper === '.DATA') { currentSection = 'data'; continue; }
        if (upper.startsWith('.GLOBAL') || upper.startsWith('.GLOBL')) continue;
        if (upper.startsWith('.EQU')) continue;
        if (upper.startsWith('.ALIGN')) {
            const alignVal = parseInt(upper.split(/\s+/)[1]) || 4;
            if (currentSection === 'data') {
                dataAddr = (dataAddr + alignVal - 1) & ~(alignVal - 1);
            }
            continue;
        }

        if (upper.startsWith('.WORD') || upper.startsWith('.LONG')) {
            const valStr = line.split(/\s+/).slice(1).join(' ').trim();
            let val = parseImmediate('#' + valStr);
            if (val === null && symbolTable.has(valStr)) {
                val = symbolTable.get(valStr);
            }
            if (val === null && equTable.has(valStr.toUpperCase())) {
                val = equTable.get(valStr.toUpperCase());
            }
            if (val === null) {
                errors.push({ line: lineNum, msg: `Cannot resolve .word value: ${valStr}` });
                val = 0;
            }
            const addr = currentSection === 'data' ? dataAddr : textAddr;
            cpu.writeWord(addr, val);
            if (currentSection === 'data') dataAddr += 4;
            else textAddr += 4;
            continue;
        }

        if (upper.startsWith('.ASCIZ') || upper.startsWith('.ASCII') || upper.startsWith('.STRING')) {
            const strMatch = line.match(/"([^"]*)"/);
            if (strMatch) {
                const str = strMatch[1];
                for (let j = 0; j < str.length; j++) {
                    cpu.writeByte(dataAddr + j, str.charCodeAt(j));
                }
                const isNullTerm = !upper.startsWith('.ASCII');
                if (isNullTerm) {
                    cpu.writeByte(dataAddr + str.length, 0);
                }
                const len = str.length + (isNullTerm ? 1 : 0);
                dataAddr += len;
                dataAddr = (dataAddr + 3) & ~3;
            }
            continue;
        }

        if (upper.startsWith('.BYTE')) {
            const valStr = line.split(/\s+/).slice(1).join(' ').trim();
            const val = parseImmediate('#' + valStr) || 0;
            cpu.writeByte(dataAddr, val);
            dataAddr += 1;
            continue;
        }
        if (upper.startsWith('.HALF') || upper.startsWith('.HWORD')) {
            const valStr = line.split(/\s+/).slice(1).join(' ').trim();
            const val = parseImmediate('#' + valStr) || 0;
            cpu.writeHalfword(dataAddr, val);
            dataAddr += 2;
            continue;
        }
        if (upper.startsWith('.SPACE') || upper.startsWith('.SKIP')) {
            const size = parseInt(upper.split(/\s+/)[1]) || 0;
            dataAddr += size;
            continue;
        }

        if (currentSection !== 'text') continue;

        // Parse instruction
        try {
            const instr = parseInstruction(line, lineNum, textAddr, symbolTable, equTable);
            if (instr) {
                instr.raw = raw.trim();
                instructions.push(instr);
                textAddr += 4;
            }
        } catch (e) {
            errors.push({ line: lineNum, msg: e.message });
            textAddr += 4; // still advance to keep alignment
        }
    }

    return { instructions, symbolTable, errors, textEnd: textAddr, dataEnd: dataAddr };
}

function parseInstruction(line, lineNum, addr, symbolTable, equTable) {
    const tokens = line.trim().split(/\s+/);
    if (tokens.length === 0 || !tokens[0]) return null;

    const parsed = parseMnemonic(tokens[0]);
    if (!parsed) {
        throw new AssemblerError(
            `Line ${lineNum}: Unknown instruction '${tokens[0]}'. Check spelling or refer to the supported instruction set.`,
            lineNum
        );
    }

    const { mnemonic, condition, setFlags } = parsed;
    const operandStr = tokens.slice(1).join(' ');
    const operands = tokenizeOperands(operandStr);

    const instr = {
        address: addr,
        condition,
        mnemonic,
        setFlags,
        rd: null,
        rn: null,
        rm: null,
        operand2: null,
        offset: null,
        regList: null,
        label: null,
        raw: line,
        lineNumber: lineNum,
        writeback: false,
        preIndex: true,
        addressMode: 'IA',
        swiNumber: null
    };

    try {
        if (DATA_PROCESSING_OPS.has(mnemonic)) {
            parseDataProcessing(instr, mnemonic, operands, lineNum, equTable);
        } else if (COMPARE_OPS.has(mnemonic)) {
            parseCompare(instr, mnemonic, operands, lineNum, equTable);
        } else if (MULTIPLY_OPS.has(mnemonic)) {
            parseMultiply(instr, mnemonic, operands, lineNum);
        } else if (MEMORY_SINGLE_OPS.has(mnemonic)) {
            parseMemoryAccess(instr, mnemonic, operands, lineNum, symbolTable, equTable);
        } else if (MEMORY_BLOCK_OPS.has(mnemonic)) {
            parseBlockTransfer(instr, mnemonic, operands, lineNum, tokens[0]);
        } else if (STACK_OPS.has(mnemonic)) {
            parseStackOp(instr, mnemonic, operands, lineNum);
        } else if (BRANCH_OPS.has(mnemonic)) {
            parseBranch(instr, mnemonic, operands, lineNum, symbolTable, addr);
        } else if (SYSTEM_OPS.has(mnemonic)) {
            parseSWI(instr, operands, lineNum, equTable);
        }
    } catch (e) {
        throw new AssemblerError(`Line ${lineNum}: ${e.message}`, lineNum);
    }

    return instr;
}

function resolveValue(tok, equTable) {
    if (!tok) return null;
    const t = tok.trim().replace(/^#/, '');
    if (equTable && equTable.has(t.toUpperCase())) {
        return equTable.get(t.toUpperCase());
    }
    return parseImmediate('#' + t);
}

function parseDataProcessing(instr, mnem, operands, lineNum, equTable) {
    if (mnem === 'MOV' || mnem === 'MVN') {
        if (operands.length < 2) throw new Error(`${mnem} requires 2 operands: ${mnem} Rd, Operand2`);
        instr.rd = parseRegister(operands[0]);
        if (instr.rd === null) throw new Error(`Invalid destination register: ${operands[0]}`);

        // operand2 could be in multiple comma-separated parts (e.g., R1, LSL #2)
        const op2str = operands.slice(1).join(', ');
        instr.operand2 = parseOperand2(op2str);
        if (!instr.operand2) {
            // Try as .equ constant
            const val = resolveValue(operands[1], equTable);
            if (val !== null) {
                instr.operand2 = { type: 'immediate', value: val >>> 0 };
            } else {
                throw new Error(`Invalid operand2: ${op2str}`);
            }
        }
    } else {
        // ADD, SUB, etc.: Rd, Rn, Operand2
        if (operands.length < 3) {
            // Allow 2-operand form: ADD Rd, Operand2 (Rd = Rn = Rd)
            if (operands.length === 2) {
                instr.rd = parseRegister(operands[0]);
                instr.rn = instr.rd;
                if (instr.rd === null) throw new Error(`Invalid register: ${operands[0]}`);
                const op2str = operands.slice(1).join(', ');
                instr.operand2 = parseOperand2(op2str);
                if (!instr.operand2) {
                    const val = resolveValue(operands[1], equTable);
                    if (val !== null) instr.operand2 = { type: 'immediate', value: val >>> 0 };
                    else throw new Error(`Invalid operand2: ${op2str}`);
                }
                return;
            }
            throw new Error(`${mnem} requires at least 2 operands: ${mnem} Rd, Rn, Operand2`);
        }
        instr.rd = parseRegister(operands[0]);
        instr.rn = parseRegister(operands[1]);
        if (instr.rd === null) throw new Error(`Invalid destination register: ${operands[0]}`);
        if (instr.rn === null) throw new Error(`Invalid first operand register: ${operands[1]}`);

        const op2str = operands.slice(2).join(', ');
        instr.operand2 = parseOperand2(op2str);
        if (!instr.operand2) {
            const val = resolveValue(operands[2], equTable);
            if (val !== null) instr.operand2 = { type: 'immediate', value: val >>> 0 };
            else throw new Error(`Invalid operand2: ${op2str}`);
        }
    }
}

function parseCompare(instr, mnem, operands, lineNum, equTable) {
    instr.setFlags = true; // Always set flags
    if (operands.length < 2) throw new Error(`${mnem} requires 2 operands: ${mnem} Rn, Operand2`);

    instr.rn = parseRegister(operands[0]);
    if (instr.rn === null) throw new Error(`Invalid register: ${operands[0]}`);

    const op2str = operands.slice(1).join(', ');
    instr.operand2 = parseOperand2(op2str);
    if (!instr.operand2) {
        const val = resolveValue(operands[1], equTable);
        if (val !== null) instr.operand2 = { type: 'immediate', value: val >>> 0 };
        else throw new Error(`Invalid operand2: ${op2str}`);
    }
}

function parseMultiply(instr, mnem, operands, lineNum) {
    if (mnem === 'MUL') {
        if (operands.length < 3) throw new Error('MUL requires 3 operands: MUL Rd, Rm, Rs');
        instr.rd = parseRegister(operands[0]);
        instr.rm = parseRegister(operands[1]);
        const rs = parseRegister(operands[2]);
        if (instr.rd === null || instr.rm === null || rs === null) {
            throw new Error('Invalid register in MUL operands');
        }
        instr.operand2 = { type: 'register', rm: rs, shiftType: null, shiftAmount: 0, shiftRegister: null };
    } else if (mnem === 'MLA') {
        if (operands.length < 4) throw new Error('MLA requires 4 operands: MLA Rd, Rm, Rs, Rn');
        instr.rd = parseRegister(operands[0]);
        instr.rm = parseRegister(operands[1]);
        const rs = parseRegister(operands[2]);
        instr.rn = parseRegister(operands[3]);
        if (instr.rd === null || instr.rm === null || rs === null || instr.rn === null) {
            throw new Error('Invalid register in MLA operands');
        }
        instr.operand2 = { type: 'register', rm: rs, shiftType: null, shiftAmount: 0, shiftRegister: null };
    }
}

function parseMemoryAccess(instr, mnem, operands, lineNum, symbolTable, equTable) {
    if (operands.length < 2) throw new Error(`${mnem} requires at least 2 operands`);

    instr.rd = parseRegister(operands[0]);
    if (instr.rd === null) throw new Error(`Invalid register: ${operands[0]}`);

    // Rejoin remaining operands
    const addrStr = operands.slice(1).join(', ').trim();

    // Check for =label (literal load)
    if (addrStr.startsWith('=')) {
        const lbl = addrStr.slice(1).trim();
        let val = null;
        if (symbolTable.has(lbl)) {
            val = symbolTable.get(lbl);
        } else {
            val = parseImmediate('#' + lbl);
        }
        if (val === null && equTable && equTable.has(lbl.toUpperCase())) {
            val = equTable.get(lbl.toUpperCase());
        }
        if (val === null) {
            throw new Error(`Cannot resolve literal: ${lbl}`);
        }
        // Convert to MOV if possible, else use immediate load
        instr.mnemonic = 'MOV';
        instr.rn = null;
        instr.operand2 = { type: 'immediate', value: val >>> 0 };
        return;
    }

    // [Rn], [Rn, #offset], [Rn, Rm], [Rn, #offset]!, etc.
    const bracketMatch = addrStr.match(/^\[([^\]]+)\](!?)(\s*,\s*(.+))?$/);
    if (!bracketMatch) {
        // Maybe a label reference? LDR R0, label
        if (symbolTable.has(addrStr)) {
            // pseudo instruction: set up as [PC-relative] or just direct address
            instr.rn = null;
            instr.operand2 = { type: 'immediate', value: symbolTable.get(addrStr) >>> 0 };
            instr.preIndex = true;
            instr._directAddress = true;
            return;
        }
        throw new Error(`Invalid memory address format: ${addrStr}`);
    }

    const insideBracket = bracketMatch[1].trim();
    const writeback = bracketMatch[2] === '!';
    const postIndex = bracketMatch[4] ? bracketMatch[4].trim() : null;

    if (postIndex) {
        // Post-indexed: [Rn], #offset or [Rn], Rm
        instr.preIndex = false;
        instr.rn = parseRegister(insideBracket);
        if (instr.rn === null) throw new Error(`Invalid base register: ${insideBracket}`);

        instr.operand2 = parseOperand2(postIndex);
        if (!instr.operand2) {
            const val = resolveValue(postIndex, equTable);
            if (val !== null) instr.operand2 = { type: 'immediate', value: val >>> 0 };
            else throw new Error(`Invalid post-index value: ${postIndex}`);
        }
        instr.writeback = true; // Post-index always writes back
        return;
    }

    // Pre-indexed: [Rn] or [Rn, #offset] or [Rn, Rm] or [Rn, Rm, LSL #n]
    instr.preIndex = true;
    instr.writeback = writeback;

    const innerParts = tokenizeOperands(insideBracket);
    instr.rn = parseRegister(innerParts[0]);
    if (instr.rn === null) throw new Error(`Invalid base register: ${innerParts[0]}`);

    if (innerParts.length === 1) {
        instr.operand2 = { type: 'immediate', value: 0 };
    } else {
        const op2str = innerParts.slice(1).join(', ');
        instr.operand2 = parseOperand2(op2str);
        if (!instr.operand2) {
            const val = resolveValue(innerParts[1], equTable);
            if (val !== null) instr.operand2 = { type: 'immediate', value: val >>> 0 };
            else throw new Error(`Invalid offset: ${op2str}`);
        }
    }
}

function parseBlockTransfer(instr, mnem, operands, lineNum, fullToken) {
    // Parse addressing mode from the token (e.g., LDMIA, STMDB)
    const upper = fullToken.toUpperCase();
    // Remove condition suffix to get the mode
    let modeStr = upper.replace(/^(LDM|STM)/, '');
    // Remove condition
    for (const c of COND_SUFFIXES) {
        if (modeStr.startsWith(c)) {
            modeStr = modeStr.slice(c.length);
            break;
        }
    }

    instr.addressMode = modeStr || 'IA';
    if (!['IA', 'IB', 'DA', 'DB', 'FD', 'FA', 'ED', 'EA'].includes(instr.addressMode)) {
        instr.addressMode = 'IA';
    }

    // Map stack modes to regular modes
    if (mnem === 'LDM') {
        const stackMap = { 'FD': 'IA', 'FA': 'DA', 'ED': 'IB', 'EA': 'DB' };
        if (stackMap[instr.addressMode]) instr.addressMode = stackMap[instr.addressMode];
    } else {
        const stackMap = { 'FD': 'DB', 'FA': 'IB', 'ED': 'DA', 'EA': 'IA' };
        if (stackMap[instr.addressMode]) instr.addressMode = stackMap[instr.addressMode];
    }

    if (operands.length < 2) throw new Error(`${mnem} requires base register and register list`);

    const baseStr = operands[0].trim().replace('!', '');
    instr.rn = parseRegister(baseStr);
    if (instr.rn === null) throw new Error(`Invalid base register: ${operands[0]}`);
    instr.writeback = operands[0].includes('!');

    const regListStr = operands.slice(1).join(', ');
    instr.regList = parseRegisterList(regListStr);
    if (!instr.regList || instr.regList.length === 0) {
        throw new Error(`Invalid register list: ${regListStr}`);
    }
}

function parseStackOp(instr, mnem, operands, lineNum) {
    if (operands.length < 1) throw new Error(`${mnem} requires a register list`);

    const regListStr = operands.join(', ');
    instr.regList = parseRegisterList(regListStr);
    if (!instr.regList || instr.regList.length === 0) {
        throw new Error(`Invalid register list: ${regListStr}`);
    }

    instr.rn = REG_SP;
    instr.writeback = true;

    if (mnem === 'PUSH') {
        instr.mnemonic = 'STM';
        instr.addressMode = 'DB';
    } else { // POP
        instr.mnemonic = 'LDM';
        instr.addressMode = 'IA';
    }
}

function parseBranch(instr, mnem, operands, lineNum, symbolTable, currentAddr) {
    if (mnem === 'BX') {
        if (operands.length < 1) throw new Error('BX requires a register operand');
        instr.rm = parseRegister(operands[0]);
        if (instr.rm === null) throw new Error(`Invalid register: ${operands[0]}`);
        return;
    }

    // B or BL
    if (operands.length < 1) throw new Error(`${mnem} requires a target label or address`);
    const target = operands[0].trim();

    if (symbolTable.has(target)) {
        instr.label = target;
        instr.offset = symbolTable.get(target);
    } else {
        // Try as immediate address
        const addr = parseImmediate('#' + target);
        if (addr !== null) {
            instr.offset = addr;
        } else {
            throw new Error(`Unknown label '${target}'. Make sure you've defined it with '${target}:' in your code.`);
        }
    }
}

function parseSWI(instr, operands, lineNum, equTable) {
    if (operands.length < 1) throw new Error('SWI requires an interrupt number');
    let val = parseImmediate('#' + operands[0].trim());
    if (val === null) val = resolveValue(operands[0], equTable);
    if (val === null) throw new Error(`Invalid SWI number: ${operands[0]}`);
    instr.swiNumber = val;
}
