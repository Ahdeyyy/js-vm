// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 5: ALU OPERATIONS
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
