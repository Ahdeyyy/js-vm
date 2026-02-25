// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 6: CONDITION CHECKER
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

function checkCondition(cond, cpsr) {
    const entry = CONDITIONS[cond] || CONDITIONS['AL'];
    return entry.test(cpsr);
}
