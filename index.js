// ═══════════════════════════════════════════════════════════════════════════
//  ARM VM — Educational ARM Assembly Virtual Machine
//  A comprehensive ARMv4/v7-style simulator with step-through visualization
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 1: CONSTANTS & CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════

const MEMORY_SIZE = 1048576; // 1 MB
const TEXT_BASE = 0x00000000;
const DATA_BASE = 0x00010000;
const STACK_TOP = 0x000FFFFF;

const REG_SP = 13;
const REG_LR = 14;
const REG_PC = 15;

const REG_ALIASES = {
    13: 'SP', 14: 'LR', 15: 'PC'
};

const REG_TOOLTIPS = {
    0: 'General purpose register',
    1: 'General purpose register',
    2: 'General purpose register',
    3: 'General purpose register',
    4: 'General purpose register (callee-saved)',
    5: 'General purpose register (callee-saved)',
    6: 'General purpose register (callee-saved)',
    7: 'General purpose register (callee-saved)',
    8: 'General purpose register (callee-saved)',
    9: 'General purpose register (callee-saved)',
    10: 'General purpose register (callee-saved)',
    11: 'Frame Pointer (FP) — callee-saved',
    12: 'Intra-Procedure-call scratch register (IP)',
    13: 'Stack Pointer (SP) — points to top of stack',
    14: 'Link Register (LR) — return address for BL',
    15: 'Program Counter (PC) — address of next instruction'
};

// Condition codes
const CONDITIONS = {
    'EQ': { test: (f) => f.Z, desc: 'Equal (Z=1)' },
    'NE': { test: (f) => !f.Z, desc: 'Not equal (Z=0)' },
    'CS': { test: (f) => f.C, desc: 'Carry set / Unsigned ≥ (C=1)' },
    'HS': { test: (f) => f.C, desc: 'Unsigned higher or same (C=1)' },
    'CC': { test: (f) => !f.C, desc: 'Carry clear / Unsigned < (C=0)' },
    'LO': { test: (f) => !f.C, desc: 'Unsigned lower (C=0)' },
    'MI': { test: (f) => f.N, desc: 'Negative (N=1)' },
    'PL': { test: (f) => !f.N, desc: 'Positive or zero (N=0)' },
    'VS': { test: (f) => f.V, desc: 'Overflow set (V=1)' },
    'VC': { test: (f) => !f.V, desc: 'Overflow clear (V=0)' },
    'HI': { test: (f) => f.C && !f.Z, desc: 'Unsigned higher (C=1 ∧ Z=0)' },
    'LS': { test: (f) => !f.C || f.Z, desc: 'Unsigned lower or same (C=0 ∨ Z=1)' },
    'GE': { test: (f) => f.N === f.V, desc: 'Signed ≥ (N=V)' },
    'LT': { test: (f) => f.N !== f.V, desc: 'Signed < (N≠V)' },
    'GT': { test: (f) => !f.Z && (f.N === f.V), desc: 'Signed > (Z=0 ∧ N=V)' },
    'LE': { test: (f) => f.Z || (f.N !== f.V), desc: 'Signed ≤ (Z=1 ∨ N≠V)' },
    'AL': { test: () => true, desc: 'Always (unconditional)' },
};

// All valid condition suffixes (ordered longest-first for parsing)
const COND_SUFFIXES = ['EQ', 'NE', 'CS', 'HS', 'CC', 'LO', 'MI', 'PL', 'VS', 'VC', 'HI', 'LS', 'GE', 'LT', 'GT', 'LE', 'AL'];

// Base mnemonics by class
const DATA_PROCESSING_OPS = new Set([
    'AND', 'EOR', 'SUB', 'RSB', 'ADD', 'ADC', 'SBC', 'RSC',
    'ORR', 'MOV', 'BIC', 'MVN'
]);
const COMPARE_OPS = new Set(['TST', 'TEQ', 'CMP', 'CMN']);
const MULTIPLY_OPS = new Set(['MUL', 'MLA']);
const MEMORY_SINGLE_OPS = new Set(['LDR', 'STR', 'LDRB', 'STRB', 'LDRH', 'STRH']);
const MEMORY_BLOCK_OPS = new Set(['LDM', 'STM']);
const STACK_OPS = new Set(['PUSH', 'POP']);
const BRANCH_OPS = new Set(['B', 'BL', 'BX']);
const SYSTEM_OPS = new Set(['SWI', 'SVC']);

// Combined set of all base mnemonics (for parsing)
const ALL_MNEMONICS = new Set([
    ...DATA_PROCESSING_OPS, ...COMPARE_OPS, ...MULTIPLY_OPS,
    ...MEMORY_SINGLE_OPS, ...MEMORY_BLOCK_OPS, ...STACK_OPS,
    ...BRANCH_OPS, ...SYSTEM_OPS
]);

// Priority mnemonics that must not be split (e.g., BL is not B + L condition)
const PRIORITY_MNEMONICS = ['LDRB', 'STRB', 'LDRH', 'STRH', 'PUSH', 'POP', 'LDM', 'STM', 'BIC', 'BL', 'BX', 'SWI', 'SVC', 'CMN', 'TEQ', 'MLA', 'MUL', 'MVN', 'ADC', 'SBC', 'RSB', 'RSC', 'EOR', 'ORR'];

// Shift types
const SHIFT_TYPES = new Set(['LSL', 'LSR', 'ASR', 'ROR', 'RRX']);

// SWI table
const SWI_TABLE = {
    0: { name: 'PrintInt', desc: 'Print R0 as integer' },
    1: { name: 'PrintChar', desc: 'Print R0 as ASCII character' },
    2: { name: 'PrintStr', desc: 'Print null-terminated string at address in R0' },
    3: { name: 'ReadInt', desc: 'Read integer into R0' },
    4: { name: 'Halt', desc: 'Halt execution (exit code in R0)' },
};

// Opcode numbers for bit diagram (data processing)
const DP_OPCODES = {
    'AND': 0b0000, 'EOR': 0b0001, 'SUB': 0b0010, 'RSB': 0b0011,
    'ADD': 0b0100, 'ADC': 0b0101, 'SBC': 0b0110, 'RSC': 0b0111,
    'TST': 0b1000, 'TEQ': 0b1001, 'CMP': 0b1010, 'CMN': 0b1011,
    'ORR': 0b1100, 'MOV': 0b1101, 'BIC': 0b1110, 'MVN': 0b1111
};

