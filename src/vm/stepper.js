// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 10: DEBUGGER / STEPPER STATE
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
