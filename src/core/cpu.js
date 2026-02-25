// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 2: CPU STATE
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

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