const COND_CODES_NUM = {
    'EQ': 0, 'NE': 1, 'CS': 2, 'HS': 2, 'CC': 3, 'LO': 3, 'MI': 4, 'PL': 5,
    'VS': 6, 'VC': 7, 'HI': 8, 'LS': 9, 'GE': 10, 'LT': 11, 'GT': 12, 'LE': 13, 'AL': 14
};

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 2: CPU STATE
// ═══════════════════════════════════════════════════════════════════════════

const cpu = {
    registers: new Uint32Array(16),
    cpsr: { N: false, Z: false, C: false, V: false },
    memory: new Uint8Array(MEMORY_SIZE),

    reset() {
        this.registers.fill(0);
        this.registers[REG_SP] = STACK_TOP;
        this.cpsr = { N: false, Z: false, C: false, V: false };
        this.memory.fill(0);
    },

    readWord(addr) {
        if (addr < 0 || addr + 3 >= MEMORY_SIZE) {
            throw new VMError(`Memory access out of bounds at 0x${hex32(addr)}`);
        }
        if (addr & 3) {
            throw new VMError(`Alignment fault at 0x${hex32(addr)}: word access must be 4-byte aligned. Address must be divisible by 4.`);
        }
        return (this.memory[addr]) |
            (this.memory[addr + 1] << 8) |
            (this.memory[addr + 2] << 16) |
            (this.memory[addr + 3] << 24);
    },

    writeWord(addr, val) {
        if (addr < 0 || addr + 3 >= MEMORY_SIZE) {
            throw new VMError(`Memory write out of bounds at 0x${hex32(addr)}`);
        }
        if (addr & 3) {
            throw new VMError(`Alignment fault at 0x${hex32(addr)}: word access must be 4-byte aligned.`);
        }
        val = val >>> 0;
        this.memory[addr] = val & 0xFF;
        this.memory[addr + 1] = (val >> 8) & 0xFF;
        this.memory[addr + 2] = (val >> 16) & 0xFF;
        this.memory[addr + 3] = (val >> 24) & 0xFF;
    },

    readByte(addr) {
        if (addr < 0 || addr >= MEMORY_SIZE) {
            throw new VMError(`Memory read out of bounds at 0x${hex32(addr)}`);
        }
        return this.memory[addr];
    },

    writeByte(addr, val) {
        if (addr < 0 || addr >= MEMORY_SIZE) {
            throw new VMError(`Memory write out of bounds at 0x${hex32(addr)}`);
        }
        this.memory[addr] = val & 0xFF;
    },

    readHalfword(addr) {
        if (addr < 0 || addr + 1 >= MEMORY_SIZE) {
            throw new VMError(`Memory read out of bounds at 0x${hex32(addr)}`);
        }
        if (addr & 1) {
            throw new VMError(`Alignment fault at 0x${hex32(addr)}: halfword access must be 2-byte aligned.`);
        }
        return (this.memory[addr]) | (this.memory[addr + 1] << 8);
    },

    writeHalfword(addr, val) {
        if (addr < 0 || addr + 1 >= MEMORY_SIZE) {
            throw new VMError(`Memory write out of bounds at 0x${hex32(addr)}`);
        }
        if (addr & 1) {
            throw new VMError(`Alignment fault at 0x${hex32(addr)}: halfword access must be 2-byte aligned.`);
        }
        this.memory[addr] = val & 0xFF;
        this.memory[addr + 1] = (val >> 8) & 0xFF;
    }
};

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 3: UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

class VMError extends Error {
    constructor(msg) { super(msg); this.name = 'VMError'; }
}

class AssemblerError extends Error {
    constructor(msg, line) {
        super(msg);
        this.name = 'AssemblerError';
        this.line = line;
    }
}

