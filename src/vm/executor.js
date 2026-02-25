// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 8: INSTRUCTION EXECUTION ENGINE
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
