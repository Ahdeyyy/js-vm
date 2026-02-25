// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 4: BARREL SHIFTER
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
