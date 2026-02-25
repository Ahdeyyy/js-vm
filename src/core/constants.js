// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 1: CONSTANTS & CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
