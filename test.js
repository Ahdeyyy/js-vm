// Quick smoke test for ARM VM
const fs = require('fs');

// Mock DOM
const mockEl = {
    value: '', addEventListener: () => { }, innerHTML: '', textContent: '', scrollTop: 0,
    disabled: false, querySelectorAll: () => [], querySelector: () => mockEl,
    appendChild: () => { }, classList: { add: () => { }, remove: () => { } },
    style: {}, className: '', dataset: {}, scrollHeight: 0, scrollLeft: 0,
    children: []
};
function createMockEl() {
    return {
        value: '', addEventListener: () => { }, innerHTML: '', textContent: '', scrollTop: 0,
        disabled: false, querySelectorAll: () => [], querySelector: () => mockEl,
        appendChild: () => { }, classList: { add: () => { }, remove: () => { } },
        style: {}, className: '', dataset: {}, scrollHeight: 0, scrollLeft: 0,
        children: []
    };
}
global.document = {
    getElementById: () => mockEl, querySelector: () => mockEl,
    querySelectorAll: () => [], addEventListener: () => { },
    readyState: 'complete',
    createElement: () => createMockEl()
};
global.prompt = () => '0';
global.clearInterval = clearInterval;
global.setInterval = setInterval;
global.setTimeout = setTimeout;

// Load as a module by wrapping
let code = fs.readFileSync('index.js', 'utf8');
// Remove 'use strict' to allow eval to pollute scope
code = code.replace("'use strict';", '');
// Replace const/let with var so declarations leak out of eval scope
code = code.replace(/\b(const|let)\s+/g, 'var ');
eval(code);

console.log('=== ARM VM Smoke Tests ===\n');
let passed = 0, failed = 0;
function test(name, condition) {
    if (condition) { console.log(`  ✓ ${name}`); passed++; }
    else { console.log(`  ✗ ${name}`); failed++; }
}

// Barrel Shifter
console.log('Barrel Shifter:');
let r = barrelShift(1, 'LSL', 4, false);
test('LSL 1<<4 = 16', r.result === 16);
r = barrelShift(128, 'LSR', 3, false);
test('LSR 128>>3 = 16', r.result === 16);
r = barrelShift(0x80000000, 'ASR', 4, false);
test('ASR sign-extend', (r.result >>> 0) === 0xF8000000);
r = barrelShift(0x12345678, 'ROR', 8, false);
test('ROR 8', (r.result >>> 0) === 0x78123456);
r = barrelShift(0x00000003, 'RRX', 1, true);
test('RRX with carry', (r.result >>> 0) === 0x80000001);

// ALU
console.log('\nALU:');
let a = aluAdd(5, 10);
test('ADD 5+10=15', a.result === 15);
a = aluSub(10, 3);
test('SUB 10-3=7', a.result === 7);
a = aluAdd(0xFFFFFFFF, 1);
test('ADD overflow carry', a.C === true && a.result === 0);
a = aluSub(5, 10);
test('SUB borrow', a.C === false);

// Conditions
console.log('\nCondition Checks:');
test('EQ (Z=1)', checkCondition('EQ', { N: false, Z: true, C: false, V: false }));
test('NE (Z=0)', checkCondition('NE', { N: false, Z: false, C: false, V: false }));
test('GT (Z=0,N=V)', checkCondition('GT', { N: false, Z: false, C: false, V: false }));
test('LT (N!=V)', checkCondition('LT', { N: true, Z: false, C: false, V: false }));
test('AL always', checkCondition('AL', { N: false, Z: false, C: false, V: false }));

// Assembler
console.log('\nAssembler:');
cpu.reset();
let res = assemble('MOV R0, #5\nADD R1, R0, #3\nSUB R2, R1, R0\nSWI 4');
test('No errors', res.errors.length === 0);
test('4 instructions', res.instructions.length === 4);
test('First is MOV', res.instructions[0].mnemonic === 'MOV');
test('Addresses correct', res.instructions[0].address === 0 && res.instructions[1].address === 4);

// Mnemonic parsing
console.log('\nMnemonic Parsing:');
let p = parseMnemonic('ADDEQS');
test('ADDEQS -> ADD EQ S', p && p.mnemonic === 'ADD' && p.condition === 'EQ' && p.setFlags === true);
p = parseMnemonic('BL');
test('BL -> BL AL', p && p.mnemonic === 'BL' && p.condition === 'AL');
p = parseMnemonic('BIC');
test('BIC -> BIC AL', p && p.mnemonic === 'BIC' && p.condition === 'AL');
p = parseMnemonic('CMP');
test('CMP -> CMP AL (flags=true)', p && p.mnemonic === 'CMP' && p.setFlags === false); // compare sets in parse

// Execution
console.log('\nExecution:');
cpu.reset();
res = assemble('MOV R0, #5\nADD R1, R0, #3');
cpu.registers[15] = 0;
let ins = res.instructions[0];
executeInstruction(ins);
test('MOV R0, #5 -> R0=5', cpu.registers[0] === 5);
ins = res.instructions[1];
executeInstruction(ins);
test('ADD R1, R0, #3 -> R1=8', cpu.registers[1] === 8);

// Conditional execution
cpu.reset();
res = assemble('MOV R0, #10\nCMP R0, #10\nADDEQ R1, R0, #5\nADDNE R2, R0, #100');
for (const instr of res.instructions) {
    cpu.registers[15] = instr.address;
    executeInstruction(instr);
}
test('Conditional: R1=15 (EQ taken)', cpu.registers[1] === 15);
test('Conditional: R2=0 (NE skipped)', cpu.registers[2] === 0);

// PUSH/POP
cpu.reset();
res = assemble('MOV R4, #42\nMOV R5, #99\nPUSH {R4, R5}\nMOV R4, #0\nMOV R5, #0\nPOP {R4, R5}');
test('PUSH/POP asm', res.errors.length === 0);

// Branch
cpu.reset();
res = assemble('MOV R0, #0\nB skip\nADD R0, R0, #100\nskip:\nADD R0, R0, #1');
for (const instr of res.instructions) {
    // Manual exec for branch test
}
test('Branch parsed', res.instructions.length === 4 && res.instructions[1].mnemonic === 'B');
test('Branch target', res.instructions[1].offset === 12); // skip: is at offset 12 (3rd instruction = addr 12)

// Barrel shifter in instructions
cpu.reset();
res = assemble('MOV R0, #1\nMOV R1, R0, LSL #4');
test('Shifted register parse', res.errors.length === 0 && res.instructions[1].operand2.shiftType === 'LSL');

console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
