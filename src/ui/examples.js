// ═══════════════════════════════════════════════════════════════════════════
//  SECTION 12: EXAMPLE PROGRAMS
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

const EXAMPLES = [
    {
        name: 'Hello World',
        desc: 'Print a string using SWI',
        code: `; Hello World — Print a string using SWI
; Demonstrates: MOV, LDR, SWI, labels, .data section

.data
msg:    .asciz "Hello, ARM World!"

.text
        MOV R0, #0          ; R0 = address of msg (will be set)
        LDR R0, =msg        ; Load address of msg into R0
        SWI 2               ; Print string at address in R0
        SWI 4               ; Halt`
    },
    {
        name: 'Factorial',
        desc: 'Calculate factorial using a loop',
        code: `; Factorial — Calculate N! using a loop
; Demonstrates: MOV, MUL, SUB, CMP, BNE, conditional execution

        MOV R0, #7          ; N = 7 (calculate 7!)
        MOV R1, #1          ; result = 1
        MOV R2, R0          ; counter = N

loop:
        CMP R2, #1          ; while counter > 1
        BLE done
        MUL R3, R1, R2      ; R3 = result * counter
        MOV R1, R3           ; result = R3
        SUB R2, R2, #1      ; counter--
        B   loop

done:
        MOV R0, R1          ; R0 = result
        SWI 0               ; Print result
        SWI 4               ; Halt`
    },
    {
        name: 'Fibonacci',
        desc: 'Generate Fibonacci numbers',
        code: `; Fibonacci — Generate first N Fibonacci numbers
; Demonstrates: ADD, MOV, CMP, BLE, register usage

        MOV R0, #0          ; F(0) = 0
        MOV R1, #1          ; F(1) = 1
        MOV R4, #10         ; Count = 10 numbers to generate
        MOV R5, #0          ; Counter = 0

fib_loop:
        CMP R5, R4          ; if counter >= count
        BGE fib_done         ;   then done

        ; Print current number
        MOV R7, R0           ; Save R0
        SWI 0                ; Print F(n)
        MOV R0, R7           ; Restore R0

        ; Generate next
        ADD R2, R0, R1       ; R2 = F(n) + F(n+1)
        MOV R0, R1           ; F(n) = F(n+1)
        MOV R1, R2           ; F(n+1) = F(n) + F(n+1)
        ADD R5, R5, #1       ; counter++
        B   fib_loop

fib_done:
        SWI 4               ; Halt`
    },
    {
        name: 'Array Sum',
        desc: 'Sum elements of an array in memory',
        code: `; Array Sum — Sum elements stored in .data section
; Demonstrates: LDR, STR, memory access, loops

.data
array:  .word 10
        .word 20
        .word 30
        .word 40
        .word 50
len:    .word 5

.text
        LDR R0, =array      ; R0 = base address of array
        LDR R1, =len         ; R1 = address of length
        LDR R1, [R1]         ; R1 = length value
        MOV R2, #0           ; R2 = sum = 0
        MOV R3, #0           ; R3 = index = 0

sum_loop:
        CMP R3, R1           ; if index >= length
        BGE sum_done         ;   then done
        LDR R4, [R0]         ; R4 = array[index]
        ADD R2, R2, R4       ; sum += array[index]
        ADD R0, R0, #4       ; advance pointer by 4 bytes
        ADD R3, R3, #1       ; index++
        B   sum_loop

sum_done:
        MOV R0, R2           ; R0 = sum
        SWI 0                ; Print sum (should be 150)
        SWI 4                ; Halt`
    },
    {
        name: 'Bubble Sort',
        desc: 'Sort an array using bubble sort',
        code: `; Bubble Sort — Sort an array in ascending order
; Demonstrates: nested loops, CMP, conditional execution, STR, LDR

.data
arr:    .word 64
        .word 25
        .word 12
        .word 22
        .word 11
size:   .word 5

.text
        LDR R6, =size       ; Load address of size
        LDR R6, [R6]         ; R6 = array size
        SUB R6, R6, #1       ; R6 = size - 1 (outer loop bound)
        MOV R7, #0           ; i = 0

outer:
        CMP R7, R6
        BGE print_arr
        MOV R8, #0           ; j = 0
        SUB R9, R6, R7       ; inner loop bound = size - 1 - i

inner:
        CMP R8, R9
        BGE next_outer
        LDR R0, =arr        ; base address
        ADD R0, R0, R8, LSL #2  ; R0 = &arr[j]
        LDR R1, [R0]         ; R1 = arr[j]
        LDR R2, [R0, #4]     ; R2 = arr[j+1]
        CMP R1, R2            ; if arr[j] > arr[j+1]
        BLE no_swap
        ; Swap
        STR R2, [R0]         ; arr[j] = arr[j+1]
        STR R1, [R0, #4]     ; arr[j+1] = arr[j]

no_swap:
        ADD R8, R8, #1       ; j++
        B   inner

next_outer:
        ADD R7, R7, #1       ; i++
        B   outer

print_arr:
        ; Print sorted array
        LDR R3, =arr
        LDR R4, =size
        LDR R4, [R4]
        MOV R5, #0

print_loop:
        CMP R5, R4
        BGE halt
        LDR R0, [R3]
        SWI 0               ; Print element
        ADD R3, R3, #4
        ADD R5, R5, #1
        B   print_loop

halt:
        SWI 4`
    },
    {
        name: 'Function Calls',
        desc: 'Subroutines using BL/BX and stack',
        code: `; Function Calls — Using BL, BX, PUSH, POP
; Demonstrates: subroutine calling convention, stack usage

        MOV R0, #5          ; argument: N = 5
        BL  multiply_by_3   ; call function
        ; R0 now contains result
        SWI 0               ; Print result (should be 15)

        MOV R0, #10
        BL  multiply_by_3
        SWI 0               ; Print result (should be 30)

        SWI 4               ; Halt

; Function: multiply_by_3
; Input: R0 = number
; Output: R0 = number * 3
; Preserves: R4-R11, LR
multiply_by_3:
        PUSH {R4, LR}       ; Save registers
        MOV R4, R0           ; Save input
        ADD R0, R4, R4       ; R0 = N + N = 2N
        ADD R0, R0, R4       ; R0 = 2N + N = 3N
        POP {R4, PC}         ; Restore and return (PC = LR)`
    },
    {
        name: 'Conditional Execution',
        desc: 'ARM conditional suffixes demo',
        code: `; Conditional Execution — ARM's unique feature
; Demonstrates: condition codes on all instructions

        MOV R0, #10
        MOV R1, #20
        MOV R2, #0          ; result counter

        ; Compare and use conditional ADD
        CMP R0, R1           ; 10 vs 20
        ADDLT R2, R2, #1     ; Add 1 if R0 < R1 (yes: 10 < 20)
        ADDGE R2, R2, #10    ; Add 10 if R0 >= R1 (no)

        ; Another comparison
        CMP R0, #10          ; 10 vs 10
        ADDEQ R2, R2, #100   ; Add 100 if equal (yes)
        ADDNE R2, R2, #1000  ; Add 1000 if not equal (no)

        ; R2 should be 101
        MOV R0, R2
        SWI 0               ; Print result

        ; Demonstrate conditional MOV
        MOV R3, #42
        CMP R3, #50
        MOVGT R0, #1         ; R0 = 1 if R3 > 50 (no)
        MOVLE R0, #0         ; R0 = 0 if R3 <= 50 (yes)
        SWI 0                ; Should print 0

        SWI 4`
    },
    {
        name: 'Barrel Shifter',
        desc: 'All shift operations demonstrated',
        code: `; Barrel Shifter — Demonstrating ARM shift operations
; Demonstrates: LSL, LSR, ASR, ROR

        MOV R0, #1           ; R0 = 1 (0b0001)

        ; Logical Shift Left
        MOV R1, R0, LSL #4   ; R1 = 1 << 4 = 16
        MOV R0, R1
        SWI 0                ; Print 16

        ; Logical Shift Right
        MOV R0, #128          ; R0 = 128 (0b10000000)
        MOV R2, R0, LSR #3   ; R2 = 128 >> 3 = 16
        MOV R0, R2
        SWI 0                ; Print 16

        ; ADD with shifted register
        MOV R3, #5
        MOV R4, #3
        ADD R5, R3, R4, LSL #2  ; R5 = 5 + (3 << 2) = 5 + 12 = 17
        MOV R0, R5
        SWI 0                ; Print 17

        ; Using shifts for multiplication
        MOV R0, #7
        ADD R0, R0, R0, LSL #2  ; R0 = 7 + 7*4 = 7 + 28 = 35
        SWI 0                ; Print 35

        SWI 4`
    },
    {
        name: 'GCD (Euclidean)',
        desc: 'Greatest Common Divisor',
        code: `; GCD — Euclidean algorithm using subtraction
; Demonstrates: CMP, conditional subtraction, branching

        MOV R0, #48          ; First number
        MOV R1, #18          ; Second number

gcd_loop:
        CMP R0, R1           ; Compare R0 and R1
        BEQ gcd_done         ; If equal, GCD found
        SUBGT R0, R0, R1     ; If R0 > R1: R0 = R0 - R1
        SUBLT R1, R1, R0     ; If R0 < R1: R1 = R1 - R0
        B   gcd_loop

gcd_done:
        ; R0 = GCD
        SWI 0               ; Print GCD (should be 6)
        SWI 4               ; Halt`
    }
];

function populateExamples() {
    const sel = document.getElementById('example-dropdown');
    for (let i = 0; i < EXAMPLES.length; i++) {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = EXAMPLES[i].name;
        opt.title = EXAMPLES[i].desc;
        sel.appendChild(opt);
    }
}

function loadExample(index) {
    if (index < 0 || index >= EXAMPLES.length) return;
    const editor = document.getElementById('code-editor');
    editor.value = EXAMPLES[index].code;
    clearConsole();
    vmReset();
    vmState.assembled = false;
    enableControls(false);
    updateSyntaxHighlight();
    updateGutter();
    consoleOutput(`Loaded example: ${EXAMPLES[index].name} — ${EXAMPLES[index].desc}`, 'info');
}