function hex32(n) {
    return (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function hex8(n) {
    return (n & 0xFF).toString(16).toUpperCase().padStart(2, '0');
}

function toSigned32(n) {
    n = n >>> 0;
    return n >= 0x80000000 ? n - 0x100000000 : n;
}

function bit(val, n) {
    return (val >>> n) & 1;
}

function toBin(n, bits) {
    return (n >>> 0).toString(2).padStart(bits, '0');
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 4: BARREL SHIFTER
// ═══════════════════════════════════════════════════════════════════════════

function barrelShift(value, shiftType, amount, carryIn) {
    value = value >>> 0;
    let result, carryOut = carryIn ? 1 : 0;

    if (amount === 0 && shiftType !== 'RRX') {
        return { result: value, carryOut };
    }

    switch (shiftType) {
        case 'LSL':
            if (amount === 0) { result = value; }
            else if (amount < 32) {
                carryOut = bit(value, 32 - amount);
                result = (value << amount) >>> 0;
            } else if (amount === 32) {
                carryOut = value & 1;
                result = 0;
            } else {
                carryOut = 0;
                result = 0;
            }
            break;

        case 'LSR':
            if (amount === 0 || amount === 32) {
                carryOut = bit(value, 31);
                result = 0;
            } else if (amount < 32) {
                carryOut = bit(value, amount - 1);
                result = value >>> amount;
            } else {
                carryOut = 0;
                result = 0;
            }
            break;

        case 'ASR':
            if (amount === 0 || amount >= 32) {
                carryOut = bit(value, 31);
                result = carryOut ? 0xFFFFFFFF : 0;
            } else {
                carryOut = bit(value, amount - 1);
                result = (toSigned32(value) >> amount) >>> 0;
            }
            break;

        case 'ROR':
            if (amount === 0) {
                result = value;
            } else {
                const effAmt = amount & 31;
                if (effAmt === 0) {
                    carryOut = bit(value, 31);
                    result = value;
                } else {
                    result = ((value >>> effAmt) | (value << (32 - effAmt))) >>> 0;
                    carryOut = bit(result, 31);
                }
            }
            break;

        case 'RRX':
            carryOut = value & 1;
            result = ((carryIn ? 0x80000000 : 0) | (value >>> 1)) >>> 0;
            break;

        default:
            result = value;
    }

    return { result: result >>> 0, carryOut };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 5: ALU OPERATIONS
// ═══════════════════════════════════════════════════════════════════════════

function aluAdd(a, b) {
    a = a >>> 0; b = b >>> 0;
    const result = (a + b) >>> 0;
    const result64 = a + b;
    const C = result64 > 0xFFFFFFFF;
    const aSign = bit(a, 31), bSign = bit(b, 31), rSign = bit(result, 31);
    const V = (aSign === bSign) && (aSign !== rSign);
    return { result, C, V };
}

function aluSub(a, b) {
    a = a >>> 0; b = b >>> 0;
    const result = (a - b) >>> 0;
    const C = a >= b; // NOT borrow
    const aSign = bit(a, 31), bSign = bit(b, 31), rSign = bit(result, 31);
    const V = (aSign !== bSign) && (bSign === rSign);
    return { result, C, V };
}

function aluAddWithCarry(a, b, carryIn) {
    a = a >>> 0; b = b >>> 0;
    const c = carryIn ? 1 : 0;
    const result = (a + b + c) >>> 0;
    const result64 = a + b + c;
    const C = result64 > 0xFFFFFFFF;
    const aSign = bit(a, 31), bSign = bit(b, 31), rSign = bit(result, 31);
    const V = (aSign === bSign) && (aSign !== rSign);
    return { result, C, V };
}

function aluSubWithCarry(a, b, carryIn) {
    // SBC: a - b - !carry = a + ~b + carry
    return aluAddWithCarry(a, (~b) >>> 0, carryIn);
}

function computeFlags(result, C, V) {
    return {
        N: bit(result >>> 0, 31) === 1,
        Z: (result >>> 0) === 0,
        C: C,
        V: V
    };
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 6: CONDITION CHECKER
// ═══════════════════════════════════════════════════════════════════════════

function checkCondition(cond, cpsr) {
    const entry = CONDITIONS[cond] || CONDITIONS['AL'];
    return entry.test(cpsr);
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 7: ASSEMBLER
// ═══════════════════════════════════════════════════════════════════════════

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

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 8: INSTRUCTION EXECUTION ENGINE
// ═══════════════════════════════════════════════════════════════════════════

function resolveOperand2(instr) {
    const op2 = instr.operand2;
    if (!op2) return { value: 0, carryOut: cpu.cpsr.C ? 1 : 0 };

    if (op2.type === 'immediate') {
        return { value: op2.value >>> 0, carryOut: cpu.cpsr.C ? 1 : 0 };
    }

    const rmVal = cpu.registers[op2.rm] >>> 0;

    if (op2.type === 'register') {
        return { value: rmVal, carryOut: cpu.cpsr.C ? 1 : 0 };
    }

    // shifted_register
    let amount;
    if (op2.shiftRegister !== null) {
        amount = cpu.registers[op2.shiftRegister] & 0xFF;
    } else {
        amount = op2.shiftAmount || 0;
    }

    return barrelShift(rmVal, op2.shiftType, amount, cpu.cpsr.C);
}

function executeInstruction(instr) {
    const result = {
        executed: false,
        conditionPassed: false,
        registersChanged: {},
        memoryReads: [],
        memoryWrites: [],
        flagsChanged: {},
        oldFlags: { ...cpu.cpsr },
        branchTaken: false,
        halted: false,
        explanation: '',
        condExplanation: ''
    };

    // Save old register state
    const oldRegs = new Uint32Array(cpu.registers);
    const oldCpsr = { ...cpu.cpsr };

    // Check condition
    const condPassed = checkCondition(instr.condition, cpu.cpsr);
    result.conditionPassed = condPassed;

    if (instr.condition !== 'AL') {
        const condInfo = CONDITIONS[instr.condition];
        result.condExplanation = `Condition ${instr.condition}: ${condInfo.desc}. ` +
            `Flags: N=${cpu.cpsr.N ? 1 : 0} Z=${cpu.cpsr.Z ? 1 : 0} C=${cpu.cpsr.C ? 1 : 0} V=${cpu.cpsr.V ? 1 : 0} → ` +
            (condPassed ? 'PASSED — instruction executes' : 'FAILED — instruction skipped');
    }

    if (!condPassed) {
        cpu.registers[REG_PC] = (cpu.registers[REG_PC] + 4) >>> 0;
        result.explanation = `Skipped (condition ${instr.condition} not met)`;
        return result;
    }

    result.executed = true;
    const mnem = instr.mnemonic;

    try {
        if (DATA_PROCESSING_OPS.has(mnem)) {
            executeDataProcessing(instr, result);
        } else if (COMPARE_OPS.has(mnem)) {
            executeCompare(instr, result);
        } else if (MULTIPLY_OPS.has(mnem)) {
            executeMultiply(instr, result);
        } else if (MEMORY_SINGLE_OPS.has(mnem) || instr._directAddress) {
            executeMemoryAccess(instr, result);
        } else if (mnem === 'LDM' || mnem === 'STM') {
            executeBlockTransfer(instr, result);
        } else if (BRANCH_OPS.has(mnem)) {
            executeBranch(instr, result);
        } else if (SYSTEM_OPS.has(mnem)) {
            executeSWI(instr, result);
        }
    } catch (e) {
        result.explanation = `Error: ${e.message}`;
        throw e;
    }

    // Advance PC if no branch taken
    if (!result.branchTaken && !result.halted) {
        cpu.registers[REG_PC] = (cpu.registers[REG_PC] + 4) >>> 0;
    }

    // Record changes
    for (let i = 0; i < 16; i++) {
        if (cpu.registers[i] !== oldRegs[i]) {
            result.registersChanged[i] = { old: oldRegs[i], new: cpu.registers[i] };
        }
    }

    for (const flag of ['N', 'Z', 'C', 'V']) {
        if (cpu.cpsr[flag] !== oldCpsr[flag]) {
            result.flagsChanged[flag] = { old: oldCpsr[flag], new: cpu.cpsr[flag] };
        }
    }

    return result;
}

function executeDataProcessing(instr, result) {
    const mnem = instr.mnemonic;
    const { value: op2Val, carryOut: shifterCarry } = resolveOperand2(instr);
    let res, aluResult;

    if (mnem === 'MOV') {
        res = op2Val;
        result.explanation = `Move ${describeOp2(instr)} into R${instr.rd}. Result: 0x${hex32(res)}`;
        cpu.registers[instr.rd] = res;
        if (instr.setFlags) {
            cpu.cpsr.N = bit(res, 31) === 1;
            cpu.cpsr.Z = res === 0;
            cpu.cpsr.C = !!shifterCarry;
        }
    } else if (mnem === 'MVN') {
        res = (~op2Val) >>> 0;
        result.explanation = `Move NOT ${describeOp2(instr)} into R${instr.rd}. Result: 0x${hex32(res)}`;
        cpu.registers[instr.rd] = res;
        if (instr.setFlags) {
            cpu.cpsr.N = bit(res, 31) === 1;
            cpu.cpsr.Z = res === 0;
            cpu.cpsr.C = !!shifterCarry;
        }
    } else {
        const rnVal = cpu.registers[instr.rn] >>> 0;

        switch (mnem) {
            case 'ADD':
                aluResult = aluAdd(rnVal, op2Val);
                break;
            case 'ADC':
                aluResult = aluAddWithCarry(rnVal, op2Val, cpu.cpsr.C);
                break;
            case 'SUB':
                aluResult = aluSub(rnVal, op2Val);
                break;
            case 'SBC':
                aluResult = aluSubWithCarry(rnVal, op2Val, cpu.cpsr.C);
                break;
            case 'RSB':
                aluResult = aluSub(op2Val, rnVal);
                break;
            case 'RSC':
                aluResult = aluSubWithCarry(op2Val, rnVal, cpu.cpsr.C);
                break;
            case 'AND':
                res = (rnVal & op2Val) >>> 0;
                aluResult = { result: res, C: !!shifterCarry, V: cpu.cpsr.V };
                break;
            case 'ORR':
                res = (rnVal | op2Val) >>> 0;
                aluResult = { result: res, C: !!shifterCarry, V: cpu.cpsr.V };
                break;
            case 'EOR':
                res = (rnVal ^ op2Val) >>> 0;
                aluResult = { result: res, C: !!shifterCarry, V: cpu.cpsr.V };
                break;
            case 'BIC':
                res = (rnVal & (~op2Val >>> 0)) >>> 0;
                aluResult = { result: res, C: !!shifterCarry, V: cpu.cpsr.V };
                break;
            default:
                throw new VMError(`Unhandled data processing op: ${mnem}`);
        }

        cpu.registers[instr.rd] = aluResult.result;
        result.explanation = describeALU(mnem, instr.rn, rnVal, op2Val, instr.rd, aluResult.result);

        if (instr.setFlags) {
            cpu.cpsr.N = bit(aluResult.result, 31) === 1;
            cpu.cpsr.Z = aluResult.result === 0;
            cpu.cpsr.C = aluResult.C;
            cpu.cpsr.V = aluResult.V;
        }
    }

    // Writing to PC = branch
    if (instr.rd === REG_PC) {
        result.branchTaken = true;
    }
}

function executeCompare(instr, result) {
    const mnem = instr.mnemonic;
    const { value: op2Val, carryOut: shifterCarry } = resolveOperand2(instr);
    const rnVal = cpu.registers[instr.rn] >>> 0;
    let aluResult;

    switch (mnem) {
        case 'CMP':
            aluResult = aluSub(rnVal, op2Val);
            result.explanation = `Compare R${instr.rn} (0x${hex32(rnVal)}) with ${describeOp2(instr)} (0x${hex32(op2Val)}). ` +
                `${toSigned32(rnVal)} ${toSigned32(rnVal) === toSigned32(op2Val) ? '==' : toSigned32(rnVal) > toSigned32(op2Val) ? '>' : '<'} ${toSigned32(op2Val)}`;
            break;
        case 'CMN':
            aluResult = aluAdd(rnVal, op2Val);
            result.explanation = `Compare negative: R${instr.rn} (0x${hex32(rnVal)}) + ${describeOp2(instr)} (0x${hex32(op2Val)})`;
            break;
        case 'TST':
            aluResult = { result: (rnVal & op2Val) >>> 0, C: !!shifterCarry, V: cpu.cpsr.V };
            result.explanation = `Test bits: R${instr.rn} AND ${describeOp2(instr)} = 0x${hex32(aluResult.result)}`;
            break;
        case 'TEQ':
            aluResult = { result: (rnVal ^ op2Val) >>> 0, C: !!shifterCarry, V: cpu.cpsr.V };
            result.explanation = `Test equal: R${instr.rn} XOR ${describeOp2(instr)} = 0x${hex32(aluResult.result)}`;
            break;
    }

    cpu.cpsr.N = bit(aluResult.result, 31) === 1;
    cpu.cpsr.Z = aluResult.result === 0;
    cpu.cpsr.C = aluResult.C;
    cpu.cpsr.V = aluResult.V;
}

function executeMultiply(instr, result) {
    const mnem = instr.mnemonic;
    const rmVal = cpu.registers[instr.rm] >>> 0;
    const rsVal = cpu.registers[instr.operand2.rm] >>> 0;
    let res;

    if (mnem === 'MUL') {
        res = Math.imul(rmVal, rsVal) >>> 0;
        result.explanation = `Multiply R${instr.rm} (${rmVal}) × R${instr.operand2.rm} (${rsVal}) = ${res}, store in R${instr.rd}`;
    } else { // MLA
        const rnVal = cpu.registers[instr.rn] >>> 0;
        res = (Math.imul(rmVal, rsVal) + rnVal) >>> 0;
        result.explanation = `Multiply-accumulate: R${instr.rm} × R${instr.operand2.rm} + R${instr.rn} = ${res}, store in R${instr.rd}`;
    }

    cpu.registers[instr.rd] = res;

    if (instr.setFlags) {
        cpu.cpsr.N = bit(res, 31) === 1;
        cpu.cpsr.Z = res === 0;
        // C and V are unpredictable for MUL (we leave them unchanged)
    }
}

function executeMemoryAccess(instr, result) {
    const mnem = instr.mnemonic;
    let addr;

    if (instr._directAddress) {
        addr = instr.operand2.value;
    } else {
        const baseVal = cpu.registers[instr.rn] >>> 0;
        const { value: offsetVal } = resolveOperand2(instr);
        const signedOffset = toSigned32(offsetVal);

        if (instr.preIndex) {
            addr = (baseVal + signedOffset) >>> 0;
            if (instr.writeback) {
                cpu.registers[instr.rn] = addr;
            }
        } else {
            addr = baseVal;
            cpu.registers[instr.rn] = (baseVal + signedOffset) >>> 0;
        }
    }

    const isLoad = mnem === 'LDR' || mnem === 'LDRB' || mnem === 'LDRH';
    const isByte = mnem === 'LDRB' || mnem === 'STRB';
    const isHalf = mnem === 'LDRH' || mnem === 'STRH';

    if (isLoad) {
        let val;
        if (isByte) {
            val = cpu.readByte(addr);
            result.memoryReads.push({ addr, size: 1 });
            result.explanation = `Load byte from [0x${hex32(addr)}] → R${instr.rd}. Value: 0x${hex8(val)} (${val})`;
        } else if (isHalf) {
            val = cpu.readHalfword(addr);
            result.memoryReads.push({ addr, size: 2 });
            result.explanation = `Load halfword from [0x${hex32(addr)}] → R${instr.rd}. Value: 0x${(val >>> 0).toString(16).padStart(4, '0').toUpperCase()}`;
        } else {
            val = cpu.readWord(addr) >>> 0;
            result.memoryReads.push({ addr, size: 4 });
            result.explanation = `Load word from [0x${hex32(addr)}] → R${instr.rd}. Value: 0x${hex32(val)}`;
        }
        cpu.registers[instr.rd] = val >>> 0;
        if (instr.rd === REG_PC) result.branchTaken = true;
    } else {
        const val = cpu.registers[instr.rd] >>> 0;
        if (isByte) {
            cpu.writeByte(addr, val);
            result.memoryWrites.push({ addr, size: 1, value: val & 0xFF });
            result.explanation = `Store byte R${instr.rd} (0x${hex8(val)}) → [0x${hex32(addr)}]`;
        } else if (isHalf) {
            cpu.writeHalfword(addr, val);
            result.memoryWrites.push({ addr, size: 2, value: val & 0xFFFF });
            result.explanation = `Store halfword R${instr.rd} → [0x${hex32(addr)}]`;
        } else {
            cpu.writeWord(addr, val);
            result.memoryWrites.push({ addr, size: 4, value: val });
            result.explanation = `Store word R${instr.rd} (0x${hex32(val)}) → [0x${hex32(addr)}]`;
        }
    }
}

function executeBlockTransfer(instr, result) {
    const mnem = instr.mnemonic;
    const isLoad = mnem === 'LDM';
    const baseAddr = cpu.registers[instr.rn] >>> 0;
    let addr = baseAddr;
    const regs = instr.regList;
    const mode = instr.addressMode;
    const count = regs.length;

    const desc = isLoad ? 'Load' : 'Store';
    const regNames = regs.map(r => `R${r}`).join(', ');
    result.explanation = `${desc} multiple {${regNames}} ${isLoad ? 'from' : 'to'} [R${instr.rn}] (0x${hex32(addr)}), mode: ${mode}`;

    for (let i = 0; i < count; i++) {
        const r = regs[i];

        if (mode === 'IB') addr = (addr + 4) >>> 0;
        if (mode === 'DB') addr = (addr - 4) >>> 0;

        if (isLoad) {
            const val = cpu.readWord(addr) >>> 0;
            cpu.registers[r] = val;
            result.memoryReads.push({ addr, size: 4 });
            if (r === REG_PC) result.branchTaken = true;
        } else {
            cpu.writeWord(addr, cpu.registers[r]);
            result.memoryWrites.push({ addr, size: 4, value: cpu.registers[r] });
        }

        if (mode === 'IA') addr = (addr + 4) >>> 0;
        if (mode === 'DA') addr = (addr - 4) >>> 0;
    }

    if (instr.writeback) {
        if (mode === 'IA' || mode === 'IB') cpu.registers[instr.rn] = (baseAddr + count * 4) >>> 0;
        else if (mode === 'DA' || mode === 'DB') cpu.registers[instr.rn] = (baseAddr - count * 4) >>> 0;
    }
}

function executeBranch(instr, result) {
    const mnem = instr.mnemonic;

    if (mnem === 'BX') {
        const target = cpu.registers[instr.rm] >>> 0;
        result.explanation = `Branch to address in R${instr.rm} (0x${hex32(target)})`;
        cpu.registers[REG_PC] = target;
        result.branchTaken = true;
        return;
    }

    const target = instr.offset;

    if (mnem === 'BL') {
        cpu.registers[REG_LR] = (cpu.registers[REG_PC] + 4) >>> 0;
        result.explanation = `Branch with link to ${instr.label || ('0x' + hex32(target))}. LR = 0x${hex32(cpu.registers[REG_LR])}`;
    } else {
        result.explanation = `Branch to ${instr.label || ('0x' + hex32(target))}`;
    }

    cpu.registers[REG_PC] = target >>> 0;
    result.branchTaken = true;
}

function executeSWI(instr, result) {
    const num = instr.swiNumber;

    switch (num) {
        case 0: // Print int
            {
                const val = toSigned32(cpu.registers[0]);
                consoleOutput(String(val), 'output');
                result.explanation = `SWI 0: Print integer. R0 = ${val}`;
            }
            break;
        case 1: // Print char
            {
                const ch = String.fromCharCode(cpu.registers[0] & 0xFF);
                consoleOutput(ch, 'output');
                result.explanation = `SWI 1: Print character. R0 = ${cpu.registers[0]} ('${ch}')`;
            }
            break;
        case 2: // Print string
            {
                let addr = cpu.registers[0] >>> 0;
                let s = '';
                let b;
                while ((b = cpu.readByte(addr)) !== 0 && s.length < 1000) {
                    s += String.fromCharCode(b);
                    addr++;
                }
                consoleOutput(s, 'output');
                result.explanation = `SWI 2: Print string at 0x${hex32(cpu.registers[0])}. Output: "${s}"`;
            }
            break;
        case 3: // Read int
            {
                const input = prompt('Enter an integer:');
                const val = parseInt(input, 10);
                cpu.registers[0] = isNaN(val) ? 0 : val >>> 0;
                result.explanation = `SWI 3: Read integer. Input: ${val || 0} → R0`;
            }
            break;
        case 4: // Halt
            result.halted = true;
            result.explanation = `SWI 4: Halt. Exit code: ${cpu.registers[0]}`;
            consoleOutput(`Program halted with exit code ${cpu.registers[0]}`, 'info');
            break;
        default:
            result.explanation = `SWI ${num}: Unknown software interrupt`;
            consoleOutput(`Warning: Unknown SWI number ${num}`, 'warn');
    }
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 9: DESCRIPTION HELPERS (Educational explanations)
// ═══════════════════════════════════════════════════════════════════════════

function describeOp2(instr) {
    const op2 = instr.operand2;
    if (!op2) return '???';
    if (op2.type === 'immediate') return `#${toSigned32(op2.value)}`;
    if (op2.type === 'register') return `R${op2.rm}`;
    if (op2.type === 'shifted_register') {
        let s = `R${op2.rm}`;
        if (op2.shiftType) {
            s += `, ${op2.shiftType}`;
            if (op2.shiftRegister !== null) s += ` R${op2.shiftRegister}`;
            else if (op2.shiftAmount !== null) s += ` #${op2.shiftAmount}`;
        }
        return s;
    }
    return '???';
}

function describeALU(mnem, rn, rnVal, op2Val, rd, res) {
    const ops = {
        'ADD': '+', 'ADC': '+ (with carry) +', 'SUB': '-', 'SBC': '- (with borrow) -',
        'RSB': '(reverse) - ', 'RSC': '(reverse with borrow)',
        'AND': 'AND', 'ORR': 'OR', 'EOR': 'XOR', 'BIC': 'BIC (AND NOT)'
    };
    const op = ops[mnem] || mnem;

    if (mnem === 'RSB' || mnem === 'RSC') {
        return `${mnem}: ${toSigned32(op2Val)} - R${rn} (${toSigned32(rnVal)}) = ${toSigned32(res)}, store in R${rd}`;
    }

    return `${mnem}: R${rn} (${toSigned32(rnVal)}) ${op} ${toSigned32(op2Val)} = ${toSigned32(res)}, store in R${rd}`;
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 10: DEBUGGER / STEPPER STATE
// ═══════════════════════════════════════════════════════════════════════════

const vmState = {
    assembled: false,
    running: false,
    halted: false,
    cycleCount: 0,
    instructions: [],
    instructionMap: new Map(),
    lineToAddr: new Map(),
    addrToLine: new Map(),
    breakpoints: new Set(),
    history: [],
    pipelineHistory: [],
    runTimer: null,
    lastResult: null,
    symbolTable: new Map(),
    errorLines: new Set(),
    memHighlightReads: new Set(),
    memHighlightWrites: new Set(),
};

function vmReset() {
    cpu.reset();
    vmState.running = false;
    vmState.halted = false;
    vmState.cycleCount = 0;
    vmState.history = [];
    vmState.pipelineHistory = [];
    vmState.lastResult = null;
    vmState.memHighlightReads.clear();
    vmState.memHighlightWrites.clear();

    if (vmState.runTimer) {
        clearInterval(vmState.runTimer);
        vmState.runTimer = null;
    }

    updateAllUI();
    setStatus('Reset');
}

function vmAssemble() {
    vmReset();
    vmState.assembled = false;
    vmState.instructions = [];
    vmState.instructionMap.clear();
    vmState.lineToAddr.clear();
    vmState.addrToLine.clear();
    vmState.errorLines.clear();

    const source = document.getElementById('code-editor').value;

    try {
        const result = assemble(source);

        if (result.errors.length > 0) {
            for (const err of result.errors) {
                consoleOutput(`Error: ${err.msg}`, 'error');
                vmState.errorLines.add(err.line);
            }
            updateSyntaxHighlight();
            updateGutter();
            setStatus('Assembly failed');
            return false;
        }

        vmState.instructions = result.instructions;
        vmState.symbolTable = result.symbolTable;

        for (const instr of result.instructions) {
            vmState.instructionMap.set(instr.address, instr);
            vmState.lineToAddr.set(instr.lineNumber, instr.address);
            vmState.addrToLine.set(instr.address, instr.lineNumber);
        }

        vmState.assembled = true;

        const instrCount = result.instructions.length;
        const labelCount = result.symbolTable.size;
        consoleOutput(`Assembled successfully: ${instrCount} instruction${instrCount !== 1 ? 's' : ''}, ${labelCount} label${labelCount !== 1 ? 's' : ''}`, 'success');

        updateAllUI();
        enableControls(true);
        setStatus('Assembled — ready to execute');
        return true;

    } catch (e) {
        consoleOutput(`Assembly error: ${e.message}`, 'error');
        setStatus('Assembly failed');
        return false;
    }
}

function vmStep() {
    if (vmState.halted || !vmState.assembled) return false;

    vmState.memHighlightReads.clear();
    vmState.memHighlightWrites.clear();

    const pc = cpu.registers[REG_PC] >>> 0;
    const instr = vmState.instructionMap.get(pc);

    if (!instr) {
        vmState.halted = true;
        consoleOutput('Execution halted: no instruction at PC = 0x' + hex32(pc), 'warn');
        setStatus('Halted — no instruction at current PC');
        vmState.running = false;
        if (vmState.runTimer) clearInterval(vmState.runTimer);
        updateAllUI();
        return false;
    }

    try {
        const result = executeInstruction(instr);
        vmState.lastResult = result;
        vmState.cycleCount++;

        // Track memory highlights
        for (const r of result.memoryReads) {
            for (let i = 0; i < r.size; i++) vmState.memHighlightReads.add(r.addr + i);
        }
        for (const w of result.memoryWrites) {
            for (let i = 0; i < w.size; i++) vmState.memHighlightWrites.add(w.addr + i);
        }

        // Update pipeline history
        vmState.pipelineHistory.push({
            instr: instr.raw,
            branchTaken: result.branchTaken
        });

        if (result.halted) {
            vmState.halted = true;
            vmState.running = false;
            if (vmState.runTimer) clearInterval(vmState.runTimer);
        }

        updateAllUI(result);

        // Check breakpoint for next instruction
        const nextPC = cpu.registers[REG_PC] >>> 0;
        if (vmState.breakpoints.has(nextPC) && vmState.running) {
            vmState.running = false;
            if (vmState.runTimer) {
                clearInterval(vmState.runTimer);
                vmState.runTimer = null;
            }
            consoleOutput(`Breakpoint hit at 0x${hex32(nextPC)}`, 'info');
            setStatus('Paused at breakpoint');
            updateRunButtons();
        }

        return true;
    } catch (e) {
        consoleOutput(`Runtime error at 0x${hex32(pc)}: ${e.message}`, 'error');
        vmState.halted = true;
        vmState.running = false;
        if (vmState.runTimer) clearInterval(vmState.runTimer);
        setStatus('Error — execution stopped');
        updateAllUI();
        return false;
    }
}

function vmRun() {
    if (vmState.halted || !vmState.assembled || vmState.running) return;
    vmState.running = true;
    updateRunButtons();
    setStatus('Running...');

    const speed = getSpeed();
    vmState.runTimer = setInterval(() => {
        if (!vmStep() || vmState.halted || !vmState.running) {
            clearInterval(vmState.runTimer);
            vmState.runTimer = null;
            vmState.running = false;
            updateRunButtons();
            if (vmState.halted) setStatus('Program halted');
        }
    }, speed);
}

function vmPause() {
    vmState.running = false;
    if (vmState.runTimer) {
        clearInterval(vmState.runTimer);
        vmState.runTimer = null;
    }
    updateRunButtons();
    setStatus('Paused');
}

function getSpeed() {
    const slider = document.getElementById('speed-slider');
    const v = parseInt(slider.value);
    // Map 1-100 to 1000ms-10ms (logarithmic)
    return Math.round(1000 * Math.pow(10, -v / 50));
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 11: UI RENDERING
// ═══════════════════════════════════════════════════════════════════════════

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

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 12: EXAMPLE PROGRAMS
// ═══════════════════════════════════════════════════════════════════════════

const EXAMPLES = [
    {
        name: 'Hello World',
        desc: 'Print a string using SWI',
        code: `; Hello World — Print a string using SWI
; Demonstrates: MOV, LDR, SWI, labels, .data section

.data
msg:    .asciz "Hello, ARM World!"

.text
        MOV R0, #0          ; R0 = address of msg (will be set)
        LDR R0, =msg        ; Load address of msg into R0
        SWI 2               ; Print string at address in R0
        SWI 4               ; Halt`
    },
    {
        name: 'Factorial',
        desc: 'Calculate factorial using a loop',
        code: `; Factorial — Calculate N! using a loop
; Demonstrates: MOV, MUL, SUB, CMP, BNE, conditional execution

        MOV R0, #7          ; N = 7 (calculate 7!)
        MOV R1, #1          ; result = 1
        MOV R2, R0          ; counter = N

loop:
        CMP R2, #1          ; while counter > 1
        BLE done
        MUL R3, R1, R2      ; R3 = result * counter
        MOV R1, R3           ; result = R3
        SUB R2, R2, #1      ; counter--
        B   loop

done:
        MOV R0, R1          ; R0 = result
        SWI 0               ; Print result
        SWI 4               ; Halt`
    },
    {
        name: 'Fibonacci',
        desc: 'Generate Fibonacci numbers',
        code: `; Fibonacci — Generate first N Fibonacci numbers
; Demonstrates: ADD, MOV, CMP, BLE, register usage

        MOV R0, #0          ; F(0) = 0
        MOV R1, #1          ; F(1) = 1
        MOV R4, #10         ; Count = 10 numbers to generate
        MOV R5, #0          ; Counter = 0

fib_loop:
        CMP R5, R4          ; if counter >= count
        BGE fib_done         ;   then done

        ; Print current number
        MOV R7, R0           ; Save R0
        SWI 0                ; Print F(n)
        MOV R0, R7           ; Restore R0

        ; Generate next
        ADD R2, R0, R1       ; R2 = F(n) + F(n+1)
        MOV R0, R1           ; F(n) = F(n+1)
        MOV R1, R2           ; F(n+1) = F(n) + F(n+1)
        ADD R5, R5, #1       ; counter++
        B   fib_loop

fib_done:
        SWI 4               ; Halt`
    },
    {
        name: 'Array Sum',
        desc: 'Sum elements of an array in memory',
        code: `; Array Sum — Sum elements stored in .data section
; Demonstrates: LDR, STR, memory access, loops

.data
array:  .word 10
        .word 20
        .word 30
        .word 40
        .word 50
len:    .word 5

.text
        LDR R0, =array      ; R0 = base address of array
        LDR R1, =len         ; R1 = address of length
        LDR R1, [R1]         ; R1 = length value
        MOV R2, #0           ; R2 = sum = 0
        MOV R3, #0           ; R3 = index = 0

sum_loop:
        CMP R3, R1           ; if index >= length
        BGE sum_done         ;   then done
        LDR R4, [R0]         ; R4 = array[index]
        ADD R2, R2, R4       ; sum += array[index]
        ADD R0, R0, #4       ; advance pointer by 4 bytes
        ADD R3, R3, #1       ; index++
        B   sum_loop

sum_done:
        MOV R0, R2           ; R0 = sum
        SWI 0                ; Print sum (should be 150)
        SWI 4                ; Halt`
    },
    {
        name: 'Bubble Sort',
        desc: 'Sort an array using bubble sort',
        code: `; Bubble Sort — Sort an array in ascending order
; Demonstrates: nested loops, CMP, conditional execution, STR, LDR

.data
arr:    .word 64
        .word 25
        .word 12
        .word 22
        .word 11
size:   .word 5

.text
        LDR R6, =size       ; Load address of size
        LDR R6, [R6]         ; R6 = array size
        SUB R6, R6, #1       ; R6 = size - 1 (outer loop bound)
        MOV R7, #0           ; i = 0

outer:
        CMP R7, R6
        BGE print_arr
        MOV R8, #0           ; j = 0
        SUB R9, R6, R7       ; inner loop bound = size - 1 - i

inner:
        CMP R8, R9
        BGE next_outer
        LDR R0, =arr        ; base address
        ADD R0, R0, R8, LSL #2  ; R0 = &arr[j]
        LDR R1, [R0]         ; R1 = arr[j]
        LDR R2, [R0, #4]     ; R2 = arr[j+1]
        CMP R1, R2            ; if arr[j] > arr[j+1]
        BLE no_swap
        ; Swap
        STR R2, [R0]         ; arr[j] = arr[j+1]
        STR R1, [R0, #4]     ; arr[j+1] = arr[j]

no_swap:
        ADD R8, R8, #1       ; j++
        B   inner

next_outer:
        ADD R7, R7, #1       ; i++
        B   outer

print_arr:
        ; Print sorted array
        LDR R3, =arr
        LDR R4, =size
        LDR R4, [R4]
        MOV R5, #0

print_loop:
        CMP R5, R4
        BGE halt
        LDR R0, [R3]
        SWI 0               ; Print element
        ADD R3, R3, #4
        ADD R5, R5, #1
        B   print_loop

halt:
        SWI 4`
    },
    {
        name: 'Function Calls',
        desc: 'Subroutines using BL/BX and stack',
        code: `; Function Calls — Using BL, BX, PUSH, POP
; Demonstrates: subroutine calling convention, stack usage

        MOV R0, #5          ; argument: N = 5
        BL  multiply_by_3   ; call function
        ; R0 now contains result
        SWI 0               ; Print result (should be 15)

        MOV R0, #10
        BL  multiply_by_3
        SWI 0               ; Print result (should be 30)

        SWI 4               ; Halt

; Function: multiply_by_3
; Input: R0 = number
; Output: R0 = number * 3
; Preserves: R4-R11, LR
multiply_by_3:
        PUSH {R4, LR}       ; Save registers
        MOV R4, R0           ; Save input
        ADD R0, R4, R4       ; R0 = N + N = 2N
        ADD R0, R0, R4       ; R0 = 2N + N = 3N
        POP {R4, PC}         ; Restore and return (PC = LR)`
    },
    {
        name: 'Conditional Execution',
        desc: 'ARM conditional suffixes demo',
        code: `; Conditional Execution — ARM\'s unique feature
; Demonstrates: condition codes on all instructions

        MOV R0, #10
        MOV R1, #20
        MOV R2, #0          ; result counter

        ; Compare and use conditional ADD
        CMP R0, R1           ; 10 vs 20
        ADDLT R2, R2, #1     ; Add 1 if R0 < R1 (yes: 10 < 20)
        ADDGE R2, R2, #10    ; Add 10 if R0 >= R1 (no)

        ; Another comparison
        CMP R0, #10          ; 10 vs 10
        ADDEQ R2, R2, #100   ; Add 100 if equal (yes)
        ADDNE R2, R2, #1000  ; Add 1000 if not equal (no)

        ; R2 should be 101
        MOV R0, R2
        SWI 0               ; Print result

        ; Demonstrate conditional MOV
        MOV R3, #42
        CMP R3, #50
        MOVGT R0, #1         ; R0 = 1 if R3 > 50 (no)
        MOVLE R0, #0         ; R0 = 0 if R3 <= 50 (yes)
        SWI 0                ; Should print 0

        SWI 4`
    },
    {
        name: 'Barrel Shifter',
        desc: 'All shift operations demonstrated',
        code: `; Barrel Shifter — Demonstrating ARM shift operations
; Demonstrates: LSL, LSR, ASR, ROR

        MOV R0, #1           ; R0 = 1 (0b0001)

        ; Logical Shift Left
        MOV R1, R0, LSL #4   ; R1 = 1 << 4 = 16
        MOV R0, R1
        SWI 0                ; Print 16

        ; Logical Shift Right
        MOV R0, #128          ; R0 = 128 (0b10000000)
        MOV R2, R0, LSR #3   ; R2 = 128 >> 3 = 16
        MOV R0, R2
        SWI 0                ; Print 16

        ; ADD with shifted register
        MOV R3, #5
        MOV R4, #3
        ADD R5, R3, R4, LSL #2  ; R5 = 5 + (3 << 2) = 5 + 12 = 17
        MOV R0, R5
        SWI 0                ; Print 17

        ; Using shifts for multiplication
        MOV R0, #7
        ADD R0, R0, R0, LSL #2  ; R0 = 7 + 7*4 = 7 + 28 = 35
        SWI 0                ; Print 35

        SWI 4`
    },
    {
        name: 'GCD (Euclidean)',
        desc: 'Greatest Common Divisor',
        code: `; GCD — Euclidean algorithm using subtraction
; Demonstrates: CMP, conditional subtraction, branching

        MOV R0, #48          ; First number
        MOV R1, #18          ; Second number

gcd_loop:
        CMP R0, R1           ; Compare R0 and R1
        BEQ gcd_done         ; If equal, GCD found
        SUBGT R0, R0, R1     ; If R0 > R1: R0 = R0 - R1
        SUBLT R1, R1, R0     ; If R0 < R1: R1 = R1 - R0
        B   gcd_loop

gcd_done:
        ; R0 = GCD
        SWI 0               ; Print GCD (should be 6)
        SWI 4               ; Halt`
    }
];

function populateExamples() {
    const sel = document.getElementById('example-dropdown');
    for (let i = 0; i < EXAMPLES.length; i++) {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = EXAMPLES[i].name;
        opt.title = EXAMPLES[i].desc;
        sel.appendChild(opt);
    }
}

function loadExample(index) {
    if (index < 0 || index >= EXAMPLES.length) return;
    const editor = document.getElementById('code-editor');
    editor.value = EXAMPLES[index].code;
    clearConsole();
    vmReset();
    vmState.assembled = false;
    enableControls(false);
    updateSyntaxHighlight();
    updateGutter();
    consoleOutput(`Loaded example: ${EXAMPLES[index].name} — ${EXAMPLES[index].desc}`, 'info');
}

// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 13: INITIALIZATION & EVENT BINDING
// ═══════════════════════════════════════════════════════════════════════════

function init() {
    cpu.reset();
    buildRegisterTable();
    populateExamples();

    // Load first example
    const editor = document.getElementById('code-editor');
    editor.value = EXAMPLES[0].code;

    // Editor events
    editor.addEventListener('input', () => {
        updateSyntaxHighlight();
        updateGutter();
    });

    const editorScroll = document.getElementById('editor-scroll');
    editorScroll.addEventListener('scroll', () => {
        const gutter = document.getElementById('line-gutter');
        gutter.scrollTop = editorScroll.scrollTop;
    });

    // Tab key support in editor
    editor.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            editor.value = editor.value.substring(0, start) + '        ' + editor.value.substring(end);
            editor.selectionStart = editor.selectionEnd = start + 8;
            updateSyntaxHighlight();
            updateGutter();
        }
    });

    // Toolbar buttons
    document.getElementById('btn-assemble').addEventListener('click', vmAssemble);
    document.getElementById('btn-step').addEventListener('click', vmStep);
    document.getElementById('btn-run').addEventListener('click', vmRun);
    document.getElementById('btn-pause').addEventListener('click', vmPause);
    document.getElementById('btn-reset').addEventListener('click', () => {
        vmReset();
        if (vmState.assembled) {
            // Re-assemble to restore memory
            vmAssemble();
        }
    });

    // Speed slider
    document.getElementById('speed-slider').addEventListener('input', () => {
        if (vmState.running && vmState.runTimer) {
            clearInterval(vmState.runTimer);
            const speed = getSpeed();
            vmState.runTimer = setInterval(() => {
                if (!vmStep() || vmState.halted || !vmState.running) {
                    clearInterval(vmState.runTimer);
                    vmState.runTimer = null;
                    vmState.running = false;
                    updateRunButtons();
                }
            }, speed);
        }
    });

    // Register format buttons
    document.querySelectorAll('#register-panel .controls button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#register-panel .controls button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            regFormat = btn.dataset.fmt;
            updateRegisters();
        });
    });

    // Example dropdown
    document.getElementById('example-dropdown').addEventListener('change', (e) => {
        const idx = parseInt(e.target.value);
        if (!isNaN(idx)) loadExample(idx);
    });

    // Memory jump
    document.getElementById('mem-jump-input').addEventListener('change', (e) => {
        jumpMemory(e.target.value);
    });
    document.getElementById('mem-jump-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') jumpMemory(e.target.value);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.key === 'F10') {
            e.preventDefault();
            vmStep();
        } else if (e.key === 'F5' && !e.shiftKey) {
            e.preventDefault();
            if (vmState.running) vmPause();
            else vmRun();
        } else if (e.key === 'F5' && e.shiftKey) {
            e.preventDefault();
            vmReset();
            if (vmState.assembled) vmAssemble();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            vmPause();
        } else if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            vmAssemble();
        }
    });

    // Initial UI
    updateSyntaxHighlight();
    updateGutter();
    updateMemoryView();
    updatePipeline();
    enableControls(false);

    consoleOutput('ARM VM v1.0 — Educational ARM Assembly Simulator', 'info');
    consoleOutput('Write ARM assembly in the editor, then click Assemble (Ctrl+Enter)', 'info');
    consoleOutput('Use Step (F10) to execute one instruction at a time, or Run (F5) for continuous execution', 'info');
    consoleOutput('Click line numbers to set breakpoints. Hover over registers and flags for tooltips.', 'info');
    consoleOutput('Supported SWI: 0=PrintInt, 1=PrintChar, 2=PrintStr, 3=ReadInt, 4=Halt', 'info');
    consoleOutput('', 'info');
}

// Start when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
