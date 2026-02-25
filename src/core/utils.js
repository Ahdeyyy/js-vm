// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 3: UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
