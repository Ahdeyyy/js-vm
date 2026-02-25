// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 9: DESCRIPTION HELPERS (Educational explanations)
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
